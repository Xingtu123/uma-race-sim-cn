import { expect, test } from 'vitest';
import { createRaceBatch, simulate, skillApplicable } from '@uma-race-sim/engine';
import { buildRunner, COURSES, DEFAULT_CONFIG, findCourse, RACE_RULES } from '../src/lib/sim';

const course = findCourse(DEFAULT_CONFIG.courseId);
const runner = (...skillIds: string[]) => buildRunner({ ...DEFAULT_CONFIG, skillIds });

test('青竹、强击、采珠及其继承固有只取一档，反序选择也优先强化档', () => {
  const hanshin = COURSES.find(c => c.venue === '阪神' && c.distance === 1400 && c.surface === 'turf')!;
  for (const id of ['110531', '910531', '100911', '900911', '100421', '900421']) {
    const high = id + '-b1', low = id + '-b2';
    const horse = runner(low, high);
    const full = simulate(hanshin, horse);
    expect(full.activations.map(a => a.skillId)).toEqual([high]);
    expect(full.finishTimeSec).toBe(simulate(hanshin, runner(high)).finishTimeSec);
    for (const enhanced of [true, false]) {
      const rules = { [high]: { when: enhanced ? 'order>=1' : 'order>9' }, [low]: { when: 'order>=1' } };
      const row = createRaceBatch({ course: hanshin, rules, runners: [horse, runner()], trials: 12, seed: 77 })
        .run(12).rows[0]!;
      expect(row.skills).toHaveLength(1);
      const tally = row.skills[0]!;
      expect(tally.races).toBeGreaterThan(0);
      expect(tally.branchActivations).toEqual({ [high]: enhanced ? tally.races : 0, [low]: enhanced ? 0 : tally.races });
    }
  }
});

test('铃鹿固有第二段仍可在第一段之后发动', () => {
  const ids = ['100021-b1', '100021-b2'];
  expect(simulate(course, { ...runner(...ids), tactic: 'oonige' }).activations.map(a => a.skillId)).toEqual(ids);
});

test('阵容绿技能按实际同跑法和同技能人数判定，单马不偷加属性', () => {
  const self = runner('200271', '200281', '201641', '201631');
  expect(simulate(course, self).finishTimeSec).toBe(simulate(course, runner()).finishTimeSec);
  const counts = (same: boolean) => {
    const other = same ? self : { ...runner(), tactic: 'sashi' as const };
    const row = createRaceBatch({ course, rules: RACE_RULES, seed: 42, trials: 1,
      runners: [self, other, other, other, other] }).run(1).rows[0]!;
    return row.skills.filter(s => s.races).map(s => s.id).sort();
  };
  expect(counts(false)).toEqual(['200271', '201641']);
  expect(counts(true)).toEqual(['200281', '201631']);
});

test('长距离低体力技能等待体力消耗，短距离禁用', () => {
  const long = COURSES.find(c => c.distance >= 3000)!;
  for (const id of ['200761', '200762']) {
    const horse = runner(id);
    expect(simulate(long, horse).activations[0]?.atMeter).toBeGreaterThan(long.distance / 2);
    expect(simulate(COURSES.find(c => c.distance === 1200)!, horse).activations).toHaveLength(0);
  }
});

test('直线赛道技能排除带弯道的赛场', () => {
  const horse = runner('202991');
  expect(skillApplicable(horse.skills[0]!, course, horse)).toBe(false);
  expect(skillApplicable(horse.skills[0]!, { ...course, corners: [] }, horse)).toBe(true);
});

test('同场第四化朗按600至800米判定，未满足强化前提只发动普通分支', () => {
  const horse = runner('101201-b1', '101201-b2');
  const result = createRaceBatch({ course, rules: RACE_RULES, seed: 73, trials: 3,
    runners: [horse, horse] }).run(3);
  const rows = result.rows.flatMap(row => row.skills);
  expect(rows).toHaveLength(2);
  for (const row of rows) expect(row.branchActivations).toEqual({ '101201-b1': 0, '101201-b2': row.races });
  const active = rows.filter(s => s.races);
  expect(active.length).toBeGreaterThan(0);
  for (const s of active) {
    expect(s.minMeter).toBeGreaterThanOrEqual(600);
    expect(s.maxMeter).toBeLessThan(800);
  }
});

test('幸运7只在七枠参与抽选，同一场最多一人发动', () => {
  const horse = runner('201562');
  const result = createRaceBatch({ course: COURSES.find(c => c.distance === 1200)!, rules: RACE_RULES,
    seed: 42, trials: 20, runners: Array(8).fill(horse) }).run(20);
  const total = result.rows.reduce((sum, row) => sum + row.skills[0]!.races, 0);
  expect(total).toBeGreaterThan(0);
  expect(total).toBeLessThan(20);
});
