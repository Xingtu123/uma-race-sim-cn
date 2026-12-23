import type { Course, Stats, Tactic } from '@uma-race-sim/engine';

const tactics = ['senko', 'nige', 'sashi', 'senko', 'oikomi', 'senko'] as const;
const variations = [0, -35, 25, -15, 45, -25];
const tacticSkills = { nige: '201242', senko: '201312', sashi: '201382', oikomi: '201452' };
const distanceSkills = { short: '200962', mile: '201032', mid: '201102', long: '201172' };

export type NpcProfile = 'reference' | 'practice';
export const NPC_PROFILE_LABEL: Record<NpcProfile, string> = { reference: '赛事参考 NPC', practice: '均衡练习 NPC' };

export function npcConfig(index: number, course: Course, profile: NpcProfile, override?: Tactic | null): {
  tactic: Tactic; stats: Stats; skillIds: readonly string[];
} {
  const tactic = override ?? tactics[index % tactics.length]!;
  if (profile === 'practice') return { tactic, stats: { speed: 1000, stamina: 1000, power: 1000, guts: 1000, wisdom: 1000 },
    skillIds: [] };
  const offset = variations[index % variations.length]!;
  const distance = course.distanceType ??
    (course.distance < 1600 ? 'short' : course.distance <= 1800 ? 'mile' : course.distance <= 2400 ? 'mid' : 'long');
  return { tactic, stats: {
    speed: 970 + offset, stamina: Math.round(650 + Math.max(0, course.distance - 1400) * 0.31) + offset,
    power: 930 - offset, guts: 800 + offset * 2, wisdom: 950 - offset,
  }, skillIds: ['200332', tacticSkills[tactic === 'oonige' ? 'nige' : tactic], distanceSkills[distance],
    ...(distance === 'mid' || distance === 'long' ? ['200382'] : [])] };
}
