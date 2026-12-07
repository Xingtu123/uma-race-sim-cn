import { expect, test, vi } from 'vitest';
import { freshRunner, TOKYO_TURF_2400 as course } from '@uma-race-sim/engine/test/fixtures';
import { rankSkills } from '../src/lib/skillRanking';
import { ablate } from '@uma-race-sim/analysis';
import { SKILLS } from '../src/lib/sim';
import courseData from '../../../data/courses.json';
import type { Course } from '@uma-race-sim/engine';

const { uncertainIds, fixedIds } = vi.hoisted(() => ({
  uncertainIds: ['100011', '900011', '200492', '202401'],
  fixedIds: ['100101', '900101', '100201', '900201', '100511', '900511'],
}));

vi.mock('../src/lib/sim', async importOriginal => {
  const recovery = {
    id: 'recovery',
    name: '回复',
    rarity: 'rare',
    cnReleased: true,
    precision: 'approx',
    effects: [{ type: 'heal', value: 0.3 }],
    durationSec: 4,
    condition: { kind: 'phase', phase: 1 },
    randomPosition: true,
    conditionalPosition: true,
  };
  const { SKILLS } = await importOriginal<typeof import('../src/lib/sim')>();
  return { SKILLS: [
    recovery,
    { ...recovery, id: 'mixed', effects: [...recovery.effects, { type: 'targetSpeed', value: 0.4 }] },
    ...SKILLS.filter(skill => [...uncertainIds, ...fixedIds].includes(skill.id)),
  ] };
});

test('区间和临场概率取样时，纯回复为零，混合技能仍统计速度收益', () => {
  const rows = [...rankSkills(course, freshRunner([], { stamina: 100 }), { first: 50, repeat: 0 })]
    .filter(row => row !== null && (row.id === 'recovery' || row.id === 'mixed'));
  expect(rows.map(row => row.id)).toEqual(['recovery', 'mixed']);
  expect(rows[0]).toMatchObject({
    meanSeconds: 0, meanBodies: 0, ruleBodies: 0, medianBodies: 0, minBodies: 0, maxBodies: 0,
  });
  expect(rows[1]!.meanBodies).toBeGreaterThan(0);
});

test('阪神英里赛按区间计算追赶和受阻技能，固定固有及继承版只取规则位置', () => {
  const mile = (courseData as Course[]).find(candidate => candidate.id === 'c10903')!;
  const runner = freshRunner([]);
  const rows = new Map([...rankSkills(mile, runner)].flatMap(row => row === null ? [] : [[row.id, row]]));
  for (const id of uncertainIds) {
    const row = rows.get(id)!;
    expect(row.sampleCount).toBeGreaterThanOrEqual(31);
    expect(row.minBodies).toBeLessThan(row.maxBodies);
    expect(row.meanBodies).toBeLessThan(row.ruleBodies);
    const report = ablate(mile, { ...runner, skills: [SKILLS.find(skill => skill.id === id)!] });
    expect(report.rows[0]!.expectedBody).toBeCloseTo(row.meanBodies, 8);
  }
  for (const id of fixedIds) {
    const row = rows.get(id)!;
    expect(row.sampleCount).toBe(1);
    expect(row.minBodies).toBe(row.maxBodies);
    expect(row.meanBodies).toBeCloseTo(row.ruleBodies, 10);
  }
  const skill = SKILLS.find(skill => skill.id === '202401')!;
  const manual = ablate(mile, { ...runner, skills: [skill] }, new Map([[skill.id, 1250]]));
  expect(manual.rows[0]!.expectedBody).toBeUndefined();
  expect(manual.rows[0]!.activatedAtMeter).toBeGreaterThanOrEqual(1250);
});
