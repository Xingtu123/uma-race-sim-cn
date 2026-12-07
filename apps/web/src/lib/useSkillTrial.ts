import { useCallback, useMemo } from 'react';
import { ablate, type ConditionalRates } from '@uma-race-sim/analysis';
import { simulate, skillApplicable, type Course, type RunnerConfig } from '@uma-race-sim/engine';
import { skillsForIds } from './sim';

export function useSkillTrial(
  course: Course,
  baseRunner: RunnerConfig,
  skillIds: readonly string[],
  chosenPositions: ReadonlyMap<string, number>,
  conditionalRates?: ConditionalRates,
) {
  const runner = useMemo(() => ({ ...baseRunner, skills: [...skillsForIds(skillIds), ...baseRunner.skills] }),
    [baseRunner, skillIds]);
  const skillOrder = useMemo(() => runner.skills.map(skill => skill.id), [runner]);
  const manualPositions = useMemo(() => {
    const active = new Map<string, number>();
    for (const skill of runner.skills) {
      const meter = chosenPositions.get(skill.id);
      if (meter !== undefined && skillApplicable(skill, course, runner)) active.set(skill.id, meter);
    }
    return active;
  }, [chosenPositions, course, runner]);
  const result = useMemo(() => simulate(course, runner, { manualPositions }), [course, runner, manualPositions]);
  const report = useMemo(() => skillIds.length > 0 ? ablate(course, runner, manualPositions, conditionalRates) : null,
    [course, runner, skillIds.length, manualPositions, conditionalRates]);

  const describePoint = useCallback((meter: number): string => {
    let lo = 0;
    let hi = result.x.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (result.x[mid]! < meter) lo = mid + 1;
      else hi = mid;
    }
    const speed = result.v[lo] ?? 0;
    const hp = result.hp[lo] ?? 0;
    return `速度 ${speed.toFixed(2)} m/s · 体力 ${(hp / result.maxHp * 100).toFixed(1)}%`;
  }, [result]);

  return { runner, skillOrder, manualPositions, result, report, describePoint };
}
