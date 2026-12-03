import { readFileSync, writeFileSync } from 'node:fs';

const [cnIndexPath, referencePath] = process.argv.slice(2);
if (!cnIndexPath || !referencePath) {
  throw new Error('Usage: node tools/import-skill-points.mjs <简中技能索引.json> <GameTora 技能快照.json>');
}

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const catalog = read(new URL('../data/skills.json', import.meta.url));
const cnIndex = read(cnIndexPath);
const reference = new Map(read(referencePath).flatMap(skill =>
  [skill, skill.gene_version].filter(Boolean).map(row => [row.id, row])));
const rarityNames = { normal: '普通', rareEvolved: '传说', uniqueHeir: '普通·继承' };
const normalize = name => (name ?? '').normalize('NFKC').toLowerCase()
  .replace(/\((?:[12]|继承|繼承|継承)\)$/u, '')
  .replace(/[^\p{L}\p{N}◎○×]/gu, '');
const cnByName = new Map();
for (const rows of Object.values(cnIndex)) {
  for (const row of rows) {
    if (row['资料版本'] !== '简中服' || !/^\d+$/.test(row['所需技能点'])) continue;
    const key = normalize(row['简中名']);
    if (!key) continue;
    const matches = cnByName.get(key) ?? [];
    matches.push(row);
    cnByName.set(key, matches);
  }
}

function referencePrice(id, rarity) {
  const skill = reference.get(id);
  if (!Number.isInteger(skill?.cost) || skill.cost <= 0) return undefined;
  const rare = rarity === 'rareEvolved';
  const circleUpgrade = rarity === 'normal' && skill.jpname?.endsWith('◎');
  if (!rare && !circleUpgrade) return { pt: skill.cost };

  // GameTora 分别记录升级和下位的花费，排行折算为从未学习到该档的总价。
  const lower = (skill.versions ?? []).map(version => reference.get(version)).filter(row =>
    row?.rarity === 1 && (circleUpgrade
      ? row.jpname === skill.jpname.replace(/◎$/, '○')
      : !/[◎×]$/.test(row.jpname ?? '')));
  if (lower.length !== 1 || !Number.isInteger(lower[0].cost) || lower[0].cost <= 0) return undefined;
  return { pt: skill.cost + lower[0].cost, lower: { id: String(lower[0].id), pt: lower[0].cost } };
}

const data = {};
const upgrades = new Map();
for (const skill of catalog) {
  if (!skill.cnReleased || !(skill.rarity in rarityNames)) continue;
  const id = skill.id.replace(/-b\d+$/, '');
  if (Object.hasOwn(data, id)) continue;
  const local = (cnByName.get(normalize(skill.name)) ?? [])
    .filter(row => row['稀有度'] === rarityNames[skill.rarity]);
  const costs = new Set(local.map(row => Number(row['所需技能点'])));
  const price = referencePrice(Number(id), skill.rarity);
  if (costs.size === 1) {
    data[id] = { pt: [...costs][0] };
  } else if (costs.size === 0 && price !== undefined) {
    data[id] = { pt: price.pt, reference: true };
  }
  if (data[id] && (skill.rarity === 'rareEvolved' || skill.nameJa?.endsWith('◎') || skill.name.endsWith('◎'))) {
    upgrades.set(id, price);
  }
}

for (const [id, price] of upgrades) {
  const entry = data[id];
  if (price?.lower) {
    const local = data[price.lower.id];
    // 优先用原始表中可确认的简中下位价格，再用吻合总价的参考拆分。
    if (!entry.reference && local && !local.reference && local.pt > 0 && local.pt < entry.pt) {
      entry.lower = { id: price.lower.id, pt: local.pt };
    } else if (price.pt === entry.pt) {
      entry.lower = price.lower;
    }
  }
  if (!entry.lower) entry.estimatedDiscount = true;
}

const lines = Object.entries(data).map(([id, entry]) => `  "${id}": ${JSON.stringify(entry)}`);
writeFileSync(new URL('../data/skill-points.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
console.log(`简中 ${Object.values(data).filter(entry => !entry.reference).length} 项，参考 ${Object.values(data).filter(entry => entry.reference).length} 项`);
console.log(`下位拆分 ${Object.values(data).filter(entry => entry.lower).length} 项，未确认拆分 ${Object.values(data).filter(entry => entry.estimatedDiscount).length} 项`);
