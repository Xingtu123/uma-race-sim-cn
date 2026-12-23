import {
  summarizeSkillSamples, type RaceBatchPart, type RaceBatchProgress, type RaceSkillRankingProgress,
  type RaceSkillSamples,
} from '@uma-race-sim/engine';

export interface RankingPart { completed: number; samples?: RaceSkillSamples[] }

export function mergeRaces(parts: RaceBatchPart[]): RaceBatchProgress {
  const rows = structuredClone(parts[0]!.rows);
  for (const row of rows) row.finishSeconds = 0;
  for (const part of parts) {
    part.rows.forEach((source, i) => {
      const row = rows[i]!;
      // 按原场次顺序累加双精度值，避免分组求和改变末位。
      for (const time of part.finishTimes[i]!) row.finishSeconds += time;
      if (part === parts[0]) return;
      row.wins += source.wins;
      row.placeSum += source.placeSum;
      row.lateStarts += source.lateStarts;
      row.finishes += source.finishes;
      source.skills.forEach((skill, j) => {
        const target = row.skills[j]!;
        target.races += skill.races;
        target.minMeter = Math.min(target.minMeter, skill.minMeter);
        target.maxMeter = Math.max(target.maxMeter, skill.maxMeter);
        if (target.branchActivations && skill.branchActivations) {
          for (const [id, count] of Object.entries(skill.branchActivations)) {
            target.branchActivations[id] = (target.branchActivations[id] ?? 0) + count;
          }
        }
      });
    });
  }
  return { rows, completed: parts.reduce((sum, part) => sum + part.completed, 0) };
}

export function mergeRankings(parts: RankingPart[], trials: number): RaceSkillRankingProgress {
  const completed = parts.reduce((sum, part) => sum + part.completed, 0);
  if (completed < trials) return { completed };
  // 必须用全部有效样本算中位数和均值，不能平均各分片的统计量。
  const gains = parts[0]!.samples!.map(({ skillId, activationCounts }, index) => {
    const counts: number[] | null = activationCounts === null ? null : [];
    const samples: number[] = [];
    for (const part of parts) {
      const source = part.samples![index]!;
      samples.push(...source.samples);
      if (counts) source.activationCounts?.forEach((count, i) => {
        counts[i] = (counts[i] ?? 0) + count;
      });
    }
    return summarizeSkillSamples({ skillId, samples, activationCounts: counts });
  });
  return { completed, gains };
}
