import { pinyin } from '../vendor/pinyin-pro.js';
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

interface Key {text:string; clean:string; full:string; initials:string}
const localSearchCache = new Map<string, Key>();
function localSearchKey(value: string): Key {
  const text = String(value ?? "").normalize("NFKC").toLowerCase().trim();
  if (localSearchCache.has(text)) return localSearchCache.get(text)!;
  const clean = normalize(text);
  const syllables = /\p{Script=Han}/u.test(clean)
    ? pinyin(clean, {toneType:"none", type:"array", v:true})
    : [...clean];
  const key = {text, clean, full:syllables.join(""), initials:syllables.map(x=>x[0]).join("")};
  if (localSearchCache.size > 30000) localSearchCache.clear();
  localSearchCache.set(text,key);
  return key;
}
function localMatch(field: Key, term: Key) {
  if (field.text === term.text) return 0;
  if (field.text.includes(term.text)) return 1;
  if (!term.clean) return Infinity;
  if (field.clean === term.clean || field.clean.includes(term.clean)) return 2;
  if (field.full === term.full) return 3;
  if (field.initials === term.full) return 4;
  if (field.full.includes(term.full) || field.initials.includes(term.full)) return 5;
  if (fuzzyMatch(field.clean,term.clean)) return 6;
  if (term.full.length >= 2 && (fuzzyMatch(field.initials,term.full) || fuzzyMatch(field.full,term.full))) return 7;
  return Infinity;
}
export function searchRows<T>(rows: readonly T[], query: string, fields: (row: T) => readonly (string | undefined)[]): readonly T[] {
  const input = query.trim();
  if (!input) return rows;
  const terms = input.split(/\s+/).map(localSearchKey);
  const whole = localSearchKey(input);
  const matches = [];
  for (const row of rows) {
    const keys = fields(row).filter((x): x is string =>x!=null && x!=="").map(localSearchKey);
    const score = (term: Key) => Math.min(...keys.map(key=>localMatch(key,term)));
    const rank = Math.min(score(whole),Math.max(...terms.map(score)));
    if (Number.isFinite(rank)) matches.push({row,rank});
  }
  return matches.sort((a,b)=>a.rank-b.rank).map(item=>item.row);
}
