import type { Course, RunnerConfig, SkillConfig } from './types';
import { skillApplicable } from './restriction';
import { activationRegions } from './conditions';

/** 原始第二栏带 is_activate_other_skill_detail==1 时必须保留独立的触发记录。 */
export function isFollowUp(s: SkillConfig): boolean {
  return s.prereq?.requiresFirstBlock === true || !!s.prereq?.anyOf?.some(p => p.requiresFirstBlock);
}

export function mergeAlternatives<T extends SkillConfig>(skills: readonly T[]): T[] {
  const byId = new Map(skills.map(s => [s.id, s]));
  const result: T[] = [];
  for (const s of byId.values()) {
    if (s.id.endsWith('-b2') && !isFollowUp(s) && byId.has(s.id.slice(0, -1) + '1')) continue;
    const other = s.id.endsWith('-b1') && byId.get(s.id.slice(0, -1) + '2');
    if (!other || isFollowUp(other) || s.alternatives) result.push(s);
    else result.push({ ...s, name: s.name.replace(/\(1\)$/, ''), alternatives: [s, other] });
  }
  return result;
}

/** 单马模式沿用临场条件成立假设，但赛道、跑法等确定条件仍必须满足。 */
export function selectAlternative<T extends SkillConfig>(s: T, course: Course, runner: RunnerConfig): T {
  if (!s.alternatives) return s;
  const choices = s.alternatives.filter(a => a.precision !== 'unsupported' && !a.fieldOnly && skillApplicable(a, course, runner));
  const chosen = choices.find(a => activationRegions(a.condition, course).length > 0) ?? choices[0];
  return chosen ? { ...chosen, id: s.id, name: s.name, alternatives: s.alternatives } as T : s;
}
