import { describe, expect, test } from 'vitest';
import { activationRegions, courseCornerNumber, inRegion, straightGaps } from '../src/conditions';
import { TOKYO_TURF_2400 as C } from './fixtures';

describe('发动条件 → 可发动区间(静态预解析)', () => {
  test('只有两个弯的赛道按游戏编号显示 3、4 号弯', () => {
    const corners = C.corners.slice(-2);
    const course = { ...C, corners };
    expect(corners.map((_, index) => courseCornerNumber(index, corners.length))).toEqual([3, 4]);
    expect(activationRegions({ kind: 'cornerN', n: 1 }, course)).toEqual([]);
    expect(activationRegions({ kind: 'cornerN', n: 3 }, course)).toEqual([[1230, 1470]]);
  });

  test('超过四个弯时，固定编号条件覆盖两圈符合的弯道', () => {
    const corners = [
      { n: 1, start: 100, end: 246 }, { n: 2, start: 246, end: 496 },
      { n: 3, start: 875, end: 1125 }, { n: 4, start: 1125, end: 1375 },
      { n: 5, start: 1700, end: 1950 }, { n: 6, start: 1950, end: 2190 },
    ];
    const course = { ...C, corners };
    expect(corners.map((_, index) => courseCornerNumber(index, corners.length))).toEqual([3, 4, 1, 2, 3, 4]);
    expect(activationRegions({ kind: 'cornerN', n: 3 }, course)).toEqual([[100, 246], [1700, 1950]]);
    expect(activationRegions({ kind: 'finalCorner' }, course)).toEqual([[1950, 2190]]);
  });
  test('弯道最快 → 全部弯道(一次性技能命中首段;带冷却技能逐段再发动)', () => {
    expect(activationRegions({ kind: 'cornerFastest' }, C)).toEqual([[160, 420], [620, 830], [1230, 1470], [1760, 1980]]);
  });

  test('最终弯道 → 最后一个弯道;最终第3弯道 → 倒数第三(4 弯道中为第 2 个)', () => {
    expect(activationRegions({ kind: 'finalCorner' }, C)).toEqual([[1760, 1980]]);
    expect(activationRegions({ kind: 'thirdCornerFromEnd' }, C)).toEqual([[620, 830]]);
  });

  test('最终弯道后半 → 后半段(触发代码 is_finalcorner_laterhalf)', () => {
    expect(activationRegions({ kind: 'finalCorner', part: 'laterHalf' }, C)).toEqual([[1870, 1980]]);
  });

  test('终盘弯道 → 终盘内首个弯道,起点与终盘分界取大', () => {
    expect(activationRegions({ kind: 'lateCorner' }, C)).toEqual([[1440, 1470]]);
  });

  test('最终直线 → 最后弯道结束至终点', () => {
    expect(activationRegions({ kind: 'finalStraight' }, C)).toEqual([[1980, 2400]]);
  });

  test('直线最快 → 全部直线段', () => {
    expect(activationRegions({ kind: 'straightFastest' }, C)).toEqual([[0, 160], [420, 620], [830, 1230], [1470, 1760], [1980, 2400]]);
  });

  test('直线最快·限最终盘 → 裁剪到最终盘边界内(不再提前到直线段起点)', () => {
    // 夹具最终直线段为 [1980, 2400],最终盘 [1920, 2400] → 交集为 [1980, 2400]
    expect(activationRegions({ kind: 'straightFastest', phaseFilter: 3 }, C)).toEqual([[1980, 2400]]);
  });

  test('末脚(动态) → 区间为 [终盘分界, 终点]', () => {
    expect(activationRegions({ kind: 'lastSpurt' }, C)).toEqual([[1440, 2400]]);
  });

  test('直线最快·末脚内 → 返回终盘分界后的所有直线段(运行时按 isSpurt 判定)', () => {
    expect(activationRegions({ kind: 'straightFastest', spurt: true }, C)).toEqual([[1470, 1760], [1980, 2400]]);
  });

  test('下坡最快 → 全部下坡段', () => {
    expect(activationRegions({ kind: 'downhillFastest' }, C)).toEqual([[1250, 1500]]);
  });

  test('仅中盘 → [中盘分界, 终盘分界);中盘后半 → 后半段(触发代码 phase_laterhalf_random)', () => {
    expect(activationRegions({ kind: 'phase', phase: 1 }, C)).toEqual([[480, 1440]]);
    expect(activationRegions({ kind: 'phase', phase: 1, part: 'laterHalf' }, C)).toEqual([[960, 1440]]);
    expect(activationRegions({ kind: 'phase', phase: 2, part: 'firstQuarter' }, C)).toEqual([[1440, 1560]]);
  });

  test('行驶距离 100m·基准最终盘 → 点条件 2020m', () => {
    const r = activationRegions({ kind: 'distanceRun', meters: 100, base: 'finalStart' }, C);
    expect(r).toEqual([[2020, 2020]]);
    expect(inRegion(r[0]!, 2020)).toBe(true);
    expect(inRegion(r[0]!, 2019)).toBe(false);
  });

  test('剩余 200m → 点条件 2200m;剩余 [600,800] → 区间 [1600,1800];地点 50% → 1200m', () => {
    expect(activationRegions({ kind: 'distanceLeft', fromMeters: 200, toMeters: 200 }, C)).toEqual([[2200, 2200]]);
    expect(activationRegions({ kind: 'distanceLeft', fromMeters: 600, toMeters: 800 }, C)).toEqual([[1600, 1800]]);
    expect(activationRegions({ kind: 'positionPct', pct: 50 }, C)).toEqual([[1200, 1200]]);
  });

  test('行进距离百分比窗口(触发代码 distance_rate>=50&<=60)→ [1200, 1440]', () => {
    expect(activationRegions({ kind: 'distanceRate', fromPct: 50, toPct: 60 }, C)).toEqual([[1200, 1440]]);
  });

  test('第3弯道·行进≥50%(触发代码 corner==3&distance_rate>=50)→ 裁剪到 [1230,1470]', () => {
    expect(activationRegions({ kind: 'cornerN', n: 3, withinPct: [50, 100] }, C)).toEqual([[1230, 1470]]);
    expect(activationRegions({ kind: 'cornerN', n: 2, withinPct: [50, 100] }, C)).toEqual([]);
  });

  test('看台对面直线(触发代码 straight_front_type==2)→ frontType=2 的直线段', () => {
    expect(activationRegions({ kind: 'backStraight' }, C)).toEqual([[420, 620], [830, 1230]]);
  });

  test('直线段划分:4 弯道 → 5 段直线', () => {
    expect(straightGaps(C)).toEqual([[0, 160], [420, 620], [830, 1230], [1470, 1760], [1980, 2400]]);
  });
});
