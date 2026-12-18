import roster from '../../../../data/character-roster.json';
import type { Tactic } from '@uma-race-sim/engine';
import { MAX_SELECTED_SKILLS, SKILLS, skillsForIds, type SkillEntry } from './sim';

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

interface CharacterSkillSelection {
  readonly skillIds: readonly string[];
  readonly characterAddedSkillIds?: readonly string[];
}

export function characterSkillSelection(card: CharacterCard | undefined, current: CharacterSkillSelection): CharacterSkillSelection | undefined {
  const owned = new Set(current.characterAddedSkillIds);
  const manual = current.skillIds.filter(id => !owned.has(id));
  const manualBases = new Set(manual.map(baseSkillId));
  const gold = card?.gold.filter(group => !group.evolutions.some(route => manualBases.has(route))) ?? [];
  const desired = [...(card?.unique ?? []), ...gold.map(group => group.id)].flatMap(skillBranches);
  const characterAddedSkillIds = [...new Set(desired)].filter(id => !manual.includes(id));
  const skillIds = [...manual, ...characterAddedSkillIds];
  return skillIds.length <= MAX_SELECTED_SKILLS ? { skillIds, characterAddedSkillIds } : undefined;
}

export function replaceCharacterSkill(group: CharacterGoldSkill | undefined, nextBaseId: string,
  current: CharacterSkillSelection): CharacterSkillSelection | undefined {
  if (group === undefined) return undefined;
  const family = new Set([group.id, ...group.evolutions]);
  if (!family.has(nextBaseId)) return undefined;
  const inFamily = (id: string): boolean => family.has(baseSkillId(id));
  const first = current.skillIds.findIndex(inFamily);
  const skillIds = current.skillIds.filter(id => !inFamily(id));
  const replacement = skillBranches(nextBaseId);
  if (first < 0 || replacement.length === 0 || skillIds.length + replacement.length > MAX_SELECTED_SKILLS) return undefined;
  skillIds.splice(first, 0, ...replacement);
  const characterAddedSkillIds = current.characterAddedSkillIds?.filter(id => !inFamily(id)) ?? [];
  return { skillIds, characterAddedSkillIds: [...characterAddedSkillIds, ...replacement] };
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function fuzzyMatch(text: string, query: string): boolean {
  const letters = [...query];
  let index = 0;
  for (const char of text) {
    if (char === letters[index]) index++;
    if (index === letters.length) return true;
  }
  return letters.length === 0;
}

export function characterSearchNames(card: CharacterCard): readonly string[] {
  return [card.name, card.characterName, ...card.aliases, card.id];
}

export function matchesCharacterSearch(query: string, names: readonly string[]): boolean {
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  if (terms.length === 0) return true;
  const normalized = names.map(normalize);
  return terms.every(term => normalized.some(name => fuzzyMatch(name, term)));
}

export interface InheritedUnique {
  id: string;
  card: CharacterCard;
  name: string;
  variants: readonly [SkillEntry, ...SkillEntry[]];
}

export const INHERITED_UNIQUES: readonly InheritedUnique[] = CHARACTERS.flatMap(card => {
  return card.unique.flatMap(uniqueId => {
    // CN inheritance IDs for roster cards are the original six-digit skill ID plus 800000.
    const id = String(Number(uniqueId) + 800000);
    const [skill, ...branches] = skillsForIds(skillBranches(id)).filter(entry => entry.rarity === 'uniqueHeir');
    if (skill === undefined || ![skill, ...branches].some(entry => entry.cnReleased)) return [];
    return [{ id, card, name: skill.name.replace(/\(\d+\)$/, ''), variants: [skill, ...branches] as const }];
  });
});
const inheritablesById = new Map(INHERITED_UNIQUES.map(skill => [skill.id, skill]));

export function findInheritedUnique(id: string | null): InheritedUnique | undefined {
  return id === null ? undefined : inheritablesById.get(id);
}

export function searchInheritedUniques(query: string): readonly InheritedUnique[] {
  return INHERITED_UNIQUES.filter(({ card, variants }) => matchesCharacterSearch(query, [
    ...characterSearchNames(card),
    ...variants.flatMap(skill => [skill.name, skill.nameTrad ?? '', skill.nameJa ?? '']),
  ]));
}
