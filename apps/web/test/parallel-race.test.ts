import { expect, test } from 'vitest';
import { createRaceBatch, createRaceSkillRanking, splitRaceBatch } from '@uma-race-sim/engine';
import { mergeRaces, mergeRankings } from '../src/lib/raceParallel';
import { buildRunner, COURSES, DEFAULT_CONFIG, RACE_RULES } from '../src/lib/sim';

test('不均匀分片和乱序完成仍与串行比赛、分支触发和技能排行逐字段完全相同', () => {
  const input = {
    course: COURSES.find(c => c.venue === '阪神' && c.distance === 1400 && c.surface === 'turf')!,
    seed: 0xffffffff, trials: 13, rules: RACE_RULES,
    runners: [
      buildRunner({ ...DEFAULT_CONFIG, tactic: 'sashi', skillIds: ['110531-b1', '105302111-b1', '105302111-b2', '200331'] }),
      buildRunner({ ...DEFAULT_CONFIG, tactic: 'nige', skillIds: ['200011'] }),
      buildRunner({ ...DEFAULT_CONFIG, tactic: 'senko', skillIds: ['200532'] }),
    ],
  };
  const serial = createRaceBatch(input).run(input.trials);
  const ranking = createRaceSkillRanking(input, 0).run(10000);
  expect(ranking.completed).toBe(input.trials);
  for (const count of [2, 6]) {
    const parts = splitRaceBatch(input, count);
    const jobs = parts.map(part => {
      const race = createRaceBatch(part, true);
      const rank = createRaceSkillRanking(part, 0);
      return { races: { ...race.run(part.trials), finishTimes: race.finishTimes },
        ranking: { completed: rank.advance(10000), samples: rank.samples() } };
    });
    const received: typeof jobs = [];
    for (let i = jobs.length - 1; i >= 0; i--) {
      received[i] = jobs[i]!;
      const current = received.filter(Boolean);
      const progress = mergeRankings(current.map(job => job.ranking), input.trials);
      if (i > 0) expect(progress.gains).toBeUndefined();
      else expect(progress).toStrictEqual(ranking);
    }
    expect(mergeRaces(received.map(job => job.races))).toStrictEqual(serial);
  }
});
