import { nearRank, canChase, raceDynamics } from './raceDynamics';
import { CW, HL, gateLane, newLaneSpace, considerLaneSpace, createLaneMotion, nextRaceLane, laneLimit, duelCheck, type LaneRunner } from './raceLane';
import { countsForPass, createPosition, threatens } from './racePosition';
import { activationRegions, courseCornerNumber, type FrameState, type Region } from './conditions';
import { BODY_LENGTH_METERS, DT, MOTIVATION_WISDOM_MULT, RUNAWAY_APTITUDE_DURATION_MOD, aptitudeIndex } from './constants';
import { tacticWisdomDelta, effectiveStatsOf, softCap } from './effstats';
import { mergeAlternatives } from './alternatives';
import { baseIdOf, startingGreenSkills } from './prereq';
import { compileRaceRule, isLuckySeven, raceRestriction, withRaceEffects, type FieldObservation, type RaceSkillRule } from './raceConditions';
import { applyGateEffects, hasStartingPassives, isGateEffect, isLaneEffect, type GateEffect } from './raceEffects';
import { restrictionSatisfied } from './restriction';
import { isPositiveRecovery } from './skills';
import { createRunnerSimulation, type RaceFrameEffects } from './simulate';
import type { Course, RunnerConfig, SkillConfig } from './types';

export type { RaceSkillRule } from './raceConditions';

export interface RaceBatchRequest {
  readonly course: Course;
  readonly runners: readonly RunnerConfig[];
  readonly rules: Readonly<Record<string, RaceSkillRule>>;
  /** 可选的中盘位置调整情景概率（0..1），未填则不假设发动率。 */
  readonly positionChance?: number;
  readonly trials: number;
  readonly seed: number;
}

export interface RaceSkillTally {
  readonly id: string;
  readonly name: string;
  races: number;
  branchActivations?: Record<string, number>;
  minMeter: number;
  maxMeter: number;
}

export interface RaceTally {
  wins: number;
  placeSum: number;
  lateStarts: number;
  finishSeconds: number;
  finishes: number;
  skills: RaceSkillTally[];
  limitedSkills: string[];
}

export interface RaceBatchProgress {
  readonly completed: number;
  readonly rows: readonly RaceTally[];
}

export interface RaceSkillGain {
  readonly skillId: string;
  readonly samples: number;
  readonly max: number | null;
  readonly mean: number | null;
  readonly median: number | null;
  /** 下标是单场发动次数，值是场数。未建模技能无统计。 */
  readonly activationCounts: readonly number[] | null;
}

export interface RaceSkillRankingProgress {
  readonly completed: number;
  readonly gains?: readonly RaceSkillGain[];
}

const SEED_STEP = 0x6d2b79f5;

/** 每场恰好从主随机流取一次种子。跳到连续区间的开头，分片数不影响样本。 */
export function splitRaceBatch(input: RaceBatchRequest, count: number): RaceBatchRequest[] {
  const size = Math.max(1, Math.min(input.trials, Math.trunc(count)));
  return Array.from({ length: size }, (_, i) => {
    const begin = Math.floor(i * input.trials / size);
    return { ...input, trials: Math.floor((i + 1) * input.trials / size) - begin,
      seed: (input.seed + Math.imul(begin, SEED_STEP)) >>> 0 };
  });
}

export function createRaceRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + SEED_STEP) >>> 0;
    let mixed = Math.imul(state ^ state >>> 15, state | 1);
    mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61);
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
  };
}

function skillSeed(seed: number, id: string): number {
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
  return seed;
}

export function skillActivationChance(runner: RunnerConfig): number {
  const wisdom = Math.min(2000, Math.max(1, softCap(runner.stats.wisdom) * MOTIVATION_WISDOM_MULT[runner.motivation]));
  return Math.max(0.2, 1 - 90 / wisdom);
}

function mergeSpans(regions: readonly Region[]): Region[] {
  const spans: Region[] = [];
  for (const [from, to] of regions.filter(([from, to]) => from < to).sort((a, b) => a[0] - b[0])) {
    const last = spans.at(-1);
    if (last && from < last[1]) spans[spans.length - 1] = [last[0], Math.max(last[1], to)];
    else spans.push([from, to]);
  }
  return spans;
}

/** 赛前选定窗口，冷却期间经过的窗口不会重新抽取。 */
export function sampleWindows(spans: readonly Region[], random: () => number, allCorners: boolean, straight: boolean): Region[] {
  let candidates = spans.slice();
  const windows: Region[] = [];
  while (candidates.length && windows.length < (allCorners ? 4 : 1)) {
    let index = 0;
    if (allCorners || straight) index = Math.floor(random() * candidates.length);
    else if (candidates.length > 1) {
      let offset = random() * candidates.reduce((n, [a,b]) => n + b - a, 0);
      while (index < candidates.length - 1) {
        const [a,b] = candidates[index]!;
        if (offset < b - a) break;
        offset -= b - a;
        index++;
      }
    }
    const [a,b] = candidates[index]!;
    const start = a + random() * Math.max(0, b - a - 10);
    const end = Math.min(start + 10, b);
    windows.push([start, end]);
    candidates = candidates.slice(index + 1);
    if (b - end >= 10) candidates.unshift([end,b]);
  }
  return windows;
}

function prepareRunner(course: Course, runner: RunnerConfig, rules: RaceBatchRequest['rules'], starters: readonly RunnerConfig[], positionChance?: number) {
  const displayed = mergeAlternatives(runner.skills);
  const displayIds = new Map<string, string>();
  const expanded = displayed.flatMap(s => (s.alternatives ?? [s]).map(branch => {
    displayIds.set(branch.id, s.id);
    return withRaceEffects({ ...branch, name: s.name }, rules[branch.id]);
  }));
  runner = { ...runner, skills: expanded };
  const limitedSkills: string[] = [];
  const skills = runner.skills.flatMap(skill => {
    const rule = rules[skill.id];
    if (skill.precision === 'unsupported') {
      if (skill.id !== '202051' || runner.tactic !== 'oonige') limitedSkills.push(skill.name);
      return [];
    }
    if (skill.straightCourseOnly && course.corners.length) return [];
    if (skill.fieldOnly && !rule?.when) {
      limitedSkills.push(skill.name);
      return [];
    }
    const restriction = raceRestriction(skill);
    const clean: SkillConfig = { ...skill, restriction, fieldOnly: false };
    if (restriction && !restrictionSatisfied(restriction, runner, course)) {
      if (restriction.undetermined?.length || restriction.anyOf?.some(clause => clause.undetermined?.length)) limitedSkills.push(skill.name);
      return [];
    }
    const condition = rule ? compileRaceRule(rule, course, runner, starters, skill.id) : undefined;
    if (condition?.unsupported.size || skill.effects.some(effect => effect.type === 'unsupported')) limitedSkills.push(skill.name);
    const passive = hasStartingPassives(clean);
    let regions = skill.randomPosition ? mergeSpans(activationRegions(skill.condition, course)) : [];
    if (rule?.corners?.length && skill.randomPosition) {
      const corners = course.corners.flatMap((corner, index) => {
        const number = courseCornerNumber(index, course.corners.length);
        return rule.corners!.includes(number) && index + 4 >= course.corners.length ? [corner] : [];
      });
      regions = mergeSpans(regions.flatMap(([from, to]) =>
        corners.map(corner => [Math.max(from, corner.start), Math.min(to, corner.end)] as Region)));
      if (!regions.length) return [];
    }
    return [{ skill: clean, condition, passive, regions,
      byCorner: skill.randomPosition && skill.condition.kind === 'cornerFastest' && !rule?.corners?.length }];
  });
  return { runner, skills, displayed, displayIds, positionChance, solo: starters.filter(r => r.tactic === runner.tactic).length === 1, limitedSkills: [...new Set(limitedSkills)] };
}

type PreparedRunner = ReturnType<typeof prepareRunner>;

function postOf(gate: number, count: number): number {
  const single = Math.min(count, 16 - count);
  return gate <= single ? gate : single + Math.ceil((gate - single) / 2);
}

const EMPTY_START: FrameState = { t: 0, x: 0, phase: 0, isSpurt: false };

function enterRace(course: Course, entry: PreparedRunner, seed: number, index: number, gate: number, count: number) {
  const random = createRaceRandom(seed);
  const rawDelay = random() * 0.1;
  const wisdom = Math.max(1, (softCap(entry.runner.stats.wisdom) + tacticWisdomDelta(entry.runner)) * MOTIVATION_WISDOM_MULT[entry.runner.motivation]);
  const rushChance = Math.min(1, (6.5 / Math.log10(0.1 * wisdom + 1)) ** 2 / 100);
  const rushFrom = random() < rushChance ? course.distance * (2 + Math.floor(random() * 8)) / 24 : Infinity;
  const field: FieldObservation = {
    surrounded: false, previousMeter: -1, count, rank: gate, rankChange: 0, gainsMiddle: 0, gainsLate: 0, gainsFinalCorner: 0,
    inside: gate === 1, rushedBehind: 0,
    bestRankSinceFive: Infinity, worstRankSinceFive: 0,
    leadGap: 0, aheadGap: Infinity, behindGap: Infinity, aheadTime: 0, behindTime: 0, blockedTime: 0,
    sideTime: 0, chaseTime: 0, chaseWithoutPass: 0, near: 0, nearAhead: 0, duels: 0, outside: false,
    moving: false, rushed: false, rushes: 0, post: postOf(gate, count), delay: rawDelay,
  };
  const initial = { frame: EMPTY_START, field, hp: 100 };
  const gateEffects: Array<{ id: string; effect: GateEffect }> = [];
  const allowed = new Set<string>();
  // 未通过装配限制的被动仍算持有，但不能提供属性或发动次数。
  const runnerSkills = new Map<string, SkillConfig>(entry.runner.skills.map(skill =>
    [skill.id, hasStartingPassives(skill) ? { ...skill, precision: 'unsupported' } : skill]));
  const runtime = new Map<string, {
    condition: PreparedRunner['skills'][number]['condition']; beforeMet: boolean;
    windows: Region[]; cursor: number; lastAttempt: number;
  }>();
  const chance = skillActivationChance(entry.runner);
  const appliedPassives = new Set<string>();
  for (const { skill, condition, passive, regions, byCorner } of entry.skills) {
    const startEffects = skill.effects.filter(isGateEffect);
    const lot = createRaceRandom(skillSeed(seed, baseIdOf(skill.id)));
    const ownUnique = skill.rarity.startsWith('unique') && skill.rarity !== 'uniqueHeir';
    const negativeGate = startEffects.some(effect => effect.type === 'gateDelayFixed' ? effect.value >= 0.08 : effect.value > 1);
    const eligible = passive || ownUnique || negativeGate || lot() < chance;
    const displayId = entry.displayIds.get(skill.id)!;
    if (passive && (appliedPassives.has(displayId) || condition?.before?.(initial) === false || condition?.when?.(initial) === false ||
        (isLuckySeven(skill.id) && lot() >= 0.5))) {
      runnerSkills.set(skill.id, { ...skill, precision: 'unsupported' });
      continue;
    }
    if (passive) appliedPassives.add(displayId);
    runnerSkills.set(skill.id, skill);
    if (!eligible) continue;
    allowed.add(skill.id);
    if (skill.condition.kind === 'raceStart' && skill.prereq === undefined &&
        condition?.before?.(initial) !== false && condition?.when?.(initial) !== false) {
      for (const effect of startEffects) gateEffects.push({ id: skill.id, effect });
    }
    if (condition || regions.length) runtime.set(skill.id, {
      condition, beforeMet: !condition?.before, cursor: 0, lastAttempt: 0,
      windows: sampleWindows(regions, lot, !!byCorner, skill.condition.kind === 'straightFastest'),
    });
  }
  const delay = applyGateEffects(rawDelay, gateEffects.map(item => item.effect));
  field.delay = delay;
  const runner = { ...entry.runner, skills: [...runnerSkills.values()], runawayCompetition: 'none' as const };
  const greens = startingGreenSkills(runner, course);
  const simulation = createRunnerSimulation(course, runner, { recordTrajectory: false }, {
    startDelay: delay,
    canActivate(skill, frame, _previousMeter, attempt, hp) {
      if (!allowed.has(skill.id)) return false;
      if (skill.condition.kind === 'raceStart' && frame.x > 0) return false;
      const item = runtime.get(skill.id);
      if (!item) return true;
      if (item.windows.length) {
        if (attempt > item.lastAttempt) { item.cursor++; item.lastAttempt = attempt; }
        while (item.cursor < item.windows.length && frame.x >= item.windows[item.cursor]![1]) item.cursor++;
        if (item.cursor >= item.windows.length || frame.x < item.windows[item.cursor]![0]) return false;
      }
      return item.beforeMet && item.condition?.when?.({ frame, field, hp }) !== false;
    },
  });
  const { guts, power, wisdom: wit } = effectiveStatsOf(runner, course);
  const spotDuration = Math.sqrt(700 * guts) * 0.012 *
    RUNAWAY_APTITUDE_DURATION_MOD[aptitudeIndex(runner.tacticAptitude ?? runner.runawayAptitude ?? 'A')]!;
  const effects: RaceFrameEffects = { paceMultiplier: 1, speedBonus: 0, accelerationBonus: 0, speedLimit: Infinity, drainMultiplier: 1 };
  const paceRandom = createRaceRandom(seed ^ 0x91e10da5);
  return { index, gate, field, runner, delay, rawDelay, gateEffects, simulation, effects, random, runtime, rushFrom, greens,
    dynamics: raceDynamics(course, wit, createRaceRandom(seed ^ 0xa41b3109), createRaceRandom(seed ^ 0xd86e3521)),
    wasBlocked: false,
    motion: createLaneMotion(power, createRaceRandom(seed ^ 0x48acd211)()),
    lane: gateLane(gate, course), nextLane: 0, meter: 0, speed: 0, hpFraction: 1, rank: gate, wasRushed: false,
    spotDuration, spotSpeed: (500 * guts) ** 0.6 * 0.0001, spotEnd: 0,
    duelSpeed: (200 * guts) ** 0.708 * 0.0001, duelAccel: (160 * guts) ** 0.59 * 0.0001,
    duelActive: false, duelTimes: new Float64Array(count), chaseTarget: -1,
    nextRushCheck: 0, rushEnd: 0,
    position: createPosition(runner.tactic, course.distance, wit, power, guts, entry.solo, paceRandom,
      createRaceRandom(seed ^ 0x1bf5a7c9), entry.positionChance),
  };
}

type RaceRunner = ReturnType<typeof enterRace>;

function updateField(course: Course, active: readonly RaceRunner[], horse: RaceRunner, leadMeter: number, time: number): void {
  const { field, meter, lane, speed, effects } = horse;
  const forward = horse.runner.tactic === 'nige' || horse.runner.tactic === 'oonige';
  let ahead: RaceRunner | undefined;
  let behind: RaceRunner | undefined;
  let chase: RaceRunner | undefined;
  let spot = false;
  const finalStraight = course.straights?.at(-1)?.start ?? course.corners.at(-1)?.end ?? 0;
  let passGap = Infinity, sameNear = false, threat = false, matched = false;
  let side = false;
  const space = newLaneSpace();
  field.aheadGap = Infinity;
  field.behindGap = Infinity;
  field.near = 0;
  field.nearAhead = 0;
  field.inside = lane < 1.5 * HL;
  field.rushedBehind = 0;
  field.outside = false;
  let front = false, rear = false, outer = false;
  for (const other of active) {
    if (other === horse || time < other.delay) continue;
    const gap = other.meter - meter;
    if (gap < 0 && other.wasRushed) field.rushedBehind++;
    const lateral = other.lane - lane;
    const sameLane = Math.abs(lateral) < 1.5 * HL;
    if (gap > 0) field.aheadGap = Math.min(field.aheadGap, gap);
    if (gap < 0) field.behindGap = Math.min(field.behindGap, -gap);
    if (countsForPass(horse.runner.tactic, other.runner.tactic, gap)) {
      passGap = Math.min(passGap, -gap);
    }
    if (horse.runner.tactic === other.runner.tactic && Math.abs(gap) < 10) sameNear = true;
    if (threatens(horse.runner.tactic, other.runner.tactic, -gap, course.distance)) threat = true;
    if (Math.abs(gap) < 3 && Math.abs(lateral) < 3 * HL) {
      field.near++;
      if (gap > 0) field.nearAhead++;
    }
    if (Math.abs(gap) < 1.05 && Math.abs(lateral) < 2 * HL && lateral !== 0) side = true;
    considerLaneSpace(space, horse, other);
    if (gap > 0 && gap < 3 && sameLane) front = true;
    if (gap < 0 && gap > -3 && sameLane) rear = true;
    if (Math.abs(gap) < 1.5 && lateral > 0 && lateral < 3 * HL) outer = true;
    if (nearRank(other.rank - horse.rank, gap, lateral)) {
      if (other.rank < horse.rank) ahead = other;
      else behind = other;
    }
    if (canChase(gap, lateral, speed, other.speed, horse.simulation.targetSpeed,
        other.simulation.targetSpeed, other.wasBlocked) && (!chase || other.meter < chase.meter)) chase = other;
    if (gap > 0 && lateral < 0 && gap < 5 && lateral > -2.5) field.outside = true;
    if (Math.abs(gap) <= (horse.runner.tactic === 'oonige' ? 5 : 3.75) && Math.abs(lateral) <= CW * (horse.runner.tactic === 'oonige' ? .416 : .165)) {
      if (forward && other.runner.tactic === horse.runner.tactic) spot = true;
    }
    if (meter >= finalStraight) {
      if (other.meter >= finalStraight && duelCheck(horse.duelTimes, other.index, gap, lateral,
          other.speed - speed, other.rank, field.count, horse.hpFraction, other.hpFraction)) matched = true;
    }
  }

  field.leadGap = leadMeter - meter;
  const rankChanged = field.rank !== horse.rank;
  let gained = Math.max(0, field.rank - horse.rank);
  if (meter < 5 || time < 0.2) gained = 0;
  field.rankChange = meter < 5 || time < 0.2 ? 0 : horse.rank - field.rank;
  field.rank = horse.rank;
  if (time >= 5) {
    field.bestRankSinceFive = Math.min(field.bestRankSinceFive, field.rank);
    field.worstRankSinceFive = Math.max(field.worstRankSinceFive, field.rank);
  }
  if (meter >= course.phaseBounds.lateStart) field.gainsLate += gained;
  else if (meter >= course.phaseBounds.midStart) field.gainsMiddle += gained;
  if (meter >= (course.corners.at(-1)?.start ?? Infinity)) field.gainsFinalCorner += gained;
  field.surrounded = front && rear && outer;
  const nextChase = (space.blocker as RaceRunner | undefined)?.index ?? chase?.index ?? -1;
  const continued = !rankChanged;
  field.aheadTime = ahead ? (continued ? field.aheadTime : 0) + DT : 0;
  field.behindTime = behind ? (continued ? field.behindTime : 0) + DT : 0;
  field.chaseTime = nextChase >= 0 ? (horse.chaseTarget === nextChase ? field.chaseTime : 0) + DT : 0;
  field.chaseWithoutPass = nextChase >= 0 && !gained ? (horse.chaseTarget === nextChase ? field.chaseWithoutPass : 0) + DT : 0;
  horse.chaseTarget = nextChase;
  field.blockedTime = space.blocker ? field.blockedTime + DT : 0;
  field.sideTime = side ? field.sideTime + DT : 0;

  if (meter >= horse.rushFrom && field.rushes === 0) {
    field.rushed = true;
    field.rushes = 1;
    horse.nextRushCheck = time + 3;
    horse.rushEnd = time + 12;
  }
  if (field.rushed && time >= horse.nextRushCheck) {
    field.rushed = time < horse.rushEnd && horse.random() >= 0.55;
    horse.nextRushCheck += 3;
  }

  effects.paceMultiplier = horse.position.pace(time, meter, horse.rank === 1, active[0]!.runner.tactic,
    field.behindGap, field.leadGap, passGap, horse.simulation.speedSkill, field.rushed);
  horse.nextLane = nextRaceLane(horse, space, course, horse.rank, horse.motion, horse.simulation.navigation(),
    effects.paceMultiplier < 1);
  field.moving = lane !== horse.nextLane;
  effects.movingLaterally = field.moving;
  effects.speedLimit = laneLimit(meter, space.blocker);
  const dynamics = horse.dynamics(meter, time);
  effects.sectionBonus = dynamics.section;
  effects.speedBonus = dynamics.downhill;
  effects.accelerationBonus = 0;
  effects.drainMultiplier = field.rushed ? 1.6 : 1;
  effects.laneOffset = (lane + horse.nextLane) / 2;
  const mid = horse.position.mid(time, meter, field.leadGap, field.near, sameNear, threat, horse.simulation);
  effects.hpCost = mid?.hpCost ?? 0;
  effects.conserving = mid?.conserving ?? false;
  effects.speedBonus += mid?.bonus ?? 0;

  if (spot && horse.spotEnd === 0 && meter >= 150 && meter < course.distance * 6 / 24) {
    horse.spotEnd = time + horse.spotDuration;
  }
  if (time < horse.spotEnd && meter < course.distance * 9 / 24) {
    effects.speedBonus += horse.spotSpeed;
    effects.drainMultiplier = horse.runner.tactic === 'oonige' ? (field.rushed ? 7.7 : 3.5) : (field.rushed ? 3.6 : 1.4);
  }
  if (effects.paceMultiplier < 1) effects.drainMultiplier *= .6;
  if (dynamics.downhill) effects.drainMultiplier *= .4;
  const dueling = horse.duelActive ? horse.hpFraction >= .05 : matched;
  if (dueling) {
    if (!horse.duelActive) field.duels++;
    effects.speedBonus += horse.duelSpeed;
    effects.accelerationBonus += horse.duelAccel;
  }
  horse.duelActive = dueling;

  const phase = meter < course.phaseBounds.midStart ? 0 :
    meter < course.phaseBounds.lateStart ? 1 : meter < course.phaseBounds.finalStart ? 2 : 3;
  for (const state of horse.runtime.values()) {
    if (!state.beforeMet && state.condition?.before?.({ field, hp: horse.hpFraction * 100,
      frame: { x: meter, t: time, phase, isSpurt: horse.simulation.spurt } })) state.beforeMet = true;
  }
}

interface RaceReplayFrame {
  readonly effects: RaceFrameEffects;
  readonly duration: number;
  readonly lanes?: { readonly rank: number; readonly meter: number; readonly speed: number; readonly opponents: readonly LaneRunner[] };
}

function runField(course: Course, prepared: readonly PreparedRunner[], raceSeed: number,
  focus?: { index: number; frames: RaceReplayFrame[]; recordLanes: boolean }): RaceRunner[] {
  const gateRandom = createRaceRandom(raceSeed);
  const gates = prepared.map((_, index) => index + 1);
  for (let i = gates.length - 1; i > 0; i--) {
    const j = Math.floor(gateRandom() * (i + 1));
    [gates[i], gates[j]] = [gates[j]!, gates[i]!];
  }
  const field = prepared.map((runner, index) =>
    enterRace(course, runner, raceSeed ^ Math.imul(index + 1, 0x9e3779b9), index, gates[index]!, prepared.length));
  const active = [...field];
  const target = focus === undefined ? undefined : field[focus.index]!;
  for (let tick = 0; active.length > 0 && !target?.simulation.done; tick++) {
    const time = tick * DT;
    active.sort((a, b) => b.meter - a.meter || a.gate - b.gate);
    const lead = active[0]!.meter;
    const finished = field.length - active.length;
    for (let i = 0; i < active.length; i++) {
      const horse = active[i]!;
      horse.rank = finished + i + 1;
      horse.wasRushed = horse.field.rushed;
      horse.wasBlocked = horse.field.blockedTime > 0;
    }
    const lanes = focus?.recordLanes && target !== undefined ? {
      rank: target.rank, meter: target.meter, speed: target.speed,
      opponents: active.filter(horse => horse !== target && time >= horse.delay &&
        horse.meter - target.meter <= 20 && horse.meter - target.meter > -2).map(({ meter, speed, lane }) => ({ meter, speed, lane })),
    } : undefined;
    for (const horse of active) {
      horse.nextLane = horse.lane;
      if (time + DT > horse.delay) updateField(course, active, horse, lead, time);
    }
    for (let i = active.length - 1; i >= 0; i--) {
      const horse = active[i]!;
      const duration = time + DT - Math.max(time, horse.delay);
      if (duration <= 0) continue;
      if (focus?.index === horse.index) focus.frames.push({ effects: { ...horse.effects }, duration, lanes });
      horse.simulation.step(horse.effects, duration);
      horse.lane = horse.nextLane;
      horse.field.previousMeter = horse.meter;
      horse.meter = horse.simulation.meter;
      horse.speed = horse.simulation.speed;
      horse.hpFraction = horse.simulation.remainingHp / horse.simulation.maxHp;
      if (horse.simulation.done) active.splice(i, 1);
    }
  }
  return field;
}

function prepareBatch({ course, runners, rules, trials, seed, positionChance }: RaceBatchRequest) {
  if (runners.length < 2 || runners.length > 12 || !Number.isInteger(trials) || trials < 1 || trials > 5000) {
    throw new RangeError('比赛需要 2～12 名参赛者，模拟场次范围为 1～5000。');
  }
  const random = createRaceRandom(seed);
  return { prepared: runners.map(runner => prepareRunner(course, runner, rules, runners, positionChance)),
    nextRaceSeed: () => Math.floor(random() * 4294967296) };
}

export interface RaceBatchPart extends RaceBatchProgress {
  finishTimes: number[][];
}

export function createRaceBatch(input: RaceBatchRequest, recordTimes = false) {
  const finishTimes = input.runners.map(() => [] as number[]);
  const { course, trials } = input;
  const { prepared, nextRaceSeed } = prepareBatch(input);
  const rows: RaceTally[] = prepared.map(runner => ({
    wins: 0, placeSum: 0, lateStarts: 0, finishSeconds: 0, finishes: 0, limitedSkills: runner.limitedSkills,
    skills: runner.displayed.map(skill => ({ id: skill.id, name: skill.name, races: 0,
      branchActivations: skill.alternatives && Object.fromEntries(skill.alternatives.map(s => [s.id, 0])), minMeter: Infinity, maxMeter: -Infinity })),
  }));
  const tallyBySkill = rows.map(row => new Map(row.skills.map(skill => [skill.id, skill])));
  let completed = 0;

  function race(): void {
    const field = runField(course, prepared, nextRaceSeed());
    const results = field.map(horse => ({ horse, result: horse.simulation.result() }));
    results.sort((a, b) => Number(b.horse.meter >= course.distance) - Number(a.horse.meter >= course.distance) ||
      a.result.finishTimeSec - b.result.finishTimeSec || b.horse.meter - a.horse.meter || a.horse.gate - b.horse.gate);
    results.forEach(({ horse, result }, rank) => {
      const row = rows[horse.index]!;
      const finished = horse.meter >= course.distance;
      if (rank === 0 && finished) row.wins++;
      row.placeSum += rank + 1;
      if (horse.delay >= 0.08) row.lateStarts++;
      if (finished) {
        row.finishSeconds += result.finishTimeSec;
        if (recordTimes) finishTimes[horse.index]!.push(result.finishTimeSec);
        row.finishes++;
      }
      const seen = new Set<string>();
      const activations = [...horse.greens.map(skill => ({ skillId: skill.id, atMeter: 0 })), ...result.activations];
      if (horse.runner.tactic === 'oonige') activations.push({ skillId: '202051', atMeter: 0 });
      for (const activation of activations) {
        const skill = tallyBySkill[horse.index]!.get(prepared[horse.index]!.displayIds.get(activation.skillId) ?? activation.skillId);
        if (!skill) continue;
        if (!seen.has(skill.id)) skill.races++;
        if (skill.branchActivations) skill.branchActivations[activation.skillId] = (skill.branchActivations[activation.skillId] ?? 0) + 1;
        seen.add(skill.id);
        skill.minMeter = Math.min(skill.minMeter, activation.atMeter);
        skill.maxMeter = Math.max(skill.maxMeter, activation.atMeter);
      }
    });
    completed++;
  }

  return {
    finishTimes,
    run(count: number): RaceBatchProgress {
      const end = Math.min(trials, completed + count);
      while (completed < end) race();
      return { completed, rows };
    },
  };
}

export interface RaceSkillSamples {
  skillId: string;
  samples: number[];
  activationCounts: number[] | null;
}

export function summarizeSkillSamples({ skillId, samples, activationCounts }: RaceSkillSamples): RaceSkillGain {
  const n = samples.length;
  if (n === 0) return { skillId, samples: 0, max: null, mean: null, median: null, activationCounts };
  samples.sort((a, b) => a - b);
  return { skillId, samples: n, activationCounts,
    max: samples[n - 1]!, mean: samples.reduce((sum, value) => sum + value, 0) / n,
    median: (samples[Math.floor((n - 1) / 2)]! + samples[Math.floor(n / 2)]!) / 2 };
}

export function createRaceSkillRanking(input: RaceBatchRequest, runnerIndex: number) {
  const { course, trials } = input;
  const { prepared, nextRaceSeed } = prepareBatch(input);
  const target = prepared[runnerIndex];
  if (target === undefined) throw new RangeError('找不到要计算技能收益的参赛者。');

  // 同一技能的备选分支合并为一项，复跑时一起关闭这些分支的效果。
  const displayIds = target.displayIds;
  const groups = new Map<string, {
    skillId: string; ids: Set<string>; effectIds: Set<string>; supported: boolean; navigation: boolean;
    samples: number[]; activationCounts: number[];
  }>();
  for (const skill of target.runner.skills) {
    const base = displayIds.get(skill.id)!;
    const group = groups.get(base) ?? {
      skillId: skill.id, ids: new Set<string>(), effectIds: new Set<string>(), supported: false, navigation: false,
      samples: [], activationCounts: [],
    };
    group.ids.add(skill.id);
    group.supported ||= skill.precision !== 'unsupported' || (skill.id === '202051' && target.runner.tactic === 'oonige');
    group.navigation ||= skill.effects.some(isLaneEffect);
    groups.set(base, group);
  }
  for (const { skill } of target.skills) {
    const group = groups.get(displayIds.get(skill.id)!)!;
    if (skill.effects.some(effect => effect.type !== 'unsupported' && !isPositiveRecovery(effect))) group.effectIds.add(skill.id);
  }
  const scored = [...groups.values()].filter(group => group.supported);
  const recordLanes = scored.some(group => group.navigation);
  let completed = 0;

  function* compareRaces(): Generator<void> {
    while (completed < trials) {
      const frames: RaceReplayFrame[] = [];
      const horse = runField(course, prepared, nextRaceSeed(), { index: runnerIndex, frames, recordLanes })[runnerIndex]!;
      const reference = horse.simulation.result();
      const timesByBase = new Map<string, Set<number>>();
      const noteActivation = (id: string, time: number): void => {
        const base = displayIds.get(id) ?? id;
        const times = timesByBase.get(base) ?? new Set<number>();
        times.add(time);
        timesByBase.set(base, times);
      };
      for (const skill of horse.greens) noteActivation(skill.id, 0);
      if (horse.runner.tactic === 'oonige') noteActivation('202051', 0);
      for (const effect of horse.gateEffects) noteActivation(effect.id, 0);
      for (const event of reference.activations) noteActivation(event.skillId, event.atSec);
      // 发动率取整批原始比赛。同一技能在同一帧的多段效果只记一次。
      for (const [base, group] of groups) {
        if (!group.supported) continue;
        const count = timesByBase.get(base)?.size ?? 0;
        group.activationCounts[count] = (group.activationCounts[count] ?? 0) + 1;
      }
      if (horse.meter >= course.distance) {
        const activationTimes = new Map<string, number[]>();
        for (const event of reference.activations) {
          const times = activationTimes.get(event.skillId) ?? [];
          times.push(event.atSec);
          activationTimes.set(event.skillId, times);
        }
        const activated = new Set([...horse.greens.map(skill => skill.id), ...activationTimes.keys()]);
        yield;
        for (const group of scored) {
          // 闸门效果独立于积分器的发动记录。保持该场其他技能和场上修正，单独移除当前技能。
          const startDelay = applyGateEffects(horse.rawDelay,
            horse.gateEffects.filter(item => !group.ids.has(item.id)).map(item => item.effect));
          if (startDelay === horse.delay && ![...group.effectIds].some(id => activated.has(id))) {
            group.samples.push(0);
            continue;
          }
          const other = createRunnerSimulation(course, horse.runner,
            { recordTrajectory: false, inertSkills: group.ids, retainRecovery: true }, { startDelay, activationTimes });
          let lane = gateLane(horse.gate, course);
          const motion = createLaneMotion(horse.motion.power, horse.motion.extraRoll);
          for (let step = 0; !other.done; step++) {
            const frame = frames[step];
            let effects = frame?.effects;
            if (group.navigation && frame?.lanes !== undefined) {
              // 只用原比赛的纵向位置与邻马快照，避免对照时整场马群重新排位。
              const { meter, speed, rank, opponents } = frame.lanes;
              const snapshot = { meter, speed, lane };
              const space = newLaneSpace();
              for (const rival of opponents) considerLaneSpace(space, snapshot, rival);
              lane = nextRaceLane(snapshot, space, course, rank, motion, other.navigation(), frame.effects.paceMultiplier < 1);
              effects = { ...frame.effects, laneOffset: (snapshot.lane + lane) / 2, speedLimit: laneLimit(meter, space.blocker), movingLaterally: lane !== snapshot.lane };
            }
            other.step(effects, frame?.duration);
          }
          if (other.meter >= course.distance) {
            const seconds = other.result().finishTimeSec - reference.finishTimeSec;
            group.samples.push(seconds * reference.spurtTargetSpeed / BODY_LENGTH_METERS);
          }
          yield;
        }
      }
      completed++;
      yield;
    }
  }

  const compare = compareRaces();
  function advance(count: number) {
    for (let task = 0; task < count && completed < trials; task++) compare.next();
    return completed;
  }
  function samples(): RaceSkillSamples[] {
    return [...groups.values()].map(group => ({
      skillId: group.skillId, samples: group.samples,
      activationCounts: group.supported ? Array.from(group.activationCounts, count => count ?? 0) : null,
    }));
  }
  return {
    advance, samples,
    run(count: number): RaceSkillRankingProgress {
      advance(count);
      return completed < trials ? { completed } : { completed, gains: samples().map(summarizeSkillSamples) };
    },
  };
}
