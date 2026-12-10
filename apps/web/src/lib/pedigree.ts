import data from '../../../../data/character-affinity.json';
import { findCharacter, findInheritedUnique } from './characters';

export type PedigreeChoices = Record<number, string | null>;
const known = new Set(data.characters);
const byCharacter = new Map<number, [number, ReadonlySet<number>][]>();
for (const [weight, ...members] of data.groups) {
  if (weight === undefined) continue;
  const group = new Set(members);
  for (const id of members) {
    const entries = byCharacter.get(id) ?? [];
    entries.push([weight, group]);
    byCharacter.set(id, entries);
  }
}

const characterNumber = (id: string | null | undefined) => Number(id?.slice(0, 4));
export function sameUma(a: string | null | undefined, b: string | null | undefined): boolean {
  return a != null && b != null && characterNumber(a) === characterNumber(b);
}

export function baseAffinity(first: string | undefined, ...others: (string | null | undefined)[]): number | undefined {
  const ids = [first, ...others].map(characterNumber);
  if (!ids.every(id => known.has(id))) return undefined;
  if (new Set(ids).size !== ids.length) return 0;
  return (byCharacter.get(ids[0]!) ?? []).reduce((sum, [weight, group]) =>
    ids.slice(1).every(id => group.has(id)) ? sum + weight : sum, 0);
}

export function readPedigree(value: unknown): PedigreeChoices {
  const choices: PedigreeChoices = {};
  if (value === null || typeof value !== 'object') return choices;
  for (const [key, id] of Object.entries(value)) {
    if (/^[0-5]$/.test(key) && (id === null || (typeof id === 'string' && findCharacter(id)))) choices[Number(key)] = id;
  }
  return choices;
}

export const branchParent = (slot: number) => slot < 4 ? 0 : 1;
const otherGrandparent = (slot: number) => slot % 2 === 0 ? slot + 1 : slot - 1;

export function pedigreeConflict(trainee: string | undefined, slots: readonly (string | null)[], slot: number, candidate: string | null) {
  const excluded = slot < 2
    ? [trainee, slots[1 - slot], ...slots.slice(2 + slot * 2, 4 + slot * 2)]
    : [slots[branchParent(slot)], slots[otherGrandparent(slot)]];
  return excluded.some(id => sameUma(id, candidate));
}

export function pedigreeSlots(trainee: string | undefined, inherited: readonly (string | null)[], choices: PedigreeChoices) {
  const slots = Array.from({ length: 6 }, (_, slot) => choices[slot] === undefined && slot < 2
    ? findInheritedUnique(inherited[slot] ?? null)?.card.id ?? null
    : choices[slot] ?? null);
  for (const slot of [0, 1]) {
    if (sameUma(slots[slot], trainee)) slots[slot] = null;
  }
  if (sameUma(slots[0], slots[1])) slots[choices[1] != null && choices[0] === undefined ? 0 : 1] = null;
  for (const slot of [2, 3, 4, 5]) {
    if (sameUma(slots[slot], slots[branchParent(slot)])) slots[slot] = null;
  }
  for (const slot of [3, 5]) {
    if (sameUma(slots[slot], slots[slot - 1])) slots[slot] = null;
  }
  return slots;
}

export function slotAffinity(trainee: string | undefined, slots: readonly (string | null)[], slot: number, candidate: string | null) {
  if (slot >= 2) return baseAffinity(trainee, slots[branchParent(slot)], candidate);
  const score = baseAffinity(trainee, candidate);
  if (score === undefined || slot !== 1 || !slots[0]) return score;
  const pairing = baseAffinity(slots[0], candidate);
  return pairing === undefined ? undefined : score + pairing;
}
