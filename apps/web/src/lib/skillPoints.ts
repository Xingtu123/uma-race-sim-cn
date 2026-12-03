import skillPointsJson from '../../../../data/skill-points.json';

export const HINT_DISCOUNTS = [0, 10, 20, 30, 35, 40] as const;
export type HintLevel = 0 | 1 | 2 | 3 | 4 | 5;
export type HintLevels = Readonly<Partial<Record<string, HintLevel>>>;

export interface SkillPoints {
  readonly pt: number;
  readonly reference?: boolean;
  readonly lower?: { readonly id: string; readonly pt: number };
  readonly estimatedDiscount?: boolean;
}

export const SKILL_POINTS: Readonly<Record<string, SkillPoints | undefined>> = skillPointsJson;

export function isHintLevel(level: unknown): level is HintLevel {
  return typeof level === 'number' && Number.isInteger(level) && level >= 0 && level < HINT_DISCOUNTS.length;
}

export function discountedSkillPoints(id: string, points: SkillPoints, hints: HintLevels): number {
  const discounted = (pt: number, skillId: string) =>
    Math.floor(pt * (100 - HINT_DISCOUNTS[hints[skillId] ?? 0]) / 100);
  const lower = points.lower;
  return discounted(points.pt - (lower?.pt ?? 0), id)
    + (lower === undefined ? 0 : discounted(lower.pt, lower.id));
}
