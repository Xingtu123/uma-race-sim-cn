import { ablate, type AblationRow, type ConditionalRates } from '@uma-race-sim/analysis';
import { baseIdOf, type Course, type RunnerConfig, type SimResult, type SkillConfig } from '@uma-race-sim/engine';
import { trialSkillGroups } from './trialSkillGroups';

export interface SkillTrialAnalysisInput {
  course: Course;
  baseRunner: RunnerConfig;
  enabledSkills: readonly SkillConfig[];
  manualPositions: ReadonlyMap<string, number>;
  result: SimResult;
  conditionalRates?: ConditionalRates;
}

export function analyzeSkillTrial({ course, baseRunner, enabledSkills, manualPositions, result, conditionalRates }: SkillTrialAnalysisInput) {
  const runner = { ...baseRunner, skills: [...enabledSkills, ...baseRunner.skills] };
  const report = ablate(course, runner, manualPositions, conditionalRates);
  const groupSteps = trialSkillGroups(course, baseRunner, enabledSkills, result, manualPositions, conditionalRates);
  const soloRows = new Map<string, AblationRow>();
  const groups = new Map<string, SkillConfig[]>();
  for (const skill of enabledSkills) {
    const id = baseIdOf(skill.id);
    const group = groups.get(id);
    if (group === undefined) groups.set(id, [skill]);
    else group.push(skill);
  }
  if (groups.size > 1) {
    for (const group of groups.values()) {
      if (group.every(skill => groupSteps.has(skill.id))) continue;
      const standalone = ablate(course, { ...baseRunner, skills: [...group, ...baseRunner.skills] }, manualPositions, conditionalRates);
      for (const row of standalone.rows.slice(0, group.length)) soloRows.set(row.skillId, row);
    }
  }
  return { report, soloRows, groupSteps };
}

export type SkillTrialAnalysis = ReturnType<typeof analyzeSkillTrial>;
