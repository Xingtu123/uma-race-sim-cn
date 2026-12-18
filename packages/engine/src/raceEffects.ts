import type { SkillConfig, SkillEffect } from './types';

export type RaceEffect = Extract<SkillEffect, { type: 'laneSpeed' | 'laneTarget' | 'gateDelayMultiplier' | 'gateDelayFixed' }>;
export type GateEffect = RaceEffect & { readonly type: 'gateDelayMultiplier' | 'gateDelayFixed' };

export function isGateEffect(effect: SkillEffect): effect is GateEffect {
  return effect.type === 'gateDelayMultiplier' || effect.type === 'gateDelayFixed';
}

export function isLaneEffect(effect: SkillEffect): effect is RaceEffect & { readonly type: 'laneSpeed' | 'laneTarget' } {
  return effect.type === 'laneSpeed' || effect.type === 'laneTarget';
}

export function isFieldOnly(skill: SkillConfig): boolean {
  if (skill.fieldOnly) return true;
  return skill.effects.some(isLaneEffect) && skill.effects.every(effect => isLaneEffect(effect) || effect.type === 'unsupported');
}

export function hasStartingPassives(skill: SkillConfig): boolean {
  return skill.effects.some(effect => effect.type === 'passive') &&
    skill.effects.every(effect => effect.type === 'passive' || isGateEffect(effect));
}

export function applyGateEffects(rawDelay: number, effects: readonly GateEffect[]): number {
  let fixed: number | undefined;
  let multiplier = 1;
  for (const effect of effects) {
    if (effect.type === 'gateDelayFixed') fixed = Math.max(fixed ?? 0, effect.value);
    else multiplier *= effect.value;
  }
  return (fixed ?? rawDelay) * multiplier;
}
