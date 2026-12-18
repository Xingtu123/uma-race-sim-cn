import { DT } from './constants';
import type { Course } from './types';

// 所有横坐标用米。CW 是换算单位，不是由参赛人数决定的跑道边界。
export const CW = 11.25;
export const HL = CW / 18;
export type LaneRunner = { meter: number; lane: number; speed: number };

export function gateLane(gate: number, course: Course) {
  const offset = course.venue === '大井' ? 0 : gate >= 14 ? 1.86 : gate >= 10 ? .6 : 0;
  return (gate - 1) * HL + offset;
}

export function newLaneSpace() {
  return { blocker: undefined as LaneRunner | undefined, inside: Infinity, outside: Infinity,
    bump: 0, target: undefined as LaneRunner | undefined };
}
type LaneSpace = ReturnType<typeof newLaneSpace>;

export function considerLaneSpace(space: LaneSpace, horse: LaneRunner, other: LaneRunner) {
  const gap = other.meter - horse.meter;
  const lateral = other.lane - horse.lane;
  if (Math.abs(gap) < 1.05 && Math.abs(lateral) < 2 * HL) {
    if (lateral > 0) space.outside = Math.min(space.outside, lateral);
    if (lateral < 0) space.inside = Math.min(space.inside, -lateral);
    if (Math.abs(gap) < .4 && lateral < 0 && -lateral < .4 * HL)
      space.bump = Math.max(space.bump, .4 * HL + lateral);
  }
  if (gap > 0 && gap < 2 && Math.abs(lateral) <= (1 - .3 * gap) * .75 * HL &&
      (!space.blocker || other.meter < space.blocker.meter)) space.blocker = other;
  // 只对当前路径前方、以现速度能在 15 秒内追上的对手提前寻找空位。
  if (gap >= 1 && gap <= 20 && Math.abs(lateral) < .8 * HL && gap < 15 * (horse.speed - other.speed) &&
      (!space.target || other.meter < space.target.meter)) space.target = other;
}

export function laneLimit(meter: number, blocker?: LaneRunner) {
  return blocker ? blocker.speed * (.988 + .006 * (blocker.meter - meter)) : Infinity;
}

export function createLaneMotion(power: number, extraRoll: number) {
  return { power, extraRoll, velocity: 0, extra: undefined as number | undefined, passUntil: 0, passLane: 0 };
}

export function nextRaceLane(horse: LaneRunner, space: LaneSpace, course: Course, rank: number,
  motion: ReturnType<typeof createLaneMotion>, navigation: { speed: number; target?: number }, slowing: boolean) {
  const { meter, lane } = horse;
  const lastBend = course.corners.at(-1);
  const late = meter >= course.phaseBounds.lateStart;
  const middle = meter >= course.phaseBounds.midStart;
  const inward = Math.max(0, space.inside - .8 * HL);
  const outward = Math.max(0, space.outside - .8 * HL);
  if (lastBend && meter >= lastBend.start && motion.extra === undefined)
    motion.extra = CW * (.5 * Math.min(1, lane / (.1 * CW)) + .1 * motion.extraRoll);
  const onStraight = lastBend && meter >= lastBend.end;
  const rival = space.blocker ?? space.target;
  motion.passUntil = Math.max(0, motion.passUntil - DT);
  let target = lane;
  if (navigation.target !== undefined) target = navigation.target * CW;
  else if (rival) {
    // 简化选道：从最近的阻挡者两侧取可达且代价较低的空位。
    const left = rival.lane - HL, right = rival.lane + HL;
    const leftCost = left >= 0 && lane - left <= inward ? lane - left : Infinity;
    const rightCost = right <= CW && right - lane <= outward ?
      (right - lane) * (late ? 1.15 : middle ? 1 : 100) : Infinity;
    if (Number.isFinite(leftCost) || Number.isFinite(rightCost)) {
      target = leftCost <= rightCost ? left : right;
      motion.passLane = target;
      motion.passUntil = 1.5;
    }
  } else if (motion.passUntil > 0) target = motion.passLane;
  else if (slowing) target = .18 * CW;
  else if (onStraight && motion.extra !== undefined) target = Math.max(lane, motion.extra);
  else if (middle && !late && space.inside < 1.75 * HL) target = lane - space.inside + 2 * HL;
  else if (!late) target = Math.min(lane, .05 * CW);

  target = Math.max(0, Math.min(CW, target));
  if (lane === target) motion.velocity = 0;
  else {
    const modifier = late ? 1 + rank * .01 : meter < (course.corners[0]?.start ?? 0) ? 1 + lane / CW * .05 : 1;
    const desired = .02 * (.3 + .001 * motion.power) * modifier;
    motion.velocity += Math.max(-.03 * DT, Math.min(.03 * DT, desired - motion.velocity));
  }
  const step = CW * DT * Math.min(.6, Math.max(0, motion.velocity + navigation.speed));
  const move = target > lane ? Math.min(target - lane, step, outward)
    : -Math.min(lane - target, step * (1 + lane / CW), inward);
  if (lane + move === target) motion.velocity = 0;
  return Math.min(CW, lane + (space.bump || move));
}

export function duelCheck(times: Float64Array, index: number, gap: number, lateral: number,
  speedGap: number, targetRank: number, count: number, hp: number, targetHp: number) {
  // 先按同一对手的空间距离累计。接近期间的速度差和名次变化不清空计时。
  const close = Math.abs(gap) < 3 && Math.abs(lateral) < .25 * CW;
  const seconds = close ? times[index]! + DT : 0;
  times[index] = seconds;
  return seconds > 2 + 1e-8 && targetRank <= Math.ceil(count / 2) &&
    Math.abs(speedGap) < .6 && hp >= .15 && targetHp >= .15;
}
