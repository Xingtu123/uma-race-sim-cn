import { samplesActivationPosition } from '@uma-race-sim/analysis';
import { selectAlternative, BODY_LENGTH_METERS, activationRegions, dynamicSatisfied, inRegion, isFieldOnly, phaseAt, restrictionSatisfied, simulate, skillApplicable } from '@uma-race-sim/engine';
import type { Course, RunnerConfig, SimResult, SkillRestriction } from '@uma-race-sim/engine';
import { SKILLS, type SkillEntry } from './sim';

type Assessment = 'blocked' | 'ineffective' | 'available' | 'uncertain';

// Inherited and ordinary skills can be added independently of the trainee's awakening and support deck.
const accelerationPartners = SKILLS.filter(skill =>
  skill.cnReleased === true && skill.precision !== 'unsupported' && skill.prereq === undefined
  && (skill.rarity === 'uniqueHeir' || skill.rarity === 'normal')
  && skill.effects.some(effect => effect.type === 'acceleration' && effect.value > 0));

export function findCompetitionAccelerationPartner(
  course: Course, runner: RunnerConfig, variants: readonly SkillEntry[],
): { skill: SkillEntry; bodies: number } | undefined {
  const speedSkills = variants.map(s => selectAlternative(s, course, runner)).filter(skill => skillApplicable(skill, course, runner) && skill.precision !== 'unsupported'
    && skill.effects.some(effect => effect.type === 'targetSpeed' && effect.value > 0));
  if (speedSkills.length === 0) return undefined;

  const inertSkills = new Set(speedSkills.map(skill => skill.id));
  for (const skill of accelerationPartners) {
    if (!skillApplicable(skill, course, runner) || !activationRegions(skill.condition, course).length) continue;
    const combined = { ...runner, skills: [...runner.skills, skill, ...speedSkills] };
    const result = simulate(course, combined, { recordTrajectory: false });
    if (!result.activations.some(event => event.skillId === skill.id)
      || !result.activations.some(event => inertSkills.has(event.skillId))) continue;

    const reference = simulate(course, combined, { inertSkills, recordTrajectory: false });
    const bodies = (reference.finishTimeSec - result.finishTimeSec) * result.spurtTargetSpeed / BODY_LENGTH_METERS;
    if (bodies >= 0.005) return { skill, bodies };
  }
  return undefined;
}

function knownRestrictions(restriction: SkillRestriction): SkillRestriction {
  return {
    ...restriction,
    undetermined: undefined,
    anyOf: restriction.anyOf?.map(clause => ({ ...clause, undetermined: undefined })),
  };
}

export function assessCompetitionSkill(
  course: Course, runner: RunnerConfig, baseline: SimResult, variants: readonly SkillEntry[],
): Assessment {
  let verdict: Assessment = 'blocked';
  for (const skill of variants.map(s => selectAlternative(s, course, runner))) {
    if (skill.restriction && !restrictionSatisfied(knownRestrictions(skill.restriction), runner, course)) continue;
    const regions = activationRegions(skill.condition, course);
    if (!regions.some(([start, end]) => start < course.distance && end >= 0)) continue;

    if (skill.precision === 'unsupported' || isFieldOnly(skill) || !skillApplicable(skill, course, runner)
      || skill.prereq !== undefined || skill.scaleByGreen !== undefined) {
      verdict = 'uncertain';
      continue;
    }

    if (skill.effects.length > 0 && skill.effects.every(effect => effect.type === 'passive')) return 'available';

    const withSkill = { ...runner, skills: [...runner.skills, skill] };
    const changesSpeedOnly = skill.effects.length > 0 && skill.effects.every(effect =>
      effect.type === 'acceleration' || effect.type === 'targetSpeed' || effect.type === 'currentSpeed');
    let activated = false;
    function hasEffect(meter?: number): boolean {
      const result = simulate(course, withSkill, {
        recordTrajectory: changesSpeedOnly,
        sampledPositions: meter === undefined ? undefined : new Map([[skill.id, meter]]),
      });
      if (!result.activations.some(event => event.skillId === skill.id)) return false;
      activated = true;
      return !changesSpeedOnly || Math.abs(result.finishTimeSec - baseline.finishTimeSec) > 1e-8
        || result.v.some((speed, i) => Math.abs(speed - baseline.v[i]!) > 1e-8);
    }
    if (hasEffect()) return 'available';

    // Check every eligible approach frame for skills with uncertain first activation timing.
    // The reference trajectory is identical up to that first activation.
    if (samplesActivationPosition(skill)) {
      for (let i = 0; i < baseline.x.length; i++) {
        const meter = baseline.x[i]!;
        if (meter >= course.distance) break;
        if (!regions.some(region => region[0] < region[1] && inRegion(region, meter))) continue;
        const t = baseline.t[i]!;
        const isSpurt = baseline.spurtStartSec !== null && t >= baseline.spurtStartSec;
        if (dynamicSatisfied(skill.condition, { t, x: meter, phase: phaseAt(course, meter), isSpurt })
          && hasEffect(meter)) return 'available';
      }
    }
    if (activated && verdict !== 'uncertain') verdict = 'ineffective';
    if (!activated && (skill.precision === 'approx' || skill.conditionalPosition)) verdict = 'uncertain';
  }
  return verdict;
}
