import { ablate, type ConditionalRates } from '@uma-race-sim/analysis';
import { BODY_LENGTH_METERS, simulate, skillApplicable, type Course, type RunnerConfig, type SkillConfig, type SimResult } from '@uma-race-sim/engine';

export interface TrialSkillStep {
  group: number;
  index: number;
  body: number;
  averaged: boolean;
}

const INTERACTION_BODY_THRESHOLD = 0.02;
const groupOrder = (skill: SkillConfig): number => {
  if (skill.effects.some(effect => effect.type === 'acceleration' && effect.value !== 0)) return 0;
  if (skill.effects.some(effect => (effect.type === 'targetSpeed' || effect.type === 'currentSpeed' ||
    effect.type === 'lastSpurtExtension') && effect.value !== 0)) return 1;
  return 2;
};

function effectsOverlap(a: SkillConfig, b: SkillConfig, result: SimResult, distanceScale: number): boolean {
  const durationA = Math.max(0, a.durationSec ?? 0) * distanceScale;
  const durationB = Math.max(0, b.durationSec ?? 0) * distanceScale;
  const startsA = result.activations.filter(activation => activation.skillId === a.id);
  const startsB = result.activations.filter(activation => activation.skillId === b.id);
  return startsA.some(({ atSec: startA }) => startsB.some(({ atSec: startB }) =>
    startA === startB || (startA < startB + durationB && startB < startA + durationA)));
}

export function trialSkillGroups(
  course: Course, base: RunnerConfig, enabled: readonly SkillConfig[], full: SimResult,
  positions: ReadonlyMap<string, number>, rates?: ConditionalRates,
): Map<string, TrialSkillStep> {
  const steps = new Map<string, TrialSkillStep>();
  const runner = { ...base, skills: [...enabled, ...base.skills] };
  const skills = enabled.filter(skill => groupOrder(skill) < 2 && skill.precision !== 'unsupported' &&
    skillApplicable(skill, course, runner));
  if (skills.length < 2) return steps;

  // 只开关参与量化的效果，保留全部已选技能的发动逻辑以及绿技能和回复。
  const inactive = (picked: readonly SkillConfig[]): Set<string> =>
    new Set(skills.filter(skill => !picked.includes(skill)).map(skill => skill.id));
  const reference = (picked: readonly SkillConfig[]): SimResult =>
    simulate(course, runner, { manualPositions: positions, inertSkills: inactive(picked), retainRecovery: true, recordTrajectory: false });
  const bodyScale = full.spurtTargetSpeed / BODY_LENGTH_METERS;
  const empty = reference([]).finishTimeSec;
  const singles = skills.map(skill => reference([skill]).finishTimeSec);
  const groups = skills.map((_, i) => i);
  const distanceScale = course.distance / 1000;

  for (const [i, a] of skills.entries()) {
    for (let j = i + 1; j < skills.length; j++) {
      if (groups[i] === groups[j]) continue;
      const b = skills[j]!;
      const pair = reference([a, b]);
      const pairEffect = singles[i]! + singles[j]! - empty - pair.finishTimeSec;
      if (Math.abs(pairEffect * bodyScale) >= INTERACTION_BODY_THRESHOLD && effectsOverlap(a, b, pair, distanceScale)) {
        const replaced = groups[j];
        groups.forEach((group, at) => { if (group === replaced) groups[at] = groups[i]!; });
      }
    }
  }
  if (new Set(groups).size === skills.length) return steps;

  function score(picked: readonly SkillConfig[]) {
    const total = ablate(course, runner, positions, rates, { totalsOnly: true, inertSkills: inactive(picked) });
    return { seconds: total.totalExpectedSec ?? total.totalDeltaSec, averaged: total.totalExpectedSec !== undefined };
  }

  let color = 0;
  const baseline = score([]);
  for (const group of new Set(groups)) {
    const members = skills.filter((_, i) => groups[i] === group).sort((a, b) => groupOrder(a) - groupOrder(b));
    if (members.length < 2) continue;
    let previous = baseline;
    members.forEach((skill, index) => {
      const next = score(members.slice(0, index + 1));
      steps.set(skill.id, { group: color, index, body: (next.seconds - previous.seconds) * bodyScale,
        averaged: previous.averaged || next.averaged });
      previous = next;
    });
    color++;
  }
  return steps;
}
