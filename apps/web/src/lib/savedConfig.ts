import { inRegion, manualActivationRegions, type Course } from '@uma-race-sim/engine';
import { availableTactic, baseSkillId, findCharacter } from './characters';
import { isHintLevel, SKILL_POINTS, type HintLevel, type HintLevels } from './skillPoints';
import {
  APTITUDES, COURSES, DEBUFF_TIERS, DEFAULT_CONFIG, HEAL_TIERS, SKILLS,
  type HealPlanItem, type UiConfig,
} from './sim';

const STORAGE_KEY = 'uma-race-sim:config:v1';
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

function parseSkillTrial(ids: unknown, positions: unknown, course: Course, disabled: unknown): SavedSkillTrial {
  const skillIds = Array.isArray(ids)
    ? [...new Set(ids.filter((id): id is string => typeof id === 'string' && skillById.has(id)))]
    : DEFAULT_CONFIG.skillIds;
  const chosenPositions = new Map<string, number>();
  const meters = record(positions);
  for (const id of skillIds) {
    const meter = meters[id];
    const skill = skillById.get(id)!;
    if (typeof meter === 'number' && meter < course.distance &&
        manualActivationRegions(skill, course).some(region => inRegion(region, meter))) {
      chosenPositions.set(id, meter);
    }
  }
  return { skillIds, chosenPositions, disabledSkillIds: Array.isArray(disabled) ? skillIds.filter(id => disabled.includes(id)) : [] };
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

function choice<T extends string | number>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find(option => option === value) ?? fallback;
}

export function readSavedConfig(): SavedConfig {
  try {
    const saved = record(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
    const data = record(saved.config);
    const stats = { ...DEFAULT_CONFIG.stats };
    const savedStats = record(data.stats);
    for (const stat of Object.keys(stats) as (keyof typeof stats)[]) {
      const value = savedStats[stat];
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) stats[stat] = value;
    }
    const course = COURSES.find(option => option.id === data.courseId)
      ?? COURSES.find(option => option.id === DEFAULT_CONFIG.courseId)!;
    const { skillIds, chosenPositions, disabledSkillIds } = parseSkillTrial(data.skillIds, saved.chosenPositions, course, saved.disabledSkillIds);
    const healPlan: HealPlanItem[] = [];
    for (const value of Array.isArray(data.healPlan) ? data.healPlan : []) {
      const { tierKey, count, atPct } = record(value);
      if (typeof tierKey !== 'string' || ![...HEAL_TIERS, ...DEBUFF_TIERS].some(tier => tier.key === tierKey)) continue;
      if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0 || count > 9) continue;
      if (atPct === 10 || atPct === 25 || atPct === 40) healPlan.push({ tierKey, count, atPct });
    }
    const character = findCharacter(typeof data.characterId === 'string' ? data.characterId : undefined);
    const tactic = choice(data.tactic, ['oonige', 'nige', 'senko', 'sashi', 'oikomi'], DEFAULT_CONFIG.tactic);
    const characterSkillBases = new Set([
      ...(character?.unique ?? []), ...(character?.gold.flatMap(gold => [gold.id, ...gold.evolutions]) ?? []),
    ]);
    const addedByCharacter = data.characterAddedSkillIds;
    const rates = record(data.conditionalRates);
    const percent = (value: unknown, fallback: number): number =>
      typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : fallback;
    const config: UiConfig = {
      stats,
      courseId: course.id,
      skillIds,
      characterId: character?.id,
      conditionalRates: data.conditionalRates === undefined ? undefined : {
        first: percent(rates.first, 100), repeat: percent(rates.repeat, 0),
      },
      characterAddedSkillIds: Array.isArray(addedByCharacter)
        ? skillIds.filter(id => addedByCharacter.includes(id) && characterSkillBases.has(baseSkillId(id)))
        : undefined,
      healPlan,
      tactic: availableTactic(tactic, character?.id),
      runawayCompetition: choice(data.runawayCompetition, ['none', 'normal', 'rushed'] as const, 'none'),
      runawayAptitude: choice(data.runawayAptitude, APTITUDES, 'A'),
      distanceAptitude: choice(data.distanceAptitude, APTITUDES, DEFAULT_CONFIG.distanceAptitude),
      surfaceAptitude: choice(data.surfaceAptitude, APTITUDES, DEFAULT_CONFIG.surfaceAptitude),
      motivation: choice(data.motivation, ['best', 'good', 'normal', 'bad', 'worst'], DEFAULT_CONFIG.motivation),
      groundCondition: choice(data.groundCondition, [0, 1, 2, 3], DEFAULT_CONFIG.groundCondition),
      weather: choice(data.weather, [1, 2, 3, 4], DEFAULT_CONFIG.weather),
      season: choice(data.season, [1, 2, 3, 4, 5], DEFAULT_CONFIG.season),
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
