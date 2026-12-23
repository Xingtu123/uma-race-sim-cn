import { inRegion, manualActivationRegions, type Course } from '@uma-race-sim/engine';
import { compatibleSkills, availableTactic, baseSkillId, findCharacter } from './characters';
import type { NpcProfile } from './raceNpc';
import { isHintLevel, SKILL_POINTS, type HintLevel, type HintLevels } from './skillPoints';
import {
  MAX_SELECTED_SKILLS, APTITUDES, COURSES, DEBUFF_TIERS, DEFAULT_CONFIG, HEAL_TIERS, SKILLS, findCourse, canonicalSkillId,
  type HealPlanItem, type UiConfig,
} from './sim';

const STORAGE_KEY = 'uma-race-sim:config:v1';
const BATCH_STORAGE_KEY = 'uma-race-sim:batch-race:v1';
const skillById = new Map(SKILLS.map(skill => [skill.id, skill]));

export interface SavedConfig {
  config: UiConfig;
  chosenPositions: ReadonlyMap<string, number>;
  disabledSkillIds: readonly string[];
  hintLevels: HintLevels;
}

export function defaultSavedConfig(): SavedConfig {
  return { config: DEFAULT_CONFIG, chosenPositions: new Map(), disabledSkillIds: [], hintLevels: {} };
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

interface SavedSkillTrial {
  skillIds: readonly string[];
  chosenPositions: ReadonlyMap<string, number>;
  disabledSkillIds: readonly string[];
}

function parseSkillIds(ids: unknown): readonly string[] {
  return Array.isArray(ids)
    ? compatibleSkills(ids.filter((id): id is string => typeof id === 'string').map(canonicalSkillId).filter(id => skillById.has(id))).slice(0, MAX_SELECTED_SKILLS)
    : DEFAULT_CONFIG.skillIds;
}

function parseSkillTrial(ids: unknown, positions: unknown, course: Course, disabled: unknown): SavedSkillTrial {
  const skillIds = parseSkillIds(ids);
  const chosenPositions = new Map<string, number>();
  const meters = record(positions);
  for (const id of skillIds) {
    const skill = skillById.get(id)!;
    const meter = meters[id] ?? (skill.alternatives && meters[skill.alternatives[1]!.id]);
    if (typeof meter === 'number' && meter < course.distance &&
        (skill.alternatives ?? [skill]).some(a => manualActivationRegions(a, course).some(region => inRegion(region, meter)))) {
      chosenPositions.set(id, meter);
    }
  }
  return { skillIds, chosenPositions, disabledSkillIds: Array.isArray(disabled) ? skillIds.filter(id => disabled.some(value => typeof value === 'string' && canonicalSkillId(value) === id)) : [] };
}

export function toggleTrialSkill(skillIds: readonly string[], disabled: readonly string[], id: string): string[] {
  const base = baseSkillId(id);
  return disabled.includes(id)
    ? disabled.filter(value => baseSkillId(value) !== base)
    : [...new Set([...disabled, ...skillIds.filter(value => baseSkillId(value) === base)])];
}

export function readCompetitionSkillTrial(eventId: string, course: Course): SavedSkillTrial {
  try {
    const data = record(JSON.parse(localStorage.getItem(`uma-race-sim:competition-skills:v1:${eventId}`) ?? 'null'));
    return parseSkillTrial(data.skillIds, data.chosenPositions, course, data.disabledSkillIds);
  } catch {
    return { skillIds: [], chosenPositions: new Map(), disabledSkillIds: [] };
  }
}

export function writeCompetitionSkillTrial(eventId: string, trial: SavedSkillTrial): void {
  try {
    localStorage.setItem(`uma-race-sim:competition-skills:v1:${eventId}`, JSON.stringify({
      skillIds: trial.skillIds,
      chosenPositions: Object.fromEntries(trial.chosenPositions),
      disabledSkillIds: trial.disabledSkillIds,
    }));
  } catch {
    // Local storage may be disabled.
  }
}

function choice<T extends string | number | null>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find(option => option === value) ?? fallback;
}

export type BatchRaceEntry = Pick<UiConfig,
  'stats' | 'tactic' | 'tacticAptitude' | 'distanceAptitude' | 'surfaceAptitude' | 'motivation' | 'skillIds' | 'characterId' | 'characterAddedSkillIds'> & {
    trainer?: string;
    rating?: string;
  };
type RaceEnvironment = Pick<UiConfig, 'courseId' | 'groundCondition' | 'weather' | 'season'>;

export const BATCH_TRIAL_COUNTS = [100, 200, 500, 1000, 5000] as const;
export const BATCH_MAX_SEED = 0xffffffff;
export const BATCH_FIELD_SIZES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

interface BatchRaceSetup {
  environment: RaceEnvironment;
  entries: BatchRaceEntry[];
  active: number;
  fieldSize: number;
  npcTactics: (UiConfig['tactic'] | null)[];
  npcProfile: NpcProfile;
  trials: number;
  fixedSeed?: number;
  positionPct?: number;
}

export function batchEntryFrom(config: BatchRaceEntry): BatchRaceEntry {
  const { stats, tactic, distanceAptitude, surfaceAptitude, motivation, skillIds, characterId, characterAddedSkillIds } = config;
  return { stats: { ...stats }, tactic, tacticAptitude: config.tacticAptitude ?? 'A', distanceAptitude, surfaceAptitude, motivation,
    trainer: config.trainer, rating: config.rating,
    skillIds: [...skillIds], characterId, characterAddedSkillIds: characterAddedSkillIds?.slice() };
}

function parseEnvironment(data: Record<string, unknown>, fallback: RaceEnvironment): RaceEnvironment {
  return {
    courseId: COURSES.find(course => course.id === data.courseId)?.id ?? fallback.courseId,
    groundCondition: choice(data.groundCondition, [0, 1, 2, 3], fallback.groundCondition),
    weather: choice(data.weather, [1, 2, 3, 4], fallback.weather),
    season: choice(data.season, [1, 2, 3, 4, 5], fallback.season),
  };
}

function parseRunner(data: Record<string, unknown>, skillIds: readonly string[]): BatchRaceEntry {
  const stats = { ...DEFAULT_CONFIG.stats };
  const savedStats = record(data.stats);
  for (const stat of Object.keys(stats) as (keyof typeof stats)[]) {
    const value = savedStats[stat];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) stats[stat] = value;
  }
  const character = findCharacter(typeof data.characterId === 'string' ? data.characterId : undefined);
  const tactic = choice(data.tactic, ['oonige', 'nige', 'senko', 'sashi', 'oikomi'], DEFAULT_CONFIG.tactic);
  const characterSkillBases = new Set([
    ...(character?.unique ?? []), ...(character?.gold.flatMap(gold => [gold.id, ...gold.evolutions]) ?? []),
  ]);
  const addedByCharacter = data.characterAddedSkillIds;
  const selectedIds = new Set(skillIds);
  return {
    stats,
    skillIds,
    characterId: character?.id,
    characterAddedSkillIds: Array.isArray(addedByCharacter)
      ? [...new Set(addedByCharacter.filter((id): id is string => typeof id === 'string')
        .map(canonicalSkillId).filter(id => selectedIds.has(id) && characterSkillBases.has(baseSkillId(id))))]
      : undefined,
    tactic: availableTactic(tactic, character?.id),
    tacticAptitude: choice(data.tacticAptitude, APTITUDES, choice(data.runawayAptitude, APTITUDES, 'A')),
    distanceAptitude: choice(data.distanceAptitude, APTITUDES, DEFAULT_CONFIG.distanceAptitude),
    surfaceAptitude: choice(data.surfaceAptitude, APTITUDES, DEFAULT_CONFIG.surfaceAptitude),
    motivation: choice(data.motivation, ['best', 'good', 'normal', 'bad', 'worst'], DEFAULT_CONFIG.motivation),
  };
}

function parseBatchEntry(value: unknown): BatchRaceEntry {
  const entry = record(value);
  return {
    ...parseRunner(entry, parseSkillIds(entry.skillIds)),
    trainer: typeof entry.trainer === 'string' ? entry.trainer : undefined,
    rating: typeof entry.rating === 'string' ? entry.rating.trim().toUpperCase() || undefined : undefined,
  };
}

const LIBRARY_KEY = 'uma-race-sim:batch-library:v1';
export interface BatchPreset { name: string; entry: BatchRaceEntry }

export function readBatchLibrary(): BatchPreset[] {
  const saved: unknown = JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? '[]');
  if (!Array.isArray(saved)) throw new Error('配置库格式错误');
  return saved.map(value => {
    const { name, entry } = record(value);
    if (typeof name !== 'string' || !name.trim() || !record(entry).stats) throw new Error('配置记录格式错误');
    return { name, entry: parseBatchEntry(entry) };
  });
}

export function writeBatchLibrary(items: readonly BatchPreset[]): void {
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(items));
}

export function readSavedBatchRace(): BatchRaceSetup {
  let data: Record<string, unknown>;
  try {
    data = record(JSON.parse(localStorage.getItem(BATCH_STORAGE_KEY) ?? 'null'));
  } catch {
    data = {};
  }
  const savedEntries = Array.isArray(data.entries) ? data.entries : undefined;
  const initialConfig = savedEntries === undefined ? readSavedConfig().config : DEFAULT_CONFIG;
  const entries = savedEntries !== undefined
    ? savedEntries.slice(0, BATCH_FIELD_SIZES.at(-1)).map(parseBatchEntry)
    : [batchEntryFrom(initialConfig), batchEntryFrom(DEFAULT_CONFIG)];
  const { active, fixedSeed, positionPct } = data;
  return {
    environment: parseEnvironment(record(data.environment), initialConfig),
    entries,
    active: typeof active === 'number' && Number.isInteger(active) ? Math.max(0, Math.min(active, entries.length - 1)) : 0,
    fieldSize: Math.max(entries.length, choice(data.fieldSize, BATCH_FIELD_SIZES, 9)),
    npcTactics: Array.from({ length: 12 }, (_, i) => choice(Array.isArray(data.npcTactics) && data.npcTactics[i], ['oonige','nige','senko','sashi','oikomi',null] as const, null)),
    npcProfile: choice(data.npcProfile, ['reference', 'practice'], 'reference'),
    trials: choice(data.trials, BATCH_TRIAL_COUNTS, 100),
    fixedSeed: typeof fixedSeed === 'number' && Number.isInteger(fixedSeed) && fixedSeed >= 0 && fixedSeed <= BATCH_MAX_SEED
      ? fixedSeed : undefined,
    positionPct: typeof positionPct === 'number' && positionPct >= 0 && positionPct <= 100 ? positionPct : undefined,
  };
}

export function writeSavedBatchRace(setup: BatchRaceSetup): void {
  try {
    localStorage.setItem(BATCH_STORAGE_KEY, JSON.stringify(setup));
  } catch {
    // Local storage may be disabled.
  }
}

export function readSavedConfig(): SavedConfig {
  try {
    const saved = record(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
    const data = record(saved.config);
    const environment = parseEnvironment(data, DEFAULT_CONFIG);
    const course = findCourse(environment.courseId);
    const { skillIds, chosenPositions, disabledSkillIds } = parseSkillTrial(data.skillIds, saved.chosenPositions, course, saved.disabledSkillIds);
    const healPlan: HealPlanItem[] = [];
    for (const value of Array.isArray(data.healPlan) ? data.healPlan : []) {
      const { tierKey, count, atPct } = record(value);
      if (typeof tierKey !== 'string' || ![...HEAL_TIERS, ...DEBUFF_TIERS].some(tier => tier.key === tierKey)) continue;
      if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0 || count > 9) continue;
      if (atPct === 10 || atPct === 25 || atPct === 40) healPlan.push({ tierKey, count, atPct });
    }
    const rates = record(data.conditionalRates);
    const percent = (value: unknown, fallback: number): number =>
      typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : fallback;
    const config: UiConfig = {
      ...environment,
      ...parseRunner(data, skillIds),
      conditionalRates: data.conditionalRates === undefined ? undefined : {
        first: percent(rates.first, 100), repeat: percent(rates.repeat, 0),
      },
      healPlan,
      runawayCompetition: choice(data.runawayCompetition, ['none', 'normal', 'rushed'] as const, 'none'),

      courseFix: typeof data.courseFix === 'number' && Number.isFinite(data.courseFix) && data.courseFix > 0
        ? data.courseFix : 'auto',
    };
    const hintLevels: Record<string, HintLevel> = {};
    for (const [id, level] of Object.entries(record(saved.hintLevels))) {
      if (Object.hasOwn(SKILL_POINTS, id) && isHintLevel(level) && level > 0) hintLevels[id] = level;
    }
    return { config, chosenPositions, disabledSkillIds, hintLevels };
  } catch {
    return defaultSavedConfig();
  }
}

export function writeSavedConfig({ config, chosenPositions, disabledSkillIds, hintLevels }: SavedConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ config, chosenPositions: Object.fromEntries(chosenPositions), disabledSkillIds, hintLevels }));
  } catch {
    // 浏览器可能限制本地存储，本次页面仍可正常模拟。
  }
}
