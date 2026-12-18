import { createRaceBatch, createRaceSkillRanking, type RaceBatchRequest } from '@uma-race-sim/engine';

export type RaceWorkerRequest = RaceBatchRequest & { readonly skillRankingRunner?: number };

self.addEventListener('message', (event: MessageEvent<RaceWorkerRequest>) => {
  const { skillRankingRunner, trials } = event.data;
  const batch = skillRankingRunner === undefined
    ? createRaceBatch(event.data)
    : createRaceSkillRanking(event.data, skillRankingRunner);
  let completed = 0;
  while (completed < trials) {
    const until = performance.now() + 140;
    let progress = batch.run(1);
    while (progress.completed < trials && performance.now() < until) progress = batch.run(1);
    completed = progress.completed;
    self.postMessage(progress);
  }
});
