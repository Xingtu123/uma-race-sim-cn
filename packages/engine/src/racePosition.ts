import type { Course, Tactic } from './types';

const order: Record<Tactic, number> = { oonige: 0, nige: 1, senko: 2, sashi: 3, oikomi: 4 };
const defend = [[0,2,7,8,8], [0,0,4,8,8], [0,0,0,5,6], [0,0,0,0,3], [0,0,0,0,0]];

// 位置保持的追越目标与中盘同跑法判定分开。gap 为对手位置减自身位置。
export function countsForPass(style: Tactic, rival: Tactic, gap: number): boolean {
  return style === rival || (style === 'nige' && rival === 'oonige' && gap > 0);
}

export function threatens(style: Tactic, rival: Tactic, gap: number, distance: number) {
  return gap > 0 && order[rival] > order[style] &&
    gap < defend[order[style]]![order[rival]]! + 0.0003 * (distance + 1000);
}

export function createPosition(style: Tactic, distance: number, wisdom: number, power: number, guts: number,
  solo: boolean, roll: () => number, midRoll: () => number, positionChance?: number) {
  const i = order[style];
  const section = Math.floor(distance / 24);
  const wit = Math.max(0, Math.log10(wisdom * 0.1));
  const scale = 1 + 0.0008 * (distance - 1000);
  const min = i === 2 ? 3 : (i === 3 ? 6.5 : 7.5) * scale;
  const max = (i === 2 ? 5 : i === 3 ? 7 : 8) * scale;
  const defense = i === 0 ? 17.5 : solo ? 12.5 : 4.5;
  let mode: 'normal'|'defend'|'pass'|'up'|'down'|'ex' = 'normal';
  let until = 0, check = 2, goal = 0;
  const cost = distance <= 1800 ? .3 : distance <= 2100 ? .5 : distance <= 2200 ? .8 :
    distance <= 2400 ? 1 : distance <= 2600 ? 1.1 : 1.2;
  const adjust = (2 * Math.sqrt(power / 1500) + (guts / 3000) ** .2) * .1 * [.2,.8,1,1,1][i]!;
  const secure = Math.sqrt(guts / 2000) * .3 * [.2,1,1,.8,0][i]!;
  let nextMid = 0, boostEnd = 0, bonus = 0, conserving = false;
  return {
    pace(t: number, x: number, first: boolean, leader: Tactic, behind: number, lead: number,
      sameGap: number, buff: boolean, rushed: boolean) {
      if (x >= distance * 10 / 24 || x < section) return 1;
      const ex = order[leader] > i;
      if (mode !== 'normal' && (x >= until || (mode === 'ex' && !ex) ||
          (mode === 'defend' && (!first || behind > defense)) ||
          (mode === 'pass' && sameGap > (i === 0 ? 27.5 : 10)) ||
          (mode === 'up' && lead <= goal) || (mode === 'down' && (lead >= goal || buff || rushed)))) {
        mode = 'normal';
        check = t + 3;
      }
      if (mode === 'normal' && t + 1e-8 >= check) {
        check = t + 2;
        until = x + section * (i === 0 ? 3 : 1);
        if (ex) mode = 'ex';
        else if (i <= 1 || rushed) {
          if (first && behind < defense && (rushed || roll() < wit * .2)) mode = 'defend';
          else if (!first && (rushed || (sameGap < 0 && roll() < wit * .2))) mode = 'pass';
        } else if (!first && lead < min && !buff) {
          mode = 'down';
          goal = min + roll() * (max - min) * (x < distance / 6 ? 1 : .5);
        } else if (lead > max && roll() < wit * .15) {
          mode = 'up';
          goal = min + roll() * (max - min);
        }
      }
      return mode === 'ex' ? 2 : mode === 'down' ? (x < distance / 6 ? .915 : .945)
        : mode === 'pass' ? 1.05 : mode === 'normal' ? 1 : 1.04;
    },
    mid(t: number, x: number, lead: number, near: number, sameNear: boolean, threat: boolean,
      sim: { remainingHp: number; requiredHp(): number }) {
      let hpCost = 0;
      if (x < distance * 10 / 24 || x >= distance * 15 / 24) return;
      if (t + 1e-8 >= nextMid) {
        conserving = sim.remainingHp < sim.requiredHp() * (1.035 + midRoll() * .005) &&
          midRoll() < .3 * (wisdom / 1000 + wisdom ** .03);
        bonus = 0;
        if (!conserving) {
          const behind = lead > [0,0,2.5,5,10][i]! * scale;
          // 公开资料未给出完整条件概率。仅在用户设置情景概率时加入。
          if (positionChance && (behind || near > 0) && midRoll() < positionChance) {
            bonus += adjust * (sameNear ? 1 : i === 0 ? 2 : i === 1 ? 1.1 : 1);
            hpCost += 20 * ([1.5,1.2,1,1,1][i]! * cost + (behind ? 0 : .5));
          }
          if (threat && midRoll() < .2) {
            bonus += secure * (sameNear ? 1 : i === 0 ? 7 : i === 1 ? 2 : 1);
            hpCost += 20 * [1.2,1,.8,.8,0][i]! * cost;
          }
        }
        boostEnd = t + 2;
        nextMid = t + (bonus ? 3 : 2);
      }
      return { bonus: t + 1e-8 < boostEnd ? bonus : 0, hpCost, conserving };
    },
  };
}

// 缺少实际半径，以每个编号弯道转过 90° 估算。跨边界的直线部分不扣距离。
export function courseAdvance(course: Course, x: number, step: number, lane: number): number {
  if (lane <= 0) return step;
  let pos = x;
  for (const { start, end } of course.corners) {
    if (end <= pos || end <= start) continue;
    if (start >= pos + step) break;
    if (pos < start) { step -= start - pos; pos = start; }
    const factor = 1 + lane * Math.PI / (2 * (end - start));
    const remaining = (end - pos) * factor;
    if (step <= remaining) return pos - x + step / factor;
    step -= remaining;
    pos = end;
  }
  return pos - x + step;
}
