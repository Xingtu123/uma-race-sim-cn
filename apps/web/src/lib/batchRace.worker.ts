import { createRaceBatch, createRaceSkillRanking, type RaceBatchRequest } from '@uma-race-sim/engine';

export type RaceWorkerRequest = RaceBatchRequest & { readonly skillRankingRunner?: number };

self.addEventListener('message', (event: MessageEvent<RaceWorkerRequest>) => {
  const { skillRankingRunner, trials } = event.data;
  if (skillRankingRunner !== undefined) {
    const ranking = createRaceSkillRanking(event.data, skillRankingRunner);
    let completed = 0;
    while (completed < trials) {
      const until = performance.now() + 140;
      do { completed = ranking.advance(1); } while (completed < trials && performance.now() < until);
      self.postMessage({ completed, samples: completed === trials ? ranking.samples() : undefined });
    }
    return;
  }
  const batch = createRaceBatch(event.data, true);
  let progress = batch.run(0);
  while (progress.completed < trials) {
    const until = performance.now() + 140;
    do { progress = batch.run(1); } while (progress.completed < trials && performance.now() < until);
    self.postMessage({ ...progress, finishTimes: batch.finishTimes });
  }
});
