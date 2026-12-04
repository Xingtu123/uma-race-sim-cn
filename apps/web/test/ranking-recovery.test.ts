import { expect, test, vi } from 'vitest';
import { freshRunner, TOKYO_TURF_2400 as course } from '@uma-race-sim/engine/test/fixtures';
import { rankSkills } from '../src/lib/skillRanking';

vi.mock('../src/lib/sim', () => {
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
  return { SKILLS: [
    recovery,
    { ...recovery, id: 'mixed', effects: [...recovery.effects, { type: 'targetSpeed', value: 0.4 }] },
  ] };
});

test('区间和临场概率取样时，纯回复为零，混合技能仍统计速度收益', () => {
  const rows = [...rankSkills(course, freshRunner([], { stamina: 100 }), { first: 50, repeat: 0 })]
    .filter(row => row !== null);
  expect(rows.map(row => row.id)).toEqual(['recovery', 'mixed']);
  expect(rows[0]).toMatchObject({
    meanSeconds: 0, meanBodies: 0, ruleBodies: 0, medianBodies: 0, minBodies: 0, maxBodies: 0,
  });
  expect(rows[1]!.meanBodies).toBeGreaterThan(0);
});
