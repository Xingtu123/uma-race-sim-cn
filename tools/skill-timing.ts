import { readFileSync, writeFileSync } from 'node:fs';

// 临场状态可改变发动米数，但目前单马模型没有这些状态的完整轨迹。
const timingToken = /^(?:order|bashin_diff|distance_diff|near_|infront_near|behind_near|is_behind_in|is_overtake|overtake_target|blocked_|is_surrounded|compete_|temptation|is_temptation|change_order|hp_per|visiblehorse|is_move_lane)/;

export function hasConditionalTiming(code: string): boolean {
  return code.split(/[&@]/).some(part => timingToken.test(part.trim()));
}

/** 补齐跨前置/触发的坡道转换，以及被阶段上界覆盖的开赛计时门槛。 */
export function correctTiming(
  condition: Record<string, unknown>,
  precondition: string,
  code: string,
): Record<string, unknown> {
  const alternatives = code.replace(/\s/g, '').split('@').map(variant => variant.split('&'));
  const pre = precondition.replace(/\s/g, '');
  if (condition.kind === 'straightFastest' &&
      code.replace(/\s/g, '') === 'phase>=2&corner==0&order<=2&straight_front_type==2') {
    return { ...condition, kind: 'backStraight' };
  }
  if (!pre.includes('@')) {
    const phase = pre.match(/(?:^|&)phase>=([0-3])(?:&|$)/)?.[1];
    const slope = pre.match(/(?:^|&)slope==([12])(?:&|$)/)?.[1];
    if (phase !== undefined && slope !== undefined) {
      const opposite = slope === '1' ? '2' : '1';
      const allowed = ['slope==0', `slope==${opposite}`];
      if (allowed.every(test => alternatives.some(tokens => tokens.includes(test))) &&
          alternatives.every(tokens => allowed.some(test => tokens.includes(test)))) {
        return { kind: 'slopeExit', direction: slope === '1' ? 'uphill' : 'downhill', fromPhase: Number(phase) };
      }
    }
  }
  if (condition.kind === 'raceStart' && pre === '') {
    const first = alternatives[0] ?? [];
    const phase = first.find(token => /^phase<=[0-3]$/.test(token));
    const seconds = first.find(token => /^accumulatetime>=[1-9]\d*(?:\.\d+)?$/.test(token));
    if (phase !== undefined && seconds !== undefined &&
        alternatives.every(tokens => tokens.includes(phase) && tokens.includes(seconds))) {
      return { kind: 'elapsedSec', seconds: Number(seconds.split('=')[1]), base: 'start', throughPhase: Number(phase.at(-1)) };
    }
  }
  return condition;
}

if (import.meta.main) {
  type Raw = Record<string, string>;
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
  const primary = new Map<string, Raw>((read('data/raw/skill-data-lua.json') as Raw[]).map(row => [row.id!, row]));
  const supplement = new Map<string, Raw>((read('data/raw/skill-data-lua2.json') as Raw[]).map(row => [row.id!, row]));
  const skills = read('data/skills.json') as Array<{
    id: string; rarity: string; precision: string; condition: Record<string, unknown>;
    conditionalPosition?: boolean; randomPosition?: boolean;
  }>;
  // 只刷新本次审核涉及的发动锚点，保留现有目录的名称、发行状态和其他数据。
  const anchorsOnly = process.argv.includes('--refresh-anchors');
  const changed: string[] = [];
  const slopeExits = new Set<string>();
  const counts = { total: skills.length, matched: 0, random: 0, conditional: 0, modelRule: 0, unsupported: 0 };
  const missing: string[] = [];
  const randomDifferences: string[] = [];
  for (const [index, skill] of skills.entries()) {
    const [id, branch] = skill.id.split('-b');
    const row = (skill.rarity === 'uniqueHeir' ? supplement.get(id!) : primary.get(id!) ?? supplement.get(id!));
    const slots = row === undefined ? [] : [1, 2].filter(slot => row[`condition_${slot}`]);
    const slot = slots[Number(branch ?? '1') - 1];
    if (row !== undefined && slot !== undefined) {
      counts.matched++;
      const pre = row[`precondition_${slot}`] ?? '';
      const trigger = row[`condition_${slot}`] ?? '';
      if (anchorsOnly) {
        const condition = correctTiming(skill.condition, pre, trigger);
        if (condition.kind === 'slopeExit') slopeExits.add(skill.id);
        if (JSON.stringify(condition) !== JSON.stringify(skill.condition)) {
          skill.condition = condition;
          changed.push(skill.id);
        }
        continue;
      }
      const code = `${pre}&${trigger}`;
      delete skill.conditionalPosition;
      if (hasConditionalTiming(code)) {
        skills[index] = Object.fromEntries(Object.entries(skill).flatMap(entry =>
          entry[0] === 'wisdomScaled' ? [['conditionalPosition', true], entry] : [entry])) as typeof skill;
      }
      if (/_random/.test(code) !== (skill.randomPosition === true)) randomDifferences.push(skill.id);
    } else missing.push(skill.id);

    if (skill.precision === 'unsupported') counts.unsupported++;
    else if (skill.randomPosition) counts.random++;
    else if (skills[index]!.conditionalPosition) counts.conditional++;
    else counts.modelRule++;
  }
  if (process.argv.includes('--write')) {
    writeFileSync('data/skills.json', JSON.stringify(skills, null, 1), 'utf8');
    if (anchorsOnly) {
      const notes = read('data/skill-notes.json') as { items: Array<{ id: string; reasons: string[] }> };
      for (const item of notes.items) {
        if (!slopeExits.has(item.id)) continue;
        item.reasons = item.reasons.filter(reason => reason !== 'slope==0(非坡道)按全场近似' &&
          !reason.startsWith('变体锚点不同') && reason !== '按前置阶段内的同向坡道出口发动');
        item.reasons.push('按前置阶段内的同向坡道出口发动');
      }
      writeFileSync('data/skill-notes.json', JSON.stringify(notes, null, 1), 'utf8');
    }
  }
  console.log(anchorsOnly ? { changed } : { counts, missing, randomDifferences });
}
