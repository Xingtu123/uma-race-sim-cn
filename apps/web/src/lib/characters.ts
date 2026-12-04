import roster from '../../../../data/character-roster.json';
import type { Tactic } from '@uma-race-sim/engine';
import { SKILLS } from './sim';

export interface CharacterGoldSkill {
  readonly id: string;
  readonly evolutions: readonly string[];
}

export interface CharacterCard {
  readonly id: string;
  readonly name: string;
  readonly characterName: string;
  readonly characterKey: string;
  readonly aliases: readonly string[];
  readonly unique: readonly string[];
  readonly gold: readonly CharacterGoldSkill[];
}

export const CHARACTERS: readonly CharacterCard[] = roster;
const characterById = new Map(CHARACTERS.map(card => [card.id, card]));
// 当前角色库中可通过育成事件习得「大差距领跑」的卡面。
const runawayCardIds = new Set([
  '100201', '100202', // 无声铃鹿
  '106401', '106402', // 目白善信
  '106501', // 大拓太阳神
  '106601', // 双涡轮
  '110401', // 葛城荣主
  '110701', // 踢踏城市
]);
const skillsByBaseId = new Map<string, string[]>();
for (const skill of SKILLS) {
  const base = baseSkillId(skill.id);
  const entries = skillsByBaseId.get(base) ?? [];
  entries.push(skill.id);
  skillsByBaseId.set(base, entries);
}

export function baseSkillId(id: string): string {
  return id.replace(/-b\d+$/, '');
}

export function findCharacter(id: string | undefined): CharacterCard | undefined {
  return id === undefined ? undefined : characterById.get(id);
}

export function canUseRunaway(characterId: string | undefined): boolean {
  return characterId === undefined || runawayCardIds.has(characterId);
}

export function availableTactic(tactic: Tactic, characterId: string | undefined): Tactic {
  return tactic === 'oonige' && !canUseRunaway(characterId) ? 'nige' : tactic;
}

export function skillBranches(id: string): readonly string[] {
  return skillsByBaseId.get(id) ?? [];
}
