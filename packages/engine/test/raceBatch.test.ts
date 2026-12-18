import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BODY_LENGTH_METERS } from '../src/constants';
import { createRaceBatch, createRaceSkillRanking, skillActivationChance, type RaceBatchRequest } from '../src/raceBatch';
import { lastSpurtSpeedOf } from '../src/speed';
import { simulate } from '../src/simulate';
import type { Course, SkillConfig } from '../src/types';
import { freshRunner, speedSkill } from './fixtures';

const course: Course = {
  id: 'c10901', name: '短距离测试', venue: '阪神', surface: 'turf', distanceType: 'short', distance: 1000,
  corners: [{ n: 1, start: 280, end: 480 }, { n: 2, start: 570, end: 720 }], slopes: [],
  phaseBounds: { midStart: 1000 / 6, lateStart: 2000 / 3, finalStart: 2500 / 3 },
};

test('同一随机种子按整批或逐场计算，胜率和每个技能的发动米数一致', () => {
  const corner = speedSkill('corner', 0.35, 2.4, {
    condition: { kind: 'cornerFastest' }, randomPosition: true, rarity: 'unique1',
  });
  const normal = speedSkill('lot', 0.15, 2, { condition: { kind: 'phase', phase: 1 }, rarity: 'uniqueHeir' });
  const input = {
    course, rules: {}, trials: 30, seed: 2026,
    runners: [freshRunner([corner, normal], { wisdom: 1 }, { motivation: 'normal' }), freshRunner()],
  };
  expect(skillActivationChance(input.runners[0]!)).toBe(0.2);
  const all = createRaceBatch(input).run(30);
  const split = createRaceBatch(input);
  expect(split.run(7).completed).toBe(7);
  expect(split.run(30)).toEqual(all);
  expect(all.rows.reduce((sum, runner) => sum + runner.wins, 0)).toBe(30);
  const [cornerResult, normalResult] = all.rows[0]!.skills;
  expect(cornerResult).toMatchObject({ races: 30 });
  expect(cornerResult!.minMeter).toBeGreaterThanOrEqual(280);
  expect(cornerResult!.minMeter).toBeLessThan(480);
  expect(cornerResult!.maxMeter).toBeGreaterThan(570);
  expect(cornerResult!.maxMeter).toBeLessThanOrEqual(720.9);
  expect(normalResult!.races).toBeGreaterThan(0);
  expect(normalResult!.races).toBeLessThan(20);
});

test('同场名次决定技能能否发动，未覆盖的临场条件不会被当作成立', () => {
  const skill = (id: string) => speedSkill(id, 0.2, 3, { rarity: 'unique1', condition: { kind: 'positionPct', pct: 92 } });
  const rules = {
    first: { when: 'order==1&distance_rate<=92.1' },
    second: { when: 'order==2&distance_rate<=92.1' },
    unknown: { when: 'random_lot==50' },
  };
  const runners = [
    freshRunner([], { speed: 1900, power: 1800 }, { tactic: 'nige' }),
    freshRunner([skill('first'), skill('second'), skill('unknown')], { speed: 900, power: 100, stamina: 1 }, { tactic: 'oikomi' }),
  ];
  const { rows } = createRaceBatch({ course, runners, rules, seed: 86, trials: 16 }).run(16);
  expect(rows[1]!.skills.map(skill => skill.races)).toEqual([0, 16, 0]);
  expect(rows[1]!.limitedSkills).toContain('unknown');
});

test('出闸延迟从起跑影响完赛，出闸技能倍率可消除基础出迟', () => {
  const gate = speedSkill('gate', 0, 1, { rarity: 'unique1', precision: 'unsupported',
    effects: [], condition: { kind: 'raceStart' } });
  const input = { course, seed: 199, trials: 24, rules: { gate: { gate: 0.4 } },
    runners: [freshRunner([gate]), freshRunner([], {}, { tactic: 'oikomi' })] };
  const boosted = createRaceBatch(input).run(24).rows[0]!;
  const regular = createRaceBatch({ ...input, runners: [freshRunner(), input.runners[1]!] }).run(24).rows[0]!;
  expect(regular.lateStarts).toBeGreaterThan(0);
  expect(boosted.lateStarts).toBe(0);
  expect(boosted.finishSeconds).toBeLessThan(regular.finishSeconds);
  expect(boosted.skills[0]).toMatchObject({ races: 24, minMeter: 0, maxMeter: 0 });
  expect(createRaceSkillRanking(input, 0).run(100).gains?.[0]?.activationCounts).toEqual([0, 24]);
});

test('技能排行用同一批比赛逐场配对，未发动按零计入统计', () => {
  // 使用出弯后的随机速度技与已拉开距离的对手，避免完整重跑与冻结马群回放产生不同走位。
  const skill = speedSkill('lot', 0.35, 2.4, {
    condition: { kind: 'phase', phase: 3 }, randomPosition: true, rarity: 'normal',
  });
  const runner = freshRunner([skill], { wisdom: 1 }, { motivation: 'normal', tactic: 'nige' });
  const rival = freshRunner([], { power: 100, speed: 100 }, { tactic: 'oikomi' });
  const input = { course, seed: 2026, trials: 24, rules: {}, runners: [runner, rival] };
  const full = createRaceBatch(input);
  const control = createRaceBatch({ ...input, runners: [{ ...runner, skills: [] }, input.runners[1]!] });
  const scale = lastSpurtSpeedOf(course, runner) / BODY_LENGTH_METERS;
  let previous = 0;
  const values = Array.from({ length: input.trials }, () => {
    const total = control.run(1).rows[0]!.finishSeconds - full.run(1).rows[0]!.finishSeconds;
    const gain = (total - previous) * scale;
    previous = total;
    return gain;
  }).sort((a, b) => a - b);
  expect(values.some(value => Math.abs(value) < 1e-9)).toBe(true);
  expect(values.at(-1)).toBeGreaterThan(0.1);
  const ranking = createRaceSkillRanking(input, 0);
  expect(ranking.run(1)).toEqual({ completed: 0 });
  const { completed, gains } = ranking.run(200);
  expect(completed).toBe(input.trials);
  const result = gains![0]!;
  expect(result).toMatchObject({ skillId: 'lot', samples: 24 });
  expect(result.max).toBeCloseTo(values.at(-1)!, 9);
  expect(result.mean).toBeCloseTo(values.reduce((sum, value) => sum + value, 0) / values.length, 9);
  expect(result.median).toBeCloseTo((values[11]! + values[12]!) / 2, 9);
});

test('同一技能的分支合并计算，保留正向回复，未建模的技能不记零样本', () => {
  const first = speedSkill('100681-b1', 0.3, 3, { rarity: 'unique1' });
  const second = speedSkill('100681-b2', 0.5, 3, { rarity: 'unique1' });
  const heal = speedSkill('heal', 0, 0, { effects: [{ type: 'heal', value: 0.1 }] });
  const unsupported = speedSkill('unsupported', 1, 2, { precision: 'unsupported' });
  const input = { course, seed: 91, trials: 7, rules: {}, runners: [
    freshRunner([first, second, heal, unsupported]), freshRunner(),
  ] };
  const { gains } = createRaceSkillRanking(input, 0).run(100);
  expect(gains?.map(row => row.skillId)).toEqual([first.id, heal.id, unsupported.id]);
  expect(gains![0]!.mean).toBeGreaterThan(0);
  expect(gains![0]!.activationCounts).toEqual([0, 7]);
  expect(gains![1]).toMatchObject({ skillId: heal.id, samples: 7, max: 0, mean: 0, median: 0 });
  expect(gains![2]).toEqual({ skillId: unsupported.id, samples: 0, max: null, mean: null, median: null, activationCounts: null });
});

test('技能排行统计整批比赛中恰好发动零次、一次、两次的场数', () => {
  const repeat = speedSkill('repeat', 0.2, 2, { cooldownSec: 17,
    condition: { kind: 'cornerFastest' }, randomPosition: true });
  const green = speedSkill('green', 0, 0, { condition: { kind: 'raceStart' },
    effects: [{ type: 'passive', stat: 'stamina', value: 40 }] });
  const first = speedSkill('multi-b1', 0.05, 1, { rarity: 'unique1' });
  const second = speedSkill('multi-b2', 0.05, 1, { rarity: 'unique1' });
  const input = { course, seed: 2026, trials: 100, rules: {},
    runners: [freshRunner([repeat, green, first, second], { wisdom: 180 }, { motivation: 'normal' }), freshRunner()] };
  const batch = createRaceBatch(input).run(input.trials);
  const ranking = createRaceSkillRanking(input, 0).run(1000);
  const [counts, greenCounts, branchCounts] = ranking.gains!.map(row => row.activationCounts!);
  expect(counts).toHaveLength(3);
  expect(counts!.every(count => count > 0)).toBe(true);
  expect(counts!.reduce((sum, count) => sum + count, 0)).toBe(input.trials);
  expect(counts![1]! + counts![2]!).toBe(batch.rows[0]!.skills[0]!.races);
  expect(greenCounts).toEqual([0, 100]);
  expect(branchCounts).toEqual([0, 100]);
});

test('京都双逃的技能排行固定争位和其他发动，避免整场变化放大单个技能最大值', () => {
  const courses = JSON.parse(readFileSync(new URL('../../../data/courses.json', import.meta.url), 'utf8')) as Course[];
  const skills = JSON.parse(readFileSync(new URL('../../../data/skills.json', import.meta.url), 'utf8')) as SkillConfig[];
  const rules = JSON.parse(readFileSync(new URL('../../../data/race-skill-rules.json', import.meta.url), 'utf8')) as RaceBatchRequest['rules'];
  const select = (ids: string[]) => ids.map(id => skills.find(skill => skill.id === id)!);
  const native = select(['200741', '200381', '200361', '900681-b1', '900681-b2', '200532',
    '201601', '200011', '200061', '200141', '200331']);
  const escaping = freshRunner(native, { speed: 1700, stamina: 1250, power: 1350, guts: 1100, wisdom: 1200 },
    { tactic: 'nige', distanceAptitude: 'S', groundCondition: 0, weather: 1, season: 1, courseFix: 'auto' });
  const npcs = ([['senko', '201312', 0], ['nige', '201242', -35], ['sashi', '201382', 25],
    ['senko', '201312', -15], ['oikomi', '201452', 45], ['senko', '201312', -25], ['senko', '201312', 0]] as const)
    .map(([tactic, styleSkill, delta]) => ({
      ...escaping, tactic, skills: select(['200332', styleSkill, '201172', '200382']),
      stats: { speed: 970 + delta, stamina: 1146 + delta, power: 930 - delta, guts: 800 + 2 * delta, wisdom: 950 - delta },
    }));
  const { gains } = createRaceSkillRanking({
    course: courses.find(item => item.id === 'c10810')!, rules, trials: 100, seed: 2026, runners: [escaping, escaping, ...npcs],
  }, 0).run(4000);
  expect.soft(gains?.find(skill => skill.skillId === '201601')?.max).toBeCloseTo(1.65, 2);
  expect.soft(gains?.find(skill => skill.skillId === '200532')?.max).toBeCloseTo(1.64, 2);
  expect.soft(gains?.find(skill => skill.skillId === '200361')?.max).toBeCloseTo(2.72, 2);
});

test('单马出闸效果按平均延迟计算，并可在保留发动时移除倍率', () => {
  const skill = (id: string, value: number) => speedSkill(id, 0, 0, {
    condition: { kind: 'raceStart' }, effects: [{ type: 'gateDelayMultiplier', value }],
  });
  const base = simulate(course, freshRunner());
  for (const [id, multiplier, seconds] of [['focus', 0.9, 0.005], ['concentration', 0.4, 0.03]] as const) {
    const runner = freshRunner([skill(id, multiplier)]);
    const full = simulate(course, runner);
    const inert = simulate(course, runner, { inertSkills: new Set([id]) });
    expect(inert.finishTimeSec).toBe(base.finishTimeSec);
    expect(inert.finishTimeSec - full.finishTimeSec).toBeCloseTo(seconds, 10);
    expect(full.activations.map(item => item.skillId)).toEqual([id]);
    expect(inert.activations).toEqual(full.activations);
  }
});

test('只有马群模拟计算变道，固定车道目标改变收益而普通横移技不强制变道', () => {
  const navigation = speedSkill('navigate', 0, 4, {
    condition: { kind: 'phase', phase: 1 }, rarity: 'unique1',
    effects: [{ type: 'laneSpeed', value: 0.025 }, { type: 'laneTarget', value: 0.5 }],
  });
  const normal = { ...navigation, effects: navigation.effects.filter(effect => effect.type === 'laneSpeed') };
  const runner = freshRunner([navigation], { speed: 1600, power: 1500 }, { tactic: 'nige' });
  const baseline = freshRunner([], { speed: 900, power: 700 }, { tactic: 'oikomi' });
  const solo = simulate(course, runner);
  expect(solo.finishTimeSec).toBe(simulate(course, { ...runner, skills: [] }).finishTimeSec);
  expect(solo.activations).toHaveLength(0);
  const input = { course, seed: 2026, trials: 12, rules: {}, runners: [runner, baseline] };
  const view = createRaceSkillRanking(input, 0).run(100).gains![0]!;
  const existingLane = createRaceSkillRanking({ ...input, runners: [{ ...runner, skills: [normal] }, baseline] }, 0)
    .run(100).gains![0]!;
  expect(view.activationCounts).toEqual([0, 12]);
  expect(view.max).toBeGreaterThan(0);
  expect(view.mean).not.toBeCloseTo(existingLane.mean!, 3);
});
