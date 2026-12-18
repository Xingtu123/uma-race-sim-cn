import { restrictionSatisfied } from './restriction';
import { hasStartingPassives } from './raceEffects';
import type { ActivationCounter, FiredSkill, PrereqContext, SkillConfig, SkillPrereq } from './types';

const GREAT_ESCAPE_SKILL_ID = '202051';

/** 去掉分支后缀:203061-b2 → 203061 */
export function baseIdOf(id: string): string {
  return id.replace(/-b\d+$/, '');
}

/** 常时被动(绿技能)判定:纯 passive 且起跑即生效 */
export function startingGreenSkills(runner: PrereqContext['runner'], course: PrereqContext['course']): SkillConfig[] {
  return runner.skills.filter(skill => skill.precision !== 'unsupported' && !skill.fieldOnly &&
    (!skill.straightCourseOnly || course.corners.length === 0) && skill.prereq === undefined &&
    skill.condition.kind === 'raceStart' && hasStartingPassives(skill) &&
    (skill.restriction === undefined || restrictionSatisfied(skill.restriction, runner, course)));
}

/**
 * 计数器当前值。
 * - all/start/middle/laterHalf/endAfter/heal 来自本次比赛发动史，开局生效的绿技能记在序盘；
 * - green 为当前赛道/环境下生效的绿技能数,heir 为牌组里的继承技数量。
 */
export function counterValue(k: ActivationCounter, ctx: PrereqContext): number {
  const { fired, course, runner } = ctx;
  switch (k) {
    case 'all':
      return fired.length;
    case 'start':
      return fired.filter(f => f.phase === 0).length;
    case 'middle':
      return fired.filter(f => f.phase === 1).length;
    case 'laterHalf':
      return fired.filter(f => f.meter >= course.distance / 2).length;
    case 'endAfter':
      return fired.filter(f => f.phase >= 2).length;
    case 'heal':
      return fired.filter(f => f.heal).length;
    case 'green':
      // 只数当前赛道/环境下真正生效的绿技能
      return startingGreenSkills(runner, course).length;
    case 'heir':
      return new Set(runner.skills.filter(s => s.rarity === 'uniqueHeir').map(s => baseIdOf(s.id))).size;
  }
}

/**
 * 前提是否满足。`anyOf` 任一子句满足即成立(对应触发代码 `@` 变体的「或」)。
 * 空对象 `{}` 视为「无前提」= 恒真。
 */
export function prereqSatisfied(p: SkillPrereq, ctx: PrereqContext): boolean {
  if (p.anyOf !== undefined && p.anyOf.length > 0) {
    return p.anyOf.some(c => prereqSatisfied(c, ctx));
  }
  if (p.counters !== undefined) {
    for (const [k, req] of Object.entries(p.counters)) {
      if (req === undefined) continue;
      const v = counterValue(k as ActivationCounter, ctx);
      if (req.min !== undefined && v < req.min) return false;
      if (req.max !== undefined && v > req.max) return false;
    }
  }
  if (p.usedSkillBaseIds !== undefined && p.usedSkillBaseIds.length > 0) {
    const used = new Set(ctx.fired.map(f => baseIdOf(f.skillId)));
    // 大逃跑法已包含「大差距领跑」的起跑效果，供指定技能的发动前提判定。
    if (ctx.runner.tactic === 'oonige') used.add(GREAT_ESCAPE_SKILL_ID);
    for (const id of p.usedSkillBaseIds) if (!used.has(id)) return false;
  }
  if (p.ownedSkillBaseIds !== undefined && p.ownedSkillBaseIds.length > 0) {
    const owned = new Set(ctx.runner.skills.map(s => baseIdOf(s.id)));
    for (const id of p.ownedSkillBaseIds) if (!owned.has(id)) return false;
  }
  if (p.requiresFirstBlock === true) {
    const first = `${ctx.baseId}-b1`;
    if (!ctx.fired.some(f => f.skillId === first)) return false;
  }
  return true;
}
