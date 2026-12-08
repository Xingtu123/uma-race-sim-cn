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
  const electric = SKILLS.find(skill => skill.id === '202401')!;
  return { SKILLS: [
    recovery,
    { ...recovery, id: 'mixed', effects: [...recovery.effects, { type: 'targetSpeed', value: 0.4 }] },
    ...SKILLS.filter(skill => [...uncertainIds, ...fixedIds].includes(skill.id)),
    { ...electric, id: 'short-window', condition: { kind: 'distanceRate', fromPct: 66.6875, toPct: 80 } },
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

test('整体排行对追赶和受阻用最速收益，终盘情景不会因延长窗口而稀释', () => {
  const mile = (courseData as Course[]).find(candidate => candidate.id === 'c10903')!;
  const runner = freshRunner([]);
  const rows = new Map([...rankSkills(mile, runner)].flatMap(row => row === null ? [] : [[row.id, row]]));
  for (const id of uncertainIds) {
    const row = rows.get(id)!;
    expect(row.fastestReference).toBe(true);
    expect(row.sampleCount).toBe(1);
    expect(row.meanBodies).toBeCloseTo(row.ruleBodies, 10);
  }
  for (const id of fixedIds) {
    const row = rows.get(id)!;
    expect(row.sampleCount).toBe(1);
    expect(row.fastestReference).toBeFalsy();
    expect(row.minBodies).toBe(row.maxBodies);
    expect(row.meanBodies).toBeCloseTo(row.ruleBodies, 10);
  }
  const endgame = new Map([...rankSkills(mile, runner, undefined, 'endgame')].flatMap(row => row === null ? [] : [[row.id, row]]));
  const full = endgame.get('202401')!.endgame!;
  const short = endgame.get('short-window')!.endgame!;
  expect(full.bodies[1]).toBeGreaterThan(0);
  expect(full.bodies).toEqual(short.bodies);
  expect(full.effective.length).toBeGreaterThan(0);
  const skill = SKILLS.find(skill => skill.id === '202401')!;
  const manual = ablate(mile, { ...runner, skills: [skill] }, new Map([[skill.id, 1250]]));
  expect(manual.rows[0]!.expectedBody).toBeUndefined();
  expect(manual.rows[0]!.activatedAtMeter).toBeGreaterThanOrEqual(1250);
});
