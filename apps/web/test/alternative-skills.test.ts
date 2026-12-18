import { expect, test } from 'vitest';
import { createRaceBatch, createRaceSkillRanking, simulate } from '@uma-race-sim/engine';
import { COURSES, DEFAULT_CONFIG, RACE_RULES, SKILLS, buildRunner, skillsForIds } from '../src/lib/sim';
import raw from '../../../data/skills.json';


const hanshin = COURSES.find(c => c.venue === '阪神' && c.distance === 1400 && c.surface === 'turf')!;
const runner = (...skillIds: string[]) => buildRunner({ ...DEFAULT_CONFIG, tactic: 'sashi', skillIds });

test('全库每条效果只归属一个选项，后续发动标记与独立技能一一对应', () => {
  const ids = SKILLS.flatMap(s => (s.alternatives ?? [s]).map(v => v.id));
  expect(ids.sort()).toEqual(raw.map(s => s.id).sort());
  for (const s of raw.filter(s => s.id.endsWith('-b2'))) {
    const base = s.id.slice(0, -3);
    const followUp = s.prereq?.requiresFirstBlock === true;
    expect(skillsForIds([s.id, base + '-b1', s.id]), base).toHaveLength(followUp ? 2 : 1);
  }
});

test('盛夏激情的两档在同一场只结算一种，非短距离回落到普通档', () => {
  const horse = runner('110531-b2', '110531-b1');
  const skill = horse.skills[0]!;
  expect(horse.skills).toHaveLength(1);
  expect(skill.name).toBe('奥义·盛夏激情！！');
  expect(skill.alternatives?.map(s => s.effects[0])).toEqual([
    { type: 'targetSpeed', value: 0.45 }, { type: 'targetSpeed', value: 0.25 },
  ]);
  const mile = COURSES.find(c => c.distance === 1600 && c.surface === 'turf')!;
  for (const [i, course] of [hanshin, mile].entries()) {
    const result = simulate(course, horse);
    expect(result.activations).toHaveLength(1);
    expect(result.finishTimeSec).toBe(simulate(course, { ...horse, skills: [skill.alternatives![i]!] }).finishTimeSec);
  }
});

test('热血进化的骑乘独立记录两段发动和收益，缺首段时第二段不触发', () => {
  const ids = ['105302111-b1', '105302111-b2'];
  const horse = runner(...ids);
  expect(horse.skills.map(s => s.id)).toEqual(ids);
  expect(simulate(hanshin, runner(ids[1]!)).activations).toHaveLength(0);
  const input = { course: hanshin, runners: [horse, runner()], trials: 4, seed: 57, rules: RACE_RULES };
  const rows = createRaceBatch(input).run(4).rows[0]!.skills;
  expect(rows.map(s => s.id)).toEqual(ids);
  expect(rows[1]!.races).toBeLessThanOrEqual(rows[0]!.races);
  expect(createRaceSkillRanking(input, 0).run(100).gains?.map(g => g.skillId)).toEqual(ids);
});
