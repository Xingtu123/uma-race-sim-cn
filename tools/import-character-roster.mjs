import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [sourceDir] = process.argv.slice(2);
if (!sourceDir) throw new Error('Usage: node tools/import-character-roster.mjs <uma_character_lookup>');

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const characters = read(resolve(sourceDir, 'characters.json'));
const skills = read(new URL('../data/skills.json', import.meta.url));
const released = new Set(skills.filter(skill => skill.cnReleased).map(skill => skill.id.replace(/-b\d+$/, '')));
const roster = [];
const avatarDir = new URL('../apps/web/src/assets/character-avatars/', import.meta.url);
mkdirSync(avatarDir, { recursive: true });

for (const card of characters) {
  const unique = card.unique.map(skill => String(skill.id)).filter(id => released.has(id));
  if (unique.length === 0) continue;
  const gold = card.awakening.filter(skill => skill.rarity === 2).map(skill => ({
    id: String(skill.id),
    evolutions: (skill.evolutions ?? []).map(route => String(route.id)).filter(id => released.has(id)),
  }));
  const id = String(card.card_id);
  roster.push({
    id, name: card.version, characterName: card.role, characterKey: card.name_jp,
    aliases: [...new Set([card.role, card.name_jp, ...card.version_names])], unique, gold,
  });
  copyFileSync(resolve(sourceDir, 'avatars', `${id}.png`), new URL(`${id}.png`, avatarDir));
}

const json = roster.map(card => `  ${JSON.stringify(card)}`).join(',\n');
writeFileSync(new URL('../data/character-roster.json', import.meta.url), `[\n${json}\n]\n`);
console.log(`导入 ${roster.length} 位简中卡面、头像与觉醒技能映射`);
