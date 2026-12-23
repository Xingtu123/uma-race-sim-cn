import { courseAdvance } from './racePosition';
import {
  ASHIIRO_DURATION_SEC,
  DT,
  EXHAUST_DECEL,
  FULL_SPURT_CAP,
  FULL_SPURT_RATE,
  FULL_SPURT_SPEED_GATE,
  GATE_ACCEL,
  GATE_EXIT_RATIO,
  GATE_SPEED,
  MOTIVATION_WISDOM_MULT,
  PHASE_DECEL,
  PDM_SLOWDOWN_RATIO,
  RUNAWAY_APTITUDE_DURATION_MOD,
  START_DELAY_EXPECTED,
  aptitudeIndex,
  staminaFightDistCoef,
  strategyPhase,
} from './constants';
import {
  activationRegions,
  dynamicSatisfied,
  inRegion,
  manualActivationRegions,
  minimumStartSeconds,
  type FrameState,
} from './conditions';
import { isFollowUp, selectAlternative } from './alternatives';
import { tacticWisdomDelta, effectiveStatsOf, passiveBonusOf } from './effstats';
import { phaseAt } from './phase';
import { baseIdOf, prereqSatisfied, startingGreenSkills } from './prereq';
import { applyGateEffects, hasStartingPassives, isFieldOnly, isGateEffect } from './raceEffects';
import { baseAccelOf, baseSpeedOf, lastSpurtSpeedOf, minSpeedOf, phaseTargetSpeed } from './speed';
import {
  accelerationBonus,
  applyInstant,
  isPositiveRecovery,
  effectMultiplier,
  expandScaleByGreen,
  restrictionSatisfied,
  spurtExtensionGrowth,
  targetSpeedBonus,
  type Buff,
} from './skills';
import { gutsDrainModifier, maxHpOf, staminaDrainPerSecond } from './stamina';
import type { Activation, Course, FiredSkill, RunnerConfig, SimOptions, SimResult, SkillConfig, Slope } from './types';

const MAX_SECONDS = 600;
const CONSERVATION_CHECK_SEC = 2;
const CONSERVATION_HP_MARGIN = 1.04;
const SPURT_HP_FINISH_BUFFER_M = 60;
const NO_NAVIGATION = { speed: 0 };

/** 当前位置所在的坡道段 */
export function slopeAt(course: Course, x: number): Slope | null {
  for (const s of course.slopes) {
    if (x >= s.start && x < s.end) return s;
  }
  return null;
}

interface SpurtCtx {
  readonly pos: number;
  readonly hp: number;
}

interface SpurtPlan {
  readonly startMeter: number;
  readonly targetSpeed: number;
}

/**
 * 末脚(最终冲刺)开始位置与目标速度:按体力预算解算(解包 HpPolicy.getLastSpurtPair 的确定性最优解,
 * 忽略与智力相关的"次优接受率"随机项)。体力充裕时从终盘分界(2/3)即开始末脚。
 * (614tools 为固定 2/3 切换的简化模型;此处保留解包口径,体力充裕时两者一致)
 */
function solveSpurtPlan(
  course: Course,
  runner: RunnerConfig,
  ctx: SpurtCtx,
  inert?: ReadonlySet<string>,
): SpurtPlan {
  const baseV = baseSpeedOf(course);
  const gutsMod = gutsDrainModifier(runner, course);
  const ground = runner.groundCondition ?? 0;
  const drainAt = (v: number): number =>
    staminaDrainPerSecond(v, baseV, course, { statusCoef: 1, ground, gutsModifier: gutsMod, phase: 2 });
  const spurtV = lastSpurtSpeedOf(course, runner, inert);
  const target2 = phaseTargetSpeed(course, runner, 2, inert);
  const late = course.phaseBounds.lateStart;

  // 体力足以全程末脚:从终盘分界开始
  const maxDist = course.distance - late;
  const sFull = (maxDist - SPURT_HP_FINISH_BUFFER_M) / spurtV;
  if (ctx.hp >= drainAt(spurtV) * sFull) return { startMeter: late, targetSpeed: spurtV };

  // 否则解最优(最早完赛)的冲刺起点
  const remain = course.distance - 60 - ctx.pos;
  const candidates: Array<[number, number]> = [];
  for (let speed = spurtV - 0.1; speed >= target2; speed -= 0.1) {
    const dur = Math.min(
      remain / speed,
      Math.max(
        0,
        (target2 * ctx.hp - drainAt(target2) * remain) /
          (target2 * drainAt(speed) - drainAt(target2) * speed),
      ),
    );
    const spurtDistance = dur * speed + 60;
    candidates.push([course.distance - spurtDistance, speed]);
  }
  if (candidates.length === 0) return { startMeter: course.distance, targetSpeed: spurtV };
  candidates.sort(
    (a, b) =>
      (a[0] - ctx.pos) / target2 + (course.distance - a[0]) / a[1] -
      ((b[0] - ctx.pos) / target2 + (course.distance - b[0]) / b[1]),
  );
  const [startMeter, targetSpeed] = candidates[0]!;
  return { startMeter, targetSpeed };
}

/**
 * 单马确定性期望模拟:dt 帧级积分,物理公式见 docs/formulas.md(解包模型 + 614tools 交叉验证)。
 * 随机项(焦躁/追比/下坡模式/位置保持等)v0.1 不参与计算;全开冲刺/前提机制按期望建模。
 */
export function simulate(course: Course, runner: RunnerConfig, opts: SimOptions = {}): SimResult {
  const simulation = createRunnerSimulation(course, runner, opts);
  while (!simulation.done) simulation.step();
  return simulation.result();
}

/** Corrections calculated from the shared field snapshot before advancing any runner. */
export interface RaceFrameEffects {
  sectionBonus?: number;
  paceMultiplier: number;
  speedBonus: number;
  accelerationBonus: number;
  speedLimit: number;
  drainMultiplier: number;
  movingLaterally?: boolean;
  laneOffset?: number;
  hpCost?: number;
  conserving?: boolean;
}

export interface RunnerRaceRules {
  startDelay: number;
  canActivate?(skill: SkillConfig, frame: FrameState, previousMeter: number, attempt: number, hpPercent: number): boolean;
  readonly activationTimes?: ReadonlyMap<string, readonly number[]>;
}

export function createRunnerSimulation(course: Course, runner: RunnerConfig, opts: SimOptions, race?: RunnerRaceRules) {
  const activationTimes = race?.activationTimes;
  if (!race && runner.skills.some(s => s.alternatives)) {
    runner = { ...runner, skills: runner.skills.map(s => selectAlternative(s, course, runner)) };
  }
  // 绿技能发动数分档(小林历奇固有等):绿技能均在起跑时生效,数量整场恒定,
  const startingGreens = startingGreenSkills(runner, course);
  runner = { ...runner, skills: expandScaleByGreen(runner.skills, startingGreens.length) };
  // 同一帧先记录无前提技能，避免手动指定位置时受到选技顺序影响。
  const firingSkills = [
    ...runner.skills.filter(skill => skill.prereq === undefined),
    ...runner.skills.filter(skill => skill.prereq !== undefined),
  ].filter(skill => skill.precision !== 'unsupported' &&
    !hasStartingPassives(skill) && (race !== undefined || !isFieldOnly(skill)) &&
    (skill.restriction === undefined || restrictionSatisfied(skill.restriction, runner, course)));
  const alternativeKeys = new Map<string, string>();
  for (const branch of firingSkills) {
    if (!branch.id.endsWith('-b2') || isFollowUp(branch)) continue;
    const id = baseIdOf(branch.id);
    const first = firingSkills.findIndex(skill => skill.id === `${id}-b1`);
    const second = firingSkills.findIndex(skill => skill.id === `${id}-b2`);
    if (first < 0 || second < 0) continue;
    alternativeKeys.set(firingSkills[first]!.id, id);
    alternativeKeys.set(firingSkills[second]!.id, id);
    if (second < first) [firingSkills[second], firingSkills[first]] = [firingSkills[first]!, firingSkills[second]!];
  }
  // 单马只有一个可见 id，按实际到达的区间和前提择一，共享消融、手动位置和冷却。
  const candidates = firingSkills.flatMap(skill => {
    if (!skill.alternatives) return [skill];
    return expandScaleByGreen(skill.alternatives, startingGreens.length).filter(a => (!a.straightCourseOnly || !course.corners.length) && !hasStartingPassives(a) && !isFieldOnly(a) &&
      a.precision !== 'unsupported' && (!a.restriction || restrictionSatisfied(a.restriction, runner, course)))
      .map(a => ({ ...a, name: skill.name, id: skill.id, alternatives: skill.alternatives }));
  });

  const ignoreExhaustion = opts.ignoreExhaustion === true;
  const positionOverrides = opts.positionOverrides;
  const regionsById = new Map(runner.skills.map(skill => [skill.id, activationRegions(skill.condition, course)]));
  const candidateRegions = new Map(candidates.map(s => [s, s.alternatives
    ? activationRegions(s.condition, course) : regionsById.get(s.id)!]));
  const samples = new Map<string, { meter: number; end: number }>();
  for (const [id, meter] of opts.sampledPositions ?? []) {
    const span = regionsById.get(id)?.find(region => region[0] < region[1] && inRegion(region, meter));
    if (span !== undefined && meter < course.distance) samples.set(id, { meter, end: span[1] });
  }
  const manualPositions = new Map<string, number>();
  for (const skill of runner.skills) {
    const meter = opts.manualPositions?.get(skill.id);
    if (meter === undefined) continue;
    if (meter < course.distance && manualActivationRegions(skill, course).some(region => inRegion(region, meter))) {
      manualPositions.set(skill.id, meter);
    }
  }
  const missedManual = new Set<string>();
  /** 消融「只去掉效果、保留发动」的技能 id(仍计入 fired / activations) */
  const inert = opts.inertSkills;
  const startDelay = race?.startDelay ?? applyGateEffects(START_DELAY_EXPECTED, [...firingSkills, ...startingGreens]
    .filter(skill => skill.condition.kind === 'raceStart' && skill.prereq === undefined && !inert?.has(skill.id))
    .flatMap(skill => skill.effects.filter(isGateEffect)));
  /** 消融「逐次发动拆分」:只去掉这些 (技能, 发动序号) 的效果 */
  const inertFirings = opts.inertFirings;
  /** 各技能本场已发动次数(供 inertFirings 定位第几次) */
  const fireIdx = new Map<string, number>();
  const baseV = baseSpeedOf(course);
  const maxHp = maxHpOf(course, runner, inert);
  const minSpeed = minSpeedOf(course, runner, inert);
  const gutsMod = gutsDrainModifier(runner, course, inert);
  const spurtV = lastSpurtSpeedOf(course, runner, inert);
  const ground = runner.groundCondition ?? 0;
  const distScale = course.distance / 1000;
  const late = course.phaseBounds.lateStart;
  const eff = effectiveStatsOf(runner, course, inert);
  // 有效属性和适性在同一次模拟中固定，阶段基础值只计算一次。
  const adjustment = tacticWisdomDelta(runner) * MOTIVATION_WISDOM_MULT[runner.motivation];
  const sectionValue = (wit: number) => wit / 5500 * Math.log10(Math.max(1, wit) / 10);
  const sectionDelta = adjustment === 0 ? 0 : baseV * (sectionValue(eff.wisdom) - sectionValue(eff.wisdom - adjustment)) / 100;
  const phaseSpeeds = ([0, 1, 2] as const).map(phase => phaseTargetSpeed(course, runner, phase, inert));
  const flatAcceleration = ([0, 1, 2] as const).map(phase => baseAccelOf(course, runner, phase, false, inert));
  const uphillAcceleration = ([0, 1, 2] as const).map(phase => baseAccelOf(course, runner, phase, true, inert));
  const conservationStart = course.distance * 10 / 24;
  const conservationEnd = Math.min(course.distance * 15 / 24, late);
  const fullSpurtHp = Math.max(0, course.distance - late - SPURT_HP_FINISH_BUFFER_M) / spurtV *
    staminaDrainPerSecond(spurtV, baseV, course, { statusCoef: 1, ground, gutsModifier: gutsMod, phase: 2 });

  // 序盘 PDM(取位放缓):仅非逃马,0~int(d/24);发动目标/即时速度技能时提前解除(614tools)
  const pdmApplies = runner.tactic !== 'nige' && runner.tactic !== 'oonige';
  const pdmEndM = Math.floor(course.distance / 24);
  let pdmActive = pdmApplies;
  const competition = runner.tactic === 'oonige' ? runner.runawayCompetition ?? 'none' : 'none';
  const competitionEndM = course.distance * 9 / 24;
  const competitionDuration = Math.sqrt(700 * eff.guts) * 0.012 *
    RUNAWAY_APTITUDE_DURATION_MOD[aptitudeIndex(runner.tacticAptitude ?? runner.runawayAptitude ?? 'A')]!;
  const competitionSpeed = Math.pow(500 * eff.guts, 0.6) * 0.0001;
  const competitionDrain = competition === 'rushed' ? 7.7 : 3.5;
  let competitionStart: { meter: number; time: number } | undefined;
  let competitionEnd: { meter: number; time: number } | undefined;
  let competitionBaseHp = 0;

  // 前提机制(614tools 默认开启):脚色充分(终盘起 3s 加速度,面板力量)、耐力对决(终盘起速度)
  const ashiiroOn = (runner.assumeAshiiro ?? true) && runner.stats.power > 1200;
  const ashiiroBonus = ashiiroOn ? Math.sqrt((runner.stats.power - 1200) * 130) * 0.001 : 0;
  let ashiiroRemaining = 0;
  let ashiiroDone = false;
  const sfOn = (runner.assumeStaminaFight ?? true) && staminaFightDistCoef(course.distance) > 0;
  // 耐力对决参照值:面板×干劲 + 绿加成(绿不吃干劲,614tools worker Je 口径)
  const sfGreen = passiveBonusOf(runner, course, inert).stamina;
  const sfRef = runner.stats.stamina * MOTIVATION_WISDOM_MULT[runner.motivation] + sfGreen;
  const sfBonus = sfOn && sfRef > 1200 ? Math.sqrt(sfRef - 1200) * 0.0085 * staminaFightDistCoef(course.distance) : 0;

  // 全开冲刺:速度 ≥2001(含绿加成,614tools B2 口径)且进入末脚后速度达冲刺目标(含坡度修正)时
  const fsOn =
    (runner.fullSpurtEnabled ?? true) &&
    runner.stats.speed + passiveBonusOf(runner, course, inert).speed >= FULL_SPURT_SPEED_GATE;
  const fsRate = fsOn ? (FULL_SPURT_RATE * flatAcceleration[2]!) / Math.pow(distScale, 1.5) : 0;
  let fsStarted = false;
  let fsExtra = 0;

  const tArr: number[] = [];
  const xArr: number[] = [];
  const vArr: number[] = [];
  const hpArr: number[] = [];
  let v = GATE_SPEED;
  let unblockedTarget = v;
  let x = 0;
  let previousX = 0;
  let t = 0;
  let finishTime: number | undefined;
  let hp = maxHp;
  let tempering = false;
  let spurtOn = false;
  let spurtPlan: SpurtPlan | null = null;
  /** 末脚起点的位置/时刻(首次进入末脚那一帧;存速判定基准) */
  let spurtStartMeter: number | null = null;
  let spurtStartSec: number | null = null;
  let startDash = true;
  const startDashExitSpeed = GATE_EXIT_RATIO * baseV;
  let exhaustedAtMeter: number | null = null;
  let staminaConservationAtMeter: number | null = null;
  let nextConservationCheckSec = 0;
  const buffs: Buff[] = [];
  const hasNavigation = race !== undefined && firingSkills.some(skill => skill.effects.some(effect =>
    effect.type === 'laneSpeed' || effect.type === 'laneTarget'));
  function navigation(): { speed: number; target?: number } {
    if (!hasNavigation || buffs.length === 0) return NO_NAVIGATION;
    let speed = 0;
    let target: number | undefined;
    for (const buff of buffs) {
      if (t >= buff.untilSec) continue;
      for (const effect of buff.skill.effects) {
        if (effect.type === 'laneSpeed') speed += effect.value;
        else if (effect.type === 'laneTarget') target = effect.value;
      }
    }
    return { speed, target };
  }
  const activations: Activation[] = [];
  /** 一次性技能的已发动标记(冷却缺失或 ≥ 一场最长冷却 500s) */
  const activated = new Set<string>();
  /** 已发动技能史(供 prereq 计数器:已发动数量 / 回复数量 / 某技能是否发动过) */
  const fired: FiredSkill[] = startingGreens.map(skill => ({ skillId: skill.id, phase: 0, meter: 0, heal: false }));
  /** 带冷却技能的下次可发动时刻(秒,基准值已按 距离/1000 缩放) */
  const readyAt = new Map<string, number>();
  /** 位置采样:已按强制位置发动过的技能 */
  const overrideFired = new Set<string>();

  /** 前提是否满足(已发动技能数 / 回复数 / 指定技能 / 本技能第一段) */
  const prereqOk = (s: SkillConfig): boolean =>
    s.prereq === undefined ||
    prereqSatisfied(s.prereq, { course, runner, baseId: baseIdOf(s.id), fired });

  /** 记录一次发动(供后续技能的前提判定) */
  const noteFired = (s: SkillConfig, frame: FrameState): void => {
    fired.push({
      skillId: s.id,
      phase: frame.phase,
      meter: frame.x,
      // 回复类技能计数:按效果类型判定(负值的「回复×」也属回复技能分类)
      heal: s.effects.some(e => e.type === 'heal'),
    });
  };

  /** 发动效果入栈(共用路径:规则发动与位置采样强制发动);inertThis = 只去掉这一次的效果 */
  const applyFire = (s: SkillConfig, frame: FrameState, inertThis = false): void => {
    if (inertThis || inert?.has(s.id) === true) {
      if (opts.retainRecovery !== true) return;
      const effects = s.effects.filter(isPositiveRecovery);
      if (effects.length === 0) return;
      const st = applyInstant({ ...s, effects }, { v, hp, maxHp }, 1);
      hp = st.hp;
      if (!spurtOn) spurtPlan = null;
      return;
    }
    const mult = effectMultiplier(s, runner, frame.phase, course);
    const dur = s.durationSec !== null && s.durationSec > 0 ? s.durationSec * distScale : 0;
    if (dur > 0) buffs.push({ skill: s, untilSec: t + dur, mult });
    const st = applyInstant(s, { v, hp, maxHp }, mult);
    v = st.v;
    hp = st.hp;
    // 目标/即时速度技能提前解除序盘 PDM(614tools sim1!BX)
    if (s.effects.some(e => (e.type === 'targetSpeed' || e.type === 'currentSpeed') && e.value !== 0)) pdmActive = false;
    // 回复改变体力预算:末脚尚未开始时重算起点
    if (s.effects.some(e => e.type === 'heal') && !spurtOn) spurtPlan = null;
  };

  const record = (): void => {
    if (opts.recordTrajectory === false) return;
    tArr.push(t);
    xArr.push(x);
    vArr.push(v + fsExtra);
    hpArr.push(hp);
  };
  record();

  function requiredHp() {
    const speed = Math.max(1, v + fsExtra);
    return fullSpurtHp + Math.max(0, late - x) / speed * staminaDrainPerSecond(speed, baseV, course, {
      statusCoef: 1, ground, gutsModifier: gutsMod, phase: 1,
    });
  }

  function step(field?: RaceFrameEffects, dt = DT): void {
    const phase = phaseAt(course, x);
    const p2 = strategyPhase(phase);
    if (field?.conserving && staminaConservationAtMeter === null) staminaConservationAtMeter = x;
    if (!field && !ignoreExhaustion && !tempering && hp > 0 && staminaConservationAtMeter === null &&
        x >= conservationStart && x < conservationEnd && t + 1e-9 >= nextConservationCheckSec) {
      nextConservationCheckSec = t + CONSERVATION_CHECK_SEC;
      if (hp < requiredHp() * CONSERVATION_HP_MARGIN) staminaConservationAtMeter = x;
    }

    if (phase >= 2 && spurtPlan === null) {
      spurtPlan = solveSpurtPlan(course, runner, { pos: x, hp }, inert);
    }
    if (!spurtOn && spurtPlan !== null && x >= spurtPlan.startMeter) {
      spurtOn = true;
      spurtStartMeter = x;
      spurtStartSec = t;
    }
    if (pdmActive && x >= pdmEndM) pdmActive = false;
    if (competition !== 'none' && competitionStart === undefined && x >= 150 && x < course.distance * 6 / 24) {
      competitionStart = { meter: x, time: t };
    }
    const competing = competitionStart !== undefined && x < competitionEndM && t < competitionStart.time + competitionDuration;
    if (ashiiroOn && !ashiiroDone && x >= late) {
      ashiiroRemaining = ASHIIRO_DURATION_SEC;
      ashiiroDone = true;
    }

    // ---- 目标速度 ----
    const slope = slopeAt(course, x);
    let target: number;
    const plannedSpurtSpeed = spurtPlan?.targetSpeed ?? spurtV;
    if (spurtOn) {
      target = plannedSpurtSpeed;
    } else if (p2 === 0) {
      // 序盘 PDM(取位放缓):出闸后前 int(d/24) m 目标压低(614tools sim1!AG2)
      target = phaseSpeeds[0]! * (pdmActive ? PDM_SLOWDOWN_RATIO : 1);
    } else {
      target = phaseSpeeds[p2]!;
    }
    if (!spurtOn) target += field?.sectionBonus ?? sectionDelta;
    if (field) {
      target *= field.paceMultiplier;
    }
    target += targetSpeedBonus(buffs, t);
    if (field) target += field.speedBonus;
    if (field?.movingLaterally && navigation().speed > 0) target += Math.sqrt(0.0002 * eff.power);
    if (competing) target += competitionSpeed;
    // 前提:耐力对决(终盘起概算加速)
    if (sfBonus > 0 && x >= late) target += sfBonus;
    if (hp <= 0 && !ignoreExhaustion) tempering = true;
    if (tempering) {
      target = Math.min(target, minSpeed);
    } else if (slope !== null && slope.gradient > 0) {
      // 上坡减速:gradient%×200/有效力量,下限温存线
      target = Math.max(target - (slope.gradient * 200) / eff.power, minSpeed);
    }
    unblockedTarget = target;
    if (field) target = Math.min(target, field.speedLimit);

    // ---- 加速度 ----
    let accel: number;
    if (tempering) {
      accel = EXHAUST_DECEL;
    } else if (!startDash && v > target) {
      accel = field && field.paceMultiplier < 1 ? -0.5 : PHASE_DECEL[p2];
    } else {
      accel =
        (slope !== null && slope.gradient > 0 ? uphillAcceleration : flatAcceleration)[p2]! +
        accelerationBonus(buffs, t) +
        (field?.accelerationBonus ?? 0) +
        (ashiiroRemaining > 0 ? ashiiroBonus : 0);
    }
    // ---- 积分 ----
    if (startDash) {
      // 起步冲刺的额外加速度只推到基准速度的 85%，其余速度由后续模拟帧计算。
      v = Math.min(startDashExitSpeed, v + (GATE_ACCEL + accel) * dt);
      startDash = v < startDashExitSpeed;
    } else {
      const dv = target - v;
      if (dv > 0) v += Math.min(dv, accel * dt);
      else if (dv < 0) v += Math.max(dv, accel * dt);
      if (v < minSpeed) v = minSpeed;
      if (field && v > field.speedLimit) v = Math.max(minSpeed, field.speedLimit);
    }

    const baseDrain = staminaDrainPerSecond(v, baseV, course, {
      statusCoef: 1,
      ground,
      gutsModifier: gutsMod,
      phase,
    }) * dt;
    hp -= (field?.hpCost ?? 0) + baseDrain * (competing ? competitionDrain : 1) * (field?.drainMultiplier ?? 1);
    if (competing) competitionBaseHp += baseDrain;
    if (hp <= 0 && exhaustedAtMeter === null) exhaustedAtMeter = x;

    for (let i = buffs.length - 1; i >= 0; i--) {
      if (t >= buffs[i]!.untilSec) buffs.splice(i, 1);
    }

    // ---- 全开冲刺:末脚内首次达到冲刺目标(含上坡修正)后,额外速度按速率增长(上限 +1 m/s) ----
    if (fsOn && spurtOn) {
      const uphillPenalty = slope !== null && slope.gradient > 0 ? (slope.gradient * 200) / eff.power : 0;
      if (!fsStarted) {
        if (v >= plannedSpurtSpeed - uphillPenalty - 1e-9) fsStarted = true;
      }
      if (fsStarted) {
        fsExtra = Math.min(FULL_SPURT_CAP, Math.max(0, fsExtra + (fsRate + spurtExtensionGrowth(buffs, t)) * dt));
      }
    }

    // ---- 技能发动 ----
    const frame: FrameState = { t: t + (race?.startDelay ?? 0), x, phase, isSpurt: spurtOn };
    for (const s of candidates) {
      if (!activationTimes && s.hpPercentAtMost !== undefined && hp > maxHp * s.hpPercentAtMost / 100) continue;
      const idx = fireIdx.get(s.id) ?? 0;
      if (!race && s.conditionalPosition && idx >= (opts.conditionalActivationLimits?.get(s.id) ?? 1)) continue;
      const once = s.cooldownSec === null || s.cooldownSec === undefined;
      const activationKey = alternativeKeys.get(s.id) ?? s.id;
      if (activationTimes !== undefined) {
        if (t < (activationTimes.get(s.id)?.[idx] ?? Infinity)) continue;
      } else if (once ? activated.has(activationKey) : (readyAt.get(activationKey) ?? 0) > t) continue;
      // 手动位置和对照位置只允许在首次跨过指定点时尝试，不能绕过开赛时间。
      if (missedManual.has(s.id)) continue;
      const manualM = manualPositions.get(s.id);
      const sample = manualM === undefined ? samples.get(s.id) : undefined;
      const overrideM = manualM ?? sample?.meter ?? positionOverrides?.get(s.id);
      if (overrideM !== undefined && !overrideFired.has(s.id)) {
        if (x < overrideM) continue;
        const minTime = minimumStartSeconds(s.condition);
        if (sample === undefined && minTime > 0 &&
            (frame.t < minTime || (previousX >= overrideM && x > 0))) continue;
        if (s.alternatives && (!candidateRegions.get(s)!.some(r => inRegion(r, overrideM)) ||
            !dynamicSatisfied(s.condition, frame) || !prereqOk(s))) continue;
        // 区间内选中的点以首个跨过该点的模拟帧发动，与手动指定一致。
        // 若到了那一帧还未满足前提，可以在区段内继续等，但不能越过区段继续等。
        if (sample !== undefined &&
            ((x > sample.end && previousX >= sample.meter) || !dynamicSatisfied(s.condition, frame))) continue;
        // 手动情景只在经过指定米数的这一帧尝试。采样仍可等到发动前提成立。
        if (manualM !== undefined && (!dynamicSatisfied(s.condition, frame) || !prereqOk(s))) {
          missedManual.add(s.id);
          continue;
        }
        // 强制位置也尊重发动前提:前提未满足时继续等待(否则消融会凭空发动)
        if (manualM === undefined && !prereqOk(s)) continue;
        overrideFired.add(s.id);
        if (once) activated.add(activationKey);
        else readyAt.set(activationKey, t + s.cooldownSec * distScale);
        activations.push({ skillId: s.id, name: s.name, atSec: t, atMeter: x, precision: s.precision });
        fireIdx.set(s.id, idx + 1);
        noteFired(s, frame);
        applyFire(s, frame, inertFirings?.get(s.id)?.has(idx) === true);
        continue;
      }
      // 复现参考比赛的触发时刻，单项消融时固定其他技能发动。
      if (activationTimes === undefined) {
        if (!candidateRegions.get(s)!.some(r => inRegion(r, x))) continue;
        if (!dynamicSatisfied(s.condition, frame)) continue;
        if (race?.canActivate?.(s, frame, previousX, idx, hp / maxHp * 100) === false) continue;
        if (!prereqOk(s)) continue;
      }
      if (once) activated.add(activationKey);
      else readyAt.set(activationKey, t + s.cooldownSec * distScale);
      activations.push({ skillId: s.id, name: s.name, atSec: t, atMeter: x, precision: s.precision });
      fireIdx.set(s.id, idx + 1);
      noteFired(s, frame);
      applyFire(s, frame, inertFirings?.get(s.id)?.has(idx) === true);
    }

    if (ashiiroRemaining > 0) ashiiroRemaining = Math.max(0, ashiiroRemaining - dt);

    const startX = x;
    const startT = t;
    previousX = x;
    x += courseAdvance(course, x, (v + fsExtra) * dt, field?.laneOffset ?? 0);
    t += dt;
    if (competing) competitionEnd = { meter: x, time: t };
    if (x >= course.distance) finishTime = startT + (t - startT) * ((course.distance - startX) / (x - startX));
    record();
  }

  function result(): SimResult {
    return {
      finishTimeSec: (finishTime ?? t) + startDelay,
      spurtTargetSpeed: spurtV,
      spurtStartMeter,
      spurtStartSec,
      t: Float64Array.from(tArr),
      x: Float64Array.from(xArr),
      v: Float64Array.from(vArr),
      hp: Float64Array.from(hpArr),
      maxHp,
      activations,
      exhaustedAtMeter,
      staminaConservationAtMeter,
      ...(competitionStart !== undefined && competitionEnd !== undefined ? {
        runawayCompetition: {
          startMeter: competitionStart.meter,
          endMeter: competitionEnd.meter,
          durationSec: competitionEnd.time - competitionStart.time,
          hpSpent: competitionBaseHp * competitionDrain,
          extraHp: competitionBaseHp * (competitionDrain - 1),
        },
      } : {}),
    };
  }

  return {
    step,
    result,
    navigation,
    requiredHp,
    get speedSkill() { return targetSpeedBonus(buffs, t) > 0 || fsExtra > 0; },
    get done() { return x >= course.distance || t >= MAX_SECONDS; },
    get meter() { return x; },
    get speed() { return v + fsExtra; },
    get targetSpeed() { return unblockedTarget; },
    get remainingHp() { return hp; },
    get maxHp() { return maxHp; },
    get spurt() { return spurtOn && !tempering; },
  };
}
