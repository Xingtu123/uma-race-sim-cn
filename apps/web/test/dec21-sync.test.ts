import { expect, test } from 'vitest';
import { effectiveStatsOf, simulate } from '@uma-race-sim/engine';
import { buildRunner, DEFAULT_CONFIG, findCourse, MAX_SELECTED_SKILLS, SKILLS } from '../src/lib/sim';
import { compatibleSkills } from '../src/lib/characters';
import { searchRows } from '../src/lib/search';
import { npcConfig } from '../src/lib/raceNpc';
import { BATCH_TRIAL_COUNTS } from '../src/lib/savedConfig';

const course = findCourse(DEFAULT_CONFIG.courseId);

test('拼音和首字母搜索，技能上位与下位互斥', () => {
  for (const query of ['qiangxian', 'qx']) {
    expect(searchRows(['抢先'], query, name => [name])).toEqual(['抢先']);
  }
  const ids = ['弧线大师', '弯道能手○'].map(name => SKILLS.find(s => s.name === name)!.id);
  expect(compatibleSkills(ids)).toEqual([ids[0]]);
  expect(compatibleSkills([...ids].reverse())).toEqual([ids[0]]);
  expect(MAX_SELECTED_SKILLS).toBe(50);
});

test('适性 A 保持原值，S 修正比赛智力，NPC 跑法同步技能', () => {
  const runner = buildRunner(DEFAULT_CONFIG);
  expect(simulate(course, runner).finishTimeSec).toEqual(simulate(course, { ...runner, tacticAptitude: 'A' }).finishTimeSec);
  expect(effectiveStatsOf({ ...runner, tacticAptitude: 'S' }, course).wisdom).toBeCloseTo(effectiveStatsOf(runner, course).wisdom * 1.1);
  expect(npcConfig(0, course, 'reference', 'oonige').skillIds).toContain('201242');
  expect(BATCH_TRIAL_COUNTS).toContain(5000);
});
