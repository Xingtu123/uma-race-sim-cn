import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ConditionalRates } from '@uma-race-sim/analysis';
import { selectAlternative, simulate, skillApplicable, type Course, type RunnerConfig } from '@uma-race-sim/engine';
import { skillsForIds } from './sim';
import { analyzeSkillTrial, type SkillTrialAnalysis, type SkillTrialAnalysisInput } from './skillTrialAnalysis';
import SkillTrialWorker from './skillTrial.worker?worker&inline';

export function useSkillTrial(
  course: Course,
  baseRunner: RunnerConfig,
  skillIds: readonly string[],
  chosenPositions: ReadonlyMap<string, number>,
  disabledSkillIds: readonly string[],
  conditionalRates?: ConditionalRates,
) {
  const selectedSkills = useMemo(() => skillsForIds(skillIds).map(s => selectAlternative(s, course, baseRunner)), [skillIds, course, baseRunner]);
  const enabledSkills = useMemo(() => selectedSkills.filter(skill => !disabledSkillIds.includes(skill.id)),
    [selectedSkills, disabledSkillIds]);
  const runner = useMemo(() => ({
    ...baseRunner, skills: [...enabledSkills, ...baseRunner.skills],
  }), [baseRunner, enabledSkills]);
  const skillOrder = useMemo(() => [...selectedSkills, ...baseRunner.skills].map(skill => skill.id), [selectedSkills, baseRunner]);
  const manualPositions = useMemo(() => {
    const active = new Map<string, number>();
    for (const skill of runner.skills) {
      const meter = chosenPositions.get(skill.id);
      if (meter !== undefined && skillApplicable(skill, course, runner)) active.set(skill.id, meter);
    }
    return active;
  }, [chosenPositions, course, runner]);
  const result = useMemo(() => simulate(course, runner, { manualPositions }), [course, runner, manualPositions]);
  const input = useMemo<SkillTrialAnalysisInput | null>(() => skillIds.length === 0 ? null : ({
    course, baseRunner, enabledSkills, manualPositions, result, conditionalRates,
  }), [course, baseRunner, enabledSkills, manualPositions, result, conditionalRates, skillIds.length]);
  const [completed, setCompleted] = useState<{ input: SkillTrialAnalysisInput; output: SkillTrialAnalysis }>();
  const serverAnalysis = useMemo(() => typeof window === 'undefined' && input !== null ? analyzeSkillTrial(input) : undefined, [input]);
  useEffect(() => {
    if (input === null) return;
    let worker: Worker | undefined;
    const finish = (output: SkillTrialAnalysis): void => {
      worker?.terminate();
      setCompleted({ input, output });
    };
    const timer = window.setTimeout(() => {
      try {
        worker = new SkillTrialWorker();
        worker.onmessage = (event: MessageEvent<SkillTrialAnalysis>) => finish(event.data);
        worker.onerror = event => {
          event.preventDefault();
          finish(analyzeSkillTrial(input));
        };
        worker.postMessage(input);
      } catch {
        finish(analyzeSkillTrial(input));
      }
    }, 120);
    return () => {
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [input]);

  const calculating = input !== null && serverAnalysis === undefined && completed?.input !== input;
  const analysis = input === null ? undefined : serverAnalysis ?? completed?.output;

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

  return {
    runner, skillOrder, manualPositions, result, calculating, describePoint,
    report: analysis?.report ?? null, soloRows: analysis?.soloRows ?? new Map(), groupSteps: analysis?.groupSteps ?? new Map(),
  };
}
