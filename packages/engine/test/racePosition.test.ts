import { expect, test } from 'vitest';
import { createRaceBatch, sampleWindows } from '../src/raceBatch';
import { countsForPass, courseAdvance, createPosition, threatens } from '../src/racePosition';
import { freshRunner, speedSkill } from './fixtures';
import type { Course } from '../src/types';

const course: Course = {
  id: 'c10901', name: '测试', venue: '阪神', surface: 'turf', distanceType: 'short', distance: 1200,
  corners: [{ n: 1, start: 300, end: 500 }, { n: 2, start: 600, end: 900 }], slopes: [],
  phaseBounds: { midStart: 200, lateStart: 800, finalStart: 1000 },
};

test('最终直线一次性条件只给进入帧，不在其后补开', () => {
  const skills = ['entry','late','normal'].map(id => speedSkill(id, .2, 2,
    { rarity: 'unique1', condition: { kind: 'phase', phase: 2 } }));
  const rules = {
    entry: { when: 'is_last_straight_onetime==1' },
    late: { when: 'is_last_straight_onetime==1&distance_rate>=78' },
    normal: { when: 'is_last_straight==1&distance_rate>=78' },
  };
  const { rows } = createRaceBatch({ runners: [freshRunner(skills), freshRunner()], course, rules, seed: 7, trials: 3 }).run(3);
  expect(rows[0]!.skills.map(s => s.races)).toEqual([3,0,3]);
});

test('直线按段抽取，弯道最多四个不重叠的十米窗口', () => {
  const spans = [[100, 600], [700, 720]] as const;
  expect(sampleWindows(spans, () => .5, false, true)).toEqual([[705,715]]);
  expect(sampleWindows(spans, () => 0, true, false)).toEqual([[100,110],[110,120],[120,130],[130,140]]);
  expect(sampleWindows(spans, () => .5, true, false)).toEqual([[705,715]]);
});

test('内道不扣距离，跨弯道两端只对弧线计额外路程', () => {
  expect(courseAdvance(course, 290, 220, 0)).toBe(220);
  expect(courseAdvance(course, 290, 220 + Math.PI, 2)).toBeCloseTo(220);
});

test('京都 3000 米普通逃可追越前方大逃，仍受智力抽选和位置保持区间限制', () => {
  const pace = (gap: number, roll: number, x = 500) => {
    const p = createPosition('nige', 3000, 1200, 1200, 1200, false, () => roll, () => 0);
    const target = countsForPass('nige', 'oonige', gap) ? -gap : Infinity;
    return p.pace(26, x, false, 'oonige', 5, gap, target, false, false);
  };
  expect(pace(8, 0)).toBe(1.05);
  expect(pace(8, .99)).toBe(1);
  expect(pace(8, 0, 1250)).toBe(1);
  expect(countsForPass('nige', 'oonige', -2)).toBe(false);
  expect(countsForPass('oonige', 'nige', 8)).toBe(false);
  expect(countsForPass('nige', 'nige', 8)).toBe(true);
  expect(countsForPass('sashi', 'oonige', 8)).toBe(false);
});

test('大逃防守有距离退出、冷却与位置保持终点', () => {
  const p = createPosition('oonige', 1200, 1200, 1200, 1200, true, () => 0, () => 0);
  const pace = (t: number, x: number, gap: number) => p.pace(t,x,true,'oonige',gap,0,Infinity,false,false);
  expect(pace(4,80,14)).toBe(1.04);
  expect(pace(5,100,18)).toBe(1);
  expect(pace(7,140,14)).toBe(1);
  expect(pace(8,160,14)).toBe(1.04);
  expect(pace(25,500,14)).toBe(1);
});

test('温存抑制位置调整，体力恢复后只在发动帧扣除额外消耗', () => {
  const p = createPosition('senko', 1200, 1200, 1200, 1200, true, () => 0, () => 0, 1);
  const mid = (t: number, hp: number) => p.mid(t,500 + t*20,10,1,false,true,{remainingHp: hp, requiredHp: () => 100});
  expect(threatens('senko','sashi',2,1200)).toBe(true);
  expect(threatens('sashi','senko',2,1200)).toBe(false);
  expect(mid(0,80)).toEqual({ bonus: 0, hpCost: 0, conserving: true });
  expect(mid(2,200)!.hpCost).toBeCloseTo(10.8);
  expect(mid(3,200)!.hpCost).toBe(0);
  expect(mid(3,200)!.bonus).toBeGreaterThan(0);
  expect(mid(4,200)!.bonus).toBe(0);
  expect(mid(13,200)).toBeUndefined();
});
