import { HL } from './raceLane';
import { baseSpeedOf } from './speed';
import type { Course } from './types';

// https://umamusu.wiki/Game:Mechanics — Vision, Overtake Targets, Skill Conditions.
export function nearRank(rankDifference: number, gap: number, lateral: number) {
  return Math.abs(rankDifference) === 1 && Math.abs(gap) < 2.5 && Math.abs(lateral) < HL;
}

export function canChase(gap: number, lateral: number, speed: number, otherSpeed: number,
  target: number, otherTarget: number, blocked: boolean) {
  return gap >= 1 && gap <= 20 && Math.abs(lateral) <= (gap / 20 * 11.5 + 2) * HL / 2 &&
    gap < 15 * (speed - otherSpeed) && (target > otherTarget || (blocked && target > otherSpeed));
}

// Randomness Per Section, Slope Modifier. 两条独立随机流，不挤占技能抽选。
export function raceDynamics(course: Course, wit: number, sectionRoll: () => number, slopeRoll: () => number) {
  const base = baseSpeedOf(course);
  const maxPct = wit / 5500 * Math.log10(.1 * Math.max(1,wit));
  const slopes = course.slopes.filter(s => s.gradient < 0);
  let section = -1, change = 0, next = 0, active = false;
  let previous: typeof slopes[number] | undefined;
  return (meter: number, time: number) => {
    const index = Math.floor(24 * meter / course.distance);
    if (section !== index) {
      section = index;
      change = base * (maxPct - .65 * sectionRoll()) / 100;
    }
    const slope = slopes.find(s => meter >= s.start && meter < s.end);
    if (slope !== previous) {
      previous = slope;
      next = time;
      active = false;
    }
    if (slope && time + 1e-8 >= next) {
      active = active ? slopeRoll() >= .2 : slopeRoll() < wit * .0004;
      next += 1;
    }
    return { section: change, downhill: slope && active ? .3 + Math.abs(slope.gradient) / 10 : 0 };
  };
}
