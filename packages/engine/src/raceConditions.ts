import { BODY_LENGTH_METERS } from './constants';
import { courseCornerNumber, type FrameState } from './conditions';
import { isLaneEffect, type RaceEffect } from './raceEffects';
import type { Course, RunnerConfig, SkillConfig } from './types';

export interface RaceSkillRule {
  readonly before?: string;
  readonly when?: string;
  readonly gate?: number;
  readonly effects?: readonly RaceEffect[];
  readonly corners?: readonly number[];
}

// 基础表缺少几何位置时标为不支持。只恢复能由当前引擎验证的条件。
function restoreTiming<T extends SkillConfig>(skill: T, rule: RaceSkillRule | undefined): T {
  if (/^20299[123]$/.test(skill.id)) {
    return { ...skill, precision: 'precise', straightCourseOnly: true };
  }
  if (skill.id === '103003111' || skill.id === '104702111' || skill.id.startsWith('113202211-b')) {
    const uphill = skill.id === '103003111';
    return { ...skill, precision: 'approx', randomPosition: true, conditionalPosition: false,
      condition: uphill ? { kind: 'uphillFastest', withinPct: [50, 100] }
        : { kind: 'straightFastest', phaseFilter: 1, withinPct: [100 * 5 / 12, 100 * 2 / 3] } };
  }
  if (!rule?.when) return skill;
  if (rule.when === 'distance_type==4&hp_per<=30') {
    return { ...skill, precision: 'precise', conditionalPosition: false, hpPercentAtMost: 30,
      condition: { kind: 'phaseAfter', phase: 0 } };
  }
  if (/^(20027[12]|20028[123]|201631|201641|901451)$/.test(skill.id)) {
    return { ...skill, precision: 'approx', fieldOnly: true };
  }
  if (skill.id === '110701211') return { ...skill, precision: 'approx', fieldOnly: true };
  if (/^([19]00191|[19]00341|[19]00431-b[12]|210121)$/.test(skill.id)) {
    // Ding Dong Boo 的普通速度分支也可以在草地发动。
    return { ...skill, precision: 'approx', fieldOnly: true, condition: { kind: 'phaseAfter', phase: 2 },
      restriction: skill.id.endsWith('431-b2') ? undefined : skill.restriction };
  }
  if (/^(101201-b[12]|901201|2030[67]1-b[12])$/.test(skill.id)) {
    return { ...skill, precision: 'approx', fieldOnly: true, condition: { kind: 'phaseAfter', phase: 0 } };
  }
  return skill;
}

/** 补齐原始清洗表中只保留了标签的同场和出闸效果。 */
export function withRaceEffects<T extends SkillConfig>(skill: T, rule: RaceSkillRule | undefined): T {
  skill = restoreTiming(skill, rule);
  // & 取最严格的下限，@ 的任一分支可成立，不能将单一分支的时间限制套到整个技能。
  if (rule?.when?.includes('accumulatetime') && skill.condition.kind !== 'elapsedSec') {
    const seconds = Math.min(...rule.when.split('@').map(group =>
      Math.max(0, ...group.split('&').map(token =>
        Number(/^accumulatetime\s*>=\s*([0-9.]+)$/.exec(token.trim())?.[1] ?? 0)))));
    if (seconds > 0) skill = { ...skill, condition: { ...skill.condition, minElapsedSec: seconds } };
  }
  const effects: readonly RaceEffect[] = rule?.effects ?? (rule?.gate !== undefined
    ? [{ type: 'gateDelayMultiplier', value: rule.gate }] : []);
  if (effects.length === 0 || effects.every(extra => skill.effects.some(effect => effect.type === extra.type))) return skill;
  const extras = effects.filter(extra => !skill.effects.some(effect => effect.type === extra.type));
  const base = skill.effects.filter(effect => effect.type !== 'unsupported' || !/^效果类型(?:10|14|28|35)(?:\(|$)/.test(effect.label));
  const promotable = skill.precision === 'unsupported' && skill.effects.every(effect => effect.type === 'unsupported');
  return { ...skill, effects: [...base, ...extras], precision: promotable
    ? extras.some(isLaneEffect) || base.length > 0 ? 'approx' : 'precise'
    : skill.precision };
}

export const tacticsInGame = { oonige: 1, nige: 1, senko: 2, sashi: 3, oikomi: 4 } as const;
export const distanceInGame = { short: 1, mile: 2, mid: 3, long: 4 } as const;

export interface FieldObservation {
  surrounded: boolean;
  previousMeter: number;
  count: number;
  rank: number;
  rankChange: number;
  bestRankSinceFive: number;
  worstRankSinceFive: number;
  gainsMiddle: number;
  gainsLate: number;
  gainsFinalCorner: number;
  leadGap: number;
  aheadGap: number;
  behindGap: number;
  aheadTime: number;
  behindTime: number;
  blockedTime: number;
  sideTime: number;
  chaseTime: number;
  chaseWithoutPass: number;
  near: number;
  nearAhead: number;
  duels: number;
  outside: boolean;
  moving: boolean;
  rushed: boolean;
  rushes: number;
  post: number;
  delay: number;
  rushedBehind: number;
  inside: boolean;
}

type Context = { field: FieldObservation; frame: FrameState; hp: number };
type Check = (context: Context) => boolean;
type Value = (context: Context) => number;

export function compileRaceRule(rule: RaceSkillRule | undefined, course: Course, runner: RunnerConfig,
  starters: readonly RunnerConfig[], skillId: string) {
  const unsupported = new Set<string>();
  const finalCorner = course.corners.at(-1);
  const finalStraight = course.straights?.at(-1)?.start ?? finalCorner?.end ?? 0;
  const corner = ({ frame }: Context) => course.corners.findIndex(section => section.start <= frame.x && frame.x < section.end);
  const cornerNumber: Value = context => {
    const index = corner(context);
    return index < 0 ? 0 : courseCornerNumber(index, course.corners.length);
  };
  const values: Record<string, Value> = {
    running_style_count_same: () => starters.filter(other => tacticsInGame[other.tactic] === tacticsInGame[runner.tactic]).length,
    running_style_count_same_rate: () => starters.filter(other => tacticsInGame[other.tactic] === tacticsInGame[runner.tactic]).length * 100 / starters.length,
    same_skill_horse_count: () => starters.filter(other => other.skills.some(skill => skill.id === skillId)).length,
    temptation_opponent_count_behind: ({ field }) => field.rushedBehind,
    furlong: ({ frame }) => Math.floor(frame.x / 200),
    always: () => 1,
    accumulatetime: ({ frame }) => frame.t,
    phase: ({ frame }) => frame.phase,
    distance_rate: ({ frame }) => frame.x / course.distance * 100,
    remain_distance: ({ frame }) => course.distance - frame.x,
    running_style: () => tacticsInGame[runner.tactic],
    distance_type: () => distanceInGame[course.distanceType ??
      (course.distance < 1600 ? 'short' : course.distance <= 1800 ? 'mile' : course.distance <= 2400 ? 'mid' : 'long')],
    course_distance: () => course.distance,
    ground_type: () => course.surface === 'turf' ? 1 : 2,
    ground_condition: () => (runner.groundCondition ?? 0) + 1,
    weather: () => runner.weather ?? 1,
    season: () => runner.season ?? 1,
    rotation: () => course.rotation ?? 0,
    is_basis_distance: () => Number(course.distance % 400 === 0),
    is_abroad: () => Number(!!course.overseas),
    is_dirtgrade: () => Number(!!course.dirtGrade),
    track_id: () => 10000 + Number(course.id.slice(2, 4)),
    motivation: () => ['worst', 'bad', 'normal', 'good', 'best'].indexOf(runner.motivation) + 1,
    base_speed: () => runner.stats.speed,
    base_stamina: () => runner.stats.stamina,
    base_power: () => runner.stats.power,
    base_guts: () => runner.stats.guts,
    base_wiz: () => runner.stats.wisdom,
    corner: cornerNumber,
    corner_count: ({ frame }) => course.corners.filter(section => section.start <= frame.x).length,
    is_finalcorner: ({ frame }) => Number(finalCorner !== undefined && frame.x >= finalCorner.start),
    is_finalcorner_laterhalf: ({ frame }) => Number(finalCorner !== undefined && frame.x >=
      (finalCorner.start + finalCorner.end) / 2 && frame.x < finalCorner.end),
    is_last_straight: ({ frame }) => Number(frame.x >= finalStraight),
    is_last_straight_onetime: ({ frame, field }) => Number(field.previousMeter < finalStraight && frame.x >= finalStraight),
    is_lastspurt: ({ frame }) => Number(frame.isSpurt),
    is_run_at_full_speed: ({ frame }) => Number(frame.isSpurt),
    slope: ({ frame }) => Math.sign(course.slopes.find(section => section.start <= frame.x && frame.x < section.end)?.gradient ?? 0) === -1
      ? 2 : Number(course.slopes.some(section => section.start <= frame.x && frame.x < section.end && section.gradient > 0)),
    hp_per: ({ hp }) => hp,
    order: ({ field }) => field.rank,
    change_order_onetime: ({ field }) => field.rankChange,
    change_order_up_middle: ({ field }) => field.gainsMiddle,
    change_order_up_end_after: ({ field }) => field.gainsLate,
    change_order_up_finalcorner_after: ({ field }) => field.gainsFinalCorner,
    bashin_diff_infront: ({ field }) => field.aheadGap / BODY_LENGTH_METERS,
    bashin_diff_behind: ({ field }) => field.behindGap / BODY_LENGTH_METERS,
    distance_diff_top: ({ field }) => field.leadGap,
    distance_diff_top_float: ({ field }) => field.leadGap,
    distance_diff_rate: ({ field }) => field.leadGap / course.distance * 100,
    is_overtake: ({ field }) => Number(field.chaseTime > 0),
    is_behind_in: ({ field }) => Number(field.outside),
    is_move_lane: ({ field }) => Number(field.moving),
    overtake_target_time: ({ field }) => field.chaseTime,
    overtake_target_no_order_up_time: ({ field }) => field.chaseWithoutPass,
    infront_near_lane_time: ({ field }) => field.aheadTime,
    behind_near_lane_time: ({ field }) => field.behindTime,
    behind_near_lane_time_set1: ({ field }) => field.behindTime,
    blocked_front: ({ field }) => Number(field.blockedTime > 0),
    blocked_front_continuetime: ({ field }) => field.blockedTime,
    blocked_side_continuetime: ({ field }) => field.sideTime,
    near_count: ({ field }) => field.near,
    near_infront_count: ({ field }) => field.nearAhead,
    is_surrounded: ({ field }) => Number(field.surrounded),
    compete_fight_count: ({ field }) => field.duels,
    is_temptation: ({ field }) => Number(field.rushed),
    temptation_count: ({ field }) => field.rushes,
    post_number: ({ field }) => field.post,
    is_badstart: ({ field }) => Number(field.delay >= 2 / 30),
    is_goodstart: ({ field }) => Number(field.delay < 0.02),
  };

  // 这些条件由原来的几何区间、装配限制或发动史检查负责。
  const checkedByRunner = /_random(?:_|$)|^(phase_(firsthalf|laterhalf|firstquarter)|is_tight_track|straight_front_type|activate_count_(?!all_team$)|is_activate_(any_skill|heal_skill|other_skill_detail)|is_used_skill_id|is_exist_skill_id)/;
  const compare = (operator: string): ((actual: number, required: number) => boolean) => {
    switch (operator) {
      case '==': return (actual, required) => actual === required;
      case '!=': return (actual, required) => actual !== required;
      case '<': return (actual, required) => actual < required;
      case '<=': return (actual, required) => actual <= required;
      case '>': return (actual, required) => actual > required;
      default: return (actual, required) => actual >= required;
    }
  };
  const compile = (expression: string | undefined): Check | undefined => {
    if (!expression) return undefined;
    const branches = expression.split('@').map(branch => branch.split('&').flatMap((token): Check[] => {
      const match = /^(\w+)\s*(==|!=|<=|>=|<|>)\s*(-?\d+(?:\.\d+)?)$/.exec(token.trim());
      if (!match) { unsupported.add(token); return [() => false]; }
      const key = match[1]!;
      const operator = match[2]!;
      const source = match[3]!;
      const threshold = Number(source);
      const test = compare(operator);
      if (key === 'lane_type' && threshold === 0) return [({ field }) => test(field.inside ? 0 : 1, 0)];
      // 幸运 7 的独立抽选在每场开赛时执行一次。
      if (key === 'random_lot' && isLuckySeven(skillId) && token === 'random_lot==50') return [];
      if (key === 'order_rate') return [({ field }) => test(field.rank, Math.round(threshold * field.count / 100))];
      if (key === 'lastspurt' && (threshold === 1 || threshold === 2)) {
        return [({ frame }) => test(frame.isSpurt ? threshold : 0, threshold)];
      }
      const held = /^order_rate_(in|out)(\d+)_continue$/.exec(key);
      if (held) return [({ field, frame }) => {
        const boundary = Math.round(Number(held[2]) * field.count / 100);
        const condition = frame.t >= 5 && (held[1] === 'in' ? field.worstRankSinceFive <= boundary : field.bestRankSinceFive > boundary);
        return test(Number(condition), threshold);
      }];
      const read = values[key];
      if (read) return [context => test(read(context), threshold)];
      if (checkedByRunner.test(key)) return [];
      unsupported.add(key);
      return [() => false];
    }));
    return context => branches.some(branch => branch.every(test => test(context)));
  };

  return { before: compile(rule?.before), when: compile(rule?.when), unsupported };
}

export function isLuckySeven(id: string): boolean {
  return id === '201561' || id === '201562';
}

export function raceRestriction(skill: SkillConfig) {
  return skill.restriction && {
    ...skill.restriction,
    undetermined: skill.restriction.undetermined?.filter(token =>
      !token.startsWith('post_number') && !(isLuckySeven(skill.id) && token === 'random_lot==50')),
  };
}
