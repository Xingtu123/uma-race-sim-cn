import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { gutsDrainModifier, maxHpOf, staminaDrainPerSecond } from '../src/stamina';
import { makeRunner, TOKYO_TURF_2400 as C } from './fixtures';
import { simulate } from '../src/simulate';
import { clauseSatisfied } from '../src/restriction';
import { baseAccelOf, phaseTargetSpeed } from '../src/speed';
import type { Course, SkillConfig } from '../src/types';

const OPTS = { statusCoef: 1, ground: 0 as const, gutsModifier: 1, phase: 0 as const };

describe('体力模型(解包公式,有效属性口径)', () => {
  test('秒耗:20 × (v − 基准 + 12)² / 144(良/草地/序盘/无状态)', () => {
    expect(staminaDrainPerSecond(19.6, 19.6, C, OPTS)).toBeCloseTo(20, 5);
    expect(staminaDrainPerSecond(25.6, 19.6, C, OPTS)).toBeCloseTo(45, 5);
    expect(staminaDrainPerSecond(17.6, 19.6, C, OPTS)).toBeCloseTo((20 * 100) / 144, 5);
  });

  test('终盘起应用根性消耗系数(有效根性 = 软上限×干劲)', () => {
    const gut = gutsDrainModifier(makeRunner()); // 根性 1200 ×绝好调1.04 = 1248
    expect(gut).toBeCloseTo(1 + 200 / Math.sqrt(600 * 1248), 6);
    const late = { ...OPTS, phase: 2 as const, gutsModifier: gut };
    expect(staminaDrainPerSecond(19.6, 19.6, C, late)).toBeCloseTo(20 * gut, 4);
  });

  test('体力上限 = 0.8 × 跑法系数 × 有效耐力(软上限+干劲) + 距离', () => {
    // 先行(0.89)、耐力 1600 → 软上限 1400 ×绝好调1.04 = 1456 → 0.8×0.89×1456+2400
    const r = makeRunner({ stats: { speed: 2200, stamina: 1600, power: 1700, guts: 1200, wisdom: 1800 } });
    expect(maxHpOf(C, r)).toBeCloseTo(0.8 * 0.89 * 1456 + 2400, 6);
    // 耐力 1000(不触发软上限)×1.04 = 1040
    const r2 = makeRunner({ stats: { speed: 2200, stamina: 1000, power: 1700, guts: 1200, wisdom: 1800 } });
    expect(maxHpOf(C, r2)).toBeCloseTo(0.8 * 0.89 * 1040 + 2400, 6);
  });
});

describe('大逃与争位的体力消耗', () => {
  test('中山草 2500 米双大逃在耐力不足时执行预算选出的较低末脚速度', () => {
    const courses = JSON.parse(readFileSync(new URL('../../../data/courses.json', import.meta.url), 'utf8')) as Course[];
    const course = courses.find(entry => entry.id === 'c10506')!;
    const recovery: SkillConfig = {
      id: 'recovery', name: '回体', rarity: 'normal', precision: 'precise',
      condition: { kind: 'phase', phase: 1 }, durationSec: null, wisdomScaled: false,
      effects: [{ type: 'heal', value: 0.055 }],
    };
    const runner = makeRunner({
      stats: { speed: 1600, stamina: 1250, power: 1300, guts: 1000, wisdom: 1200 },
      tactic: 'oonige', runawayCompetition: 'normal', distanceAptitude: 'S', surfaceAptitude: 'S', skills: [recovery],
    });
    const result = simulate(course, runner, {
      manualPositions: new Map([[recovery.id, 800]]), ignoreExhaustion: true,
    });
    expect(result.spurtStartMeter).toBeGreaterThan(course.phaseBounds.lateStart);
    const at2300 = result.x.findIndex(meter => meter >= 2300);
    expect(result.v[at2300]).toBeGreaterThan(phaseTargetSpeed(course, runner, 2));
    expect(result.v[at2300]).toBeLessThan(result.spurtTargetSpeed - 0.5);
  });

  test('大逃沿用逃马技能限制，使用自己的序盘速度、加速度与体力上限', () => {
    const nige = makeRunner({ tactic: 'nige' });
    const runaway = { ...nige, tactic: 'oonige' as const };
    expect(clauseSatisfied({ tactics: ['nige'] }, runaway, C)).toBe(true);
    expect(clauseSatisfied({ tactics: ['senko'] }, runaway, C)).toBe(false);
    expect(phaseTargetSpeed(C, runaway, 0)).toBeCloseTo(phaseTargetSpeed(C, nige, 0) * 1.063, 8);
    expect(baseAccelOf(C, runaway, 0, false)).toBeCloseTo(baseAccelOf(C, nige, 0, false) * 1.17, 8);
    expect(maxHpOf(C, runaway) - C.distance).toBeCloseTo((maxHpOf(C, nige) - C.distance) * 0.86 / 0.95, 8);
  });

  test('争位从约 150 米开始，消耗倍率只在争位期间生效', () => {
    const runner = makeRunner({ tactic: 'oonige' });
    const probe = { ignoreExhaustion: true };
    const solo = simulate(C, runner, probe);
    const duel = simulate(C, { ...runner, runawayCompetition: 'normal' }, probe);
    const rushed = simulate(C, { ...runner, runawayCompetition: 'rushed' }, probe);
    expect(solo.runawayCompetition).toBeUndefined();
    const normalStats = duel.runawayCompetition!;
    const rushedStats = rushed.runawayCompetition!;
    expect(normalStats.startMeter).toBeGreaterThanOrEqual(150);
    expect(normalStats.startMeter).toBeLessThan(151);
    expect(normalStats.durationSec).toBeCloseTo(Math.sqrt(700 * 1248) * 0.012, 1);
    expect(normalStats.hpSpent / (normalStats.hpSpent - normalStats.extraHp)).toBeCloseTo(3.5, 8);
    expect(rushedStats.hpSpent / (rushedStats.hpSpent - rushedStats.extraHp)).toBeCloseTo(7.7, 8);
    expect(rushed.hp[rushed.hp.length - 1]).toBeLessThan(duel.hp[duel.hp.length - 1]!);
    expect(duel.hp[duel.hp.length - 1]).toBeLessThan(solo.hp[solo.hp.length - 1]!);
    expect(simulate(C, { ...runner, tactic: 'nige', runawayCompetition: 'normal' }).runawayCompetition).toBeUndefined();
  });

  test('短赛在第 9 区段边界结束争位，低跑法适性会更早结束', () => {
    const course = { ...C, distance: 1000, phaseBounds: { midStart: 167, lateStart: 667, finalStart: 833 } };
    const runner = makeRunner({ tactic: 'oonige', runawayCompetition: 'normal', runawayAptitude: 'S' });
    const normal = simulate(course, runner).runawayCompetition!;
    const low = simulate(course, { ...runner, runawayAptitude: 'G' }).runawayCompetition!;
    expect(normal.endMeter).toBeGreaterThanOrEqual(375);
    expect(normal.endMeter).toBeLessThan(376);
    expect(low.endMeter).toBeLessThan(normal.endMeter);
  });
});
