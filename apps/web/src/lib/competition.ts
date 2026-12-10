import type { GroundCondition, Season, Tactic, Weather } from '@uma-race-sim/engine';
import supportData from '../../../../data/support-roster.json';
import wikiLinks from '../../../../data/competition-wiki-links.json';
import hanshinMileBanner from '../assets/hanshin-mile-tw.png';
import hanshinSprintBanner from '../assets/hanshin-sprint-tw.png';
import kyotoLohBanner from '../assets/kyoto-loh-jp.png';
import { findCharacter, findInheritedUnique, INHERITED_UNIQUES, type CharacterCard } from './characters';
import { readPedigree, type PedigreeChoices } from './pedigree';

export const COMPETITION_HREF = '#/tools/competition';
export const COMPETITION_TACTICS = ['nige', 'senko', 'sashi', 'oikomi'] as const;
export type CompetitionTactic = (typeof COMPETITION_TACTICS)[number];

export interface CompetitionEnvironment {
  groundCondition: GroundCondition;
  weather: Weather;
  season: Season;
}

export interface Competition {
  id: string;
  name: string;
  courseId: string;
  format: 'championsMeeting' | 'loh';
  layout: string;
  entrants: number;
  scenario?: 'larc' | 'uaf';
  environment: CompetitionEnvironment;
  environmentSource: string;
  environmentSourceLabel: string;
  banner?: { image: string; alt: string; sourceUrl: string; sourceLabel: string };
}

const hanshinMileNotice = 'https://uma.komoejoy.com/news/detail?id=6fcd1467fcca432bb313c91656704097';
const kyotoLohNotice = 'https://uma.komoejoy.com/news/detail?id=c7c3a0d863864a61a8dff31113f7fe0d';

export const COMPETITIONS: readonly Competition[] = [{
  id: 'cn-hanshin-1400',
  name: '阪神草地 1400 米',
  courseId: 'c10902',
  format: 'championsMeeting',
  layout: '内圈',
  entrants: 3,
  scenario: 'larc',
  environment: { groundCondition: 1, weather: 2, season: 4 },
  environmentSource: 'https://wiki.biligame.com/umamusume/レースイベント「チャンピオンズミーティング_SPRINT」開催！',
  environmentSourceLabel: '日服同赛道往期公告',
  banner: {
    image: hanshinSprintBanner,
    alt: '冠軍集會 SPRINT · 阪神草地 1400 米',
    sourceUrl: 'https://uma.komoejoy.com/news/detail?id=65c6aa2ca79c4c30be788d39c07df310',
    sourceLabel: '繁中服往期官方横幅',
  },
}, {
  id: 'cn-hanshin-1600',
  name: '樱花赏 · 阪神草地 1600 米',
  courseId: 'c10903',
  format: 'championsMeeting',
  layout: '外圈',
  entrants: 3,
  scenario: 'uaf',
  environment: { groundCondition: 0, weather: 1, season: 1 },
  environmentSource: hanshinMileNotice,
  environmentSourceLabel: '繁中服同赛道往期公告',
  banner: {
    image: hanshinMileBanner,
    alt: '樱花赏参考横幅 · 冠軍集會 MILE · 阪神草地 1600 米',
    sourceUrl: hanshinMileNotice,
    sourceLabel: '繁中服往期官方横幅',
  },
}, {
  id: 'cn-kyoto-3200-loh',
  name: '天皇赏（春） · 京都草地 3200 米',
  courseId: 'c10811',
  format: 'loh',
  layout: '外圈',
  entrants: 3,
  scenario: 'uaf',
  environment: { groundCondition: 0, weather: 1, season: 1 },
  environmentSource: kyotoLohNotice,
  environmentSourceLabel: '繁中服同赛道 LOH 往期公告',
  banner: {
    image: kyotoLohBanner,
    alt: '天皇赏（春）日服往期横幅 · 京都草地 3200 米 LOH',
    sourceUrl: 'https://umamusume.jp/news/detail?id=1895',
    sourceLabel: '日服往期官方横幅',
  },
}];

export const SUPPORT_TYPES = {
  speed: '速度', stamina: '耐力', power: '力量', guts: '根性', intelligence: '智力', friend: '友人', group: '团队',
} as const;
export type SupportType = keyof typeof SUPPORT_TYPES;
export const SUPPORT_TYPE_ORDER = Object.keys(SUPPORT_TYPES) as SupportType[];

export interface SupportCard {
  id: string;
  ownerId: string;
  name: string;
  rarity: string;
  type: SupportType;
  release: string | null;
  goldSkillIds: readonly string[];
}

export const SUPPORT_CARDS = (supportData as SupportCard[]).slice().sort((a, b) =>
  SUPPORT_TYPE_ORDER.indexOf(a.type) - SUPPORT_TYPE_ORDER.indexOf(b.type)
  || (b.release ?? '').localeCompare(a.release ?? '')
  || Number(b.id) - Number(a.id));
export const SUPPORT_BY_ID = new Map(SUPPORT_CARDS.map(card => [card.id, card]));
export const DECK_SIZE = 6;
export const MAIN_INHERITANCE_COUNT = 2;
export const INHERITANCE_SLOT_COUNT = 6;

export function deckGoldSkillIds(supportIds: readonly (string | null)[]): string[] {
  return [...new Set(supportIds.flatMap(id => id === null ? [] : SUPPORT_BY_ID.get(id)?.goldSkillIds ?? []))];
}

export interface CompetitionEntrant {
  characterId?: string;
  tactic: CompetitionTactic;
  supportIds: (string | null)[];
  supportAlternatives: string[][];
  inheritanceIds: (string | null)[];
  pedigree?: PedigreeChoices;
}

// 卡面编号的前四位与协助卡资料的角色编号使用同一套 ID。
function supportOwnerConflict(ownerId: string, characterId: string | undefined): boolean {
  return ownerId === characterId?.slice(0, 4);
}

export function supportConflict(card: SupportCard, entrant: CompetitionEntrant, slot: number):
  'character' | 'deck' | undefined {
  if (supportOwnerConflict(card.ownerId, entrant.characterId)) return 'character';
  if (entrant.supportIds.some((id, i) => i !== slot && id !== null && SUPPORT_BY_ID.get(id)?.ownerId === card.ownerId)) {
    return 'deck';
  }
  return undefined;
}

export function validSupportDeck(ids: readonly unknown[], characterId?: string): (string | null)[] {
  const owners = new Set<string>();
  return Array.from({ length: DECK_SIZE }, (_, i) => {
    const id = ids[i];
    const card = typeof id === 'string' ? SUPPORT_BY_ID.get(id) : undefined;
    if (card === undefined || supportOwnerConflict(card.ownerId, characterId) || owners.has(card.ownerId)) return null;
    owners.add(card.ownerId);
    return card.id;
  });
}

export function validSupportAlternatives(slots: readonly unknown[], supportIds: readonly (string | null)[], characterId?: string): string[][] {
  return Array.from({ length: DECK_SIZE }, (_, slot) => {
    const ids: unknown = slots[slot];
    if (!Array.isArray(ids)) return [];
    return [...new Set(ids.flatMap((id: unknown) => {
      const card = typeof id === 'string' ? SUPPORT_BY_ID.get(id) : undefined;
      return card === undefined || card.id === supportIds[slot] || supportOwnerConflict(card.ownerId, characterId)
        ? [] : [card.id];
    }))];
  });
}

export function selectMainSupport(entrant: CompetitionEntrant, slot: number, id: string | null): CompetitionEntrant {
  if (id === entrant.supportIds[slot]) return entrant;
  if (id !== null) {
    const card = SUPPORT_BY_ID.get(id);
    if (card === undefined || supportConflict(card, entrant, slot) !== undefined) return entrant;
  }
  const previous = entrant.supportIds[slot];
  return {
    ...entrant,
    supportIds: entrant.supportIds.map((value, at) => at === slot ? id : value),
    supportAlternatives: entrant.supportAlternatives.map((ids, at) =>
      at === slot && id !== null && ids.includes(id)
        ? [...ids.filter(value => value !== id), ...(previous == null ? [] : [previous])]
        : ids),
  };
}

export function firstAvailableSupport(entrant: CompetitionEntrant, slot: number): SupportCard | undefined {
  for (const id of entrant.supportAlternatives[slot] ?? []) {
    const card = SUPPORT_BY_ID.get(id);
    if (card !== undefined && supportConflict(card, entrant, slot) === undefined) return card;
  }
  return undefined;
}

export function removeMainSupport(entrant: CompetitionEntrant, slot: number): CompetitionEntrant {
  const next = firstAvailableSupport(entrant, slot);
  const cleared = selectMainSupport(entrant, slot, null);
  return next === undefined ? cleared : selectMainSupport(cleared, slot, next.id);
}

export function validInheritanceSlots(ids: readonly unknown[]): (string | null)[] {
  const used = new Set<string>();
  return Array.from({ length: INHERITANCE_SLOT_COUNT }, (_, slot) => {
    const id = ids[slot];
    if (typeof id !== 'string' || used.has(id) || findInheritedUnique(id) === undefined) return null;
    used.add(id);
    return id;
  });
}

export function inheritanceSlotsForPedigree(cards: readonly (string | null)[], current: readonly (string | null)[]) {
  return validInheritanceSlots(cards.map((card, slot) => {
    if (card === null) return null;
    const existing = findInheritedUnique(current[slot] ?? null);
    return existing?.card.id === card ? existing.id : INHERITED_UNIQUES.find(skill => skill.card.id === card)?.id;
  }));
}

const LARC_WITH_SKILLS = new Map([
  ['1007', '201701'], ['1014', '200461'], ['1025', '200751'],
  ['1049', '202031'], ['1067', '200451'], ['1070', '201103'],
  ['1107', '201141'], ['1115', '201211'], ['9043', '202734'],
]);

// With 的固定首选取决于育成角色，和其支援卡对应的选项不同。
const LARC_TRAINEE_WITH = new Map([
  ['1007', '1049'], ['1014', '1070'], ['1025', '1014'],
  ['1049', '1107'], ['1067', '1007'], ['1070', '9043'], ['1107', '1025'],
]);

export function scenarioGoldSkillIds(competition: Competition, supportIds: readonly (string | null)[], characterId?: string): {
  rewards: string[];
  withChoices: string[];
} {
  if (competition.scenario === 'uaf') return { rewards: ['200511', '210301', '201701'], withChoices: [] };
  if (competition.scenario !== 'larc') return { rewards: [], withChoices: [] };
  const traineeChoice = LARC_TRAINEE_WITH.get(characterId?.slice(0, 4) ?? '');
  const traineeSkill = traineeChoice === undefined ? undefined : LARC_WITH_SKILLS.get(traineeChoice);
  const withChoices = supportIds.flatMap(id => {
    const card = id === null ? undefined : SUPPORT_BY_ID.get(id);
    const skill = card === undefined ? undefined : LARC_WITH_SKILLS.get(card.ownerId);
    return skill === undefined ? [] : [skill];
  });
  const choices = traineeSkill === undefined
    ? [...new Set(withChoices)]
    : [...new Set([traineeSkill, ...withChoices])].slice(0, 5);
  return { rewards: ['201662', '210291'], withChoices: choices };
}

const characterLinks: Readonly<Record<string, string | undefined>> = wikiLinks.characters;
const supportLinks: Readonly<Record<string, string | undefined>> = wikiLinks.supports;

export function competitionCharacterLink(card: CharacterCard): string | undefined {
  return characterLinks[card.id];
}

export function supportWikiLink(card: SupportCard): string | undefined {
  return supportLinks[card.id];
}

function isTactic(value: unknown): value is CompetitionTactic {
  return COMPETITION_TACTICS.some(tactic => tactic === value);
}

function lineupKey(competition: Competition): string {
  return `uma-race-sim:competition-lineup:v1:${competition.id}`;
}

export function readCompetitionLineup(competition: Competition): CompetitionEntrant[] {
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem(lineupKey(competition)) ?? 'null');
  } catch {
    // 隐私模式或历史缓存损坏时，从空阵容开始。
  }
  return Array.from({ length: competition.entrants }, (_, index) => {
    const value: unknown = Array.isArray(saved) ? saved[index] : undefined;
    const row = value !== null && typeof value === 'object' ? value as Partial<CompetitionEntrant> : {};
    const characterId = typeof row.characterId === 'string' ? findCharacter(row.characterId)?.id : undefined;
    const supportIds = validSupportDeck(Array.isArray(row.supportIds) ? row.supportIds : [], characterId);
    const pedigree = readPedigree(row.pedigree);
    return {
      characterId,
      tactic: isTactic(row.tactic) ? row.tactic : 'senko',
      supportIds,
      supportAlternatives: validSupportAlternatives(Array.isArray(row.supportAlternatives) ? row.supportAlternatives : [], supportIds, characterId),
      inheritanceIds: validInheritanceSlots(Array.isArray(row.inheritanceIds) ? row.inheritanceIds : []),
      ...(Object.keys(pedigree).length > 0 ? { pedigree } : {}),
    };
  });
}

export function writeCompetitionLineup(competition: Competition, lineup: readonly CompetitionEntrant[]): void {
  try {
    localStorage.setItem(lineupKey(competition), JSON.stringify(lineup));
  } catch {
    // 浏览器禁用本地存储时，当前页面仍可编辑阵容。
  }
}
