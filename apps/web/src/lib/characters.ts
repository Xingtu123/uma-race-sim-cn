import { SKILL_POINTS } from './skillPoints';
import { searchRows } from './search';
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
  const skillIds = compatibleSkills([...manual, ...characterAddedSkillIds]);
  return skillIds.length <= MAX_SELECTED_SKILLS ? { skillIds, characterAddedSkillIds: characterAddedSkillIds.filter(id => skillIds.includes(id)) } : undefined;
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

export function characterSearchNames(card: CharacterCard): readonly string[] {
  return [card.name, card.characterName, ...card.aliases, card.id];
}

export function matchesCharacterSearch(query: string, names: readonly string[]): boolean {
  return searchRows([names], query, row => row).length > 0;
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
  return searchRows(INHERITED_UNIQUES, query, ({ card, variants }) => [
    ...characterSearchNames(card),
    ...variants.flatMap(skill => [skill.name, skill.nameTrad ?? '', skill.nameJa ?? '']),
  ]);
}

const lowerSkills = new Map<string, Set<string>>();
function localAddLower(id: string, lower: string) {
  if (!lowerSkills.has(id)) lowerSkills.set(id,new Set());
  lowerSkills.get(id)!.add(lower);
}
for (const [id, cost] of Object.entries(SKILL_POINTS)) {
  if (cost?.lower) localAddLower(id,cost.lower.id);
}
// Some newer skills have no Pt record. Their six-digit IDs share a family prefix.
const localFamilies = new Map<string, Map<string, SkillEntry>>();
for (const skill of SKILLS) {
  const id = baseSkillId(skill.id);
  if (!/^2\d{5}$/.test(id) || !["normal","rareEvolved"].includes(skill.rarity)) continue;
  if (skill.name.includes("×") || skill.name==="起跑困难") continue;
  const prefix = id.slice(0,5);
  if (!localFamilies.has(prefix)) localFamilies.set(prefix,new Map());
  localFamilies.get(prefix)!.set(id,skill);
}
for (const family of localFamilies.values()) {
  for (const [id,skill] of family) {
    for (const [otherId,other] of family) {
      if (id===otherId || other.rarity!=="normal") continue;
      if (skill.rarity==="rareEvolved" ||
          (skill.name.includes("◎") && other.name===skill.name.replace("◎","○"))) {
        localAddLower(id,otherId);
      }
    }
  }
}
for (const card of CHARACTERS) {
  for (const gold of card.gold) {
    for (const evolution of gold.evolutions) localAddLower(evolution,gold.id);
  }
}
for (const [id, lower] of lowerSkills) {
  for (const next of lower) {
    for (const child of lowerSkills.get(next) ?? []) {
      if (child!==id) lower.add(child);
    }
  }
}
export function blockedSkills(ids: readonly string[]) {
  const blocked = new Set<string>();
  for (const id of ids) {
    for (const lower of lowerSkills.get(baseSkillId(id)) ?? []) blocked.add(lower);
  }
  return blocked;
}
export function compatibleSkills(ids: readonly string[]) {
  const blocked = blockedSkills(ids);
  return [...new Set(ids)].filter(id=>!blocked.has(baseSkillId(id)));
}
