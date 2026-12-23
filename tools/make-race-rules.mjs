import { readFileSync, writeFileSync } from 'node:fs';

// 从与 clean-skills.ts 相同的数据源保留同场判定、出闸和横向移动效果。
const read = path => JSON.parse(readFileSync(new URL('../data/' + path, import.meta.url), 'utf8'));
const raw = new Map([...read('raw/skill-data-lua.json'), ...read('raw/skill-data-lua2.json')].map(row => [row.id, row]));
const fieldToken = /^(accumulatetime|order|bashin_diff|distance_diff|near_|infront_near|behind_near|is_behind_in|is_overtake|overtake_target|blocked_|is_surrounded|compete_|temptation|is_temptation|change_order|is_badstart|is_goodstart|hp_per|running_style_count|running_style_equal|running_style_temptation|is_other_character|is_popularity_top|same_skill_horse|activate_count_all_team|is_move_lane|post_number|random_lot|popularity|fan_count|grade|lane_type|time$|visiblehorse|remain_distance_viewer_id|is_exist_chara_id|succession_skill_count)/;
const rules = {};
const effectTypes = { '10': 'gateDelayMultiplier', '14': 'gateDelayFixed', '28': 'laneSpeed', '35': 'laneTarget' };
for (const { id } of read('skills.json')) {
  const [base, branch] = id.split('-b');
  const source = raw.get(base);
  if (!source) continue;
  const slot = branch ?? '1';
  const rule = {};
  for (const [name, rawName] of [['before', 'precondition'], ['when', 'condition']]) {
    const code = source[rawName + '_' + slot]?.trim();
    if (code && code.split(/[&@]/).some(token => fieldToken.test(token.trim()))) rule[name] = code;
  }
  const cornerNumbers = [...(source['condition_' + slot] ?? '').matchAll(/(?:^|[&@])\s*corner_random\s*==\s*([1-4])/g)]
    .map(match => Number(match[1]));
  if (cornerNumbers.length) rule.corners = [...new Set(cornerNumbers)];
  for (const effect of [1, 2, 3]) {
    const suffix = slot + '_' + effect;
    const type = effectTypes[source['ability_type_' + suffix]];
    if (type === undefined || source['target_type_' + suffix] !== '1') continue;
    const value = Number(source['float_ability_value_' + suffix]) / 10000;
    if (Number.isFinite(value) && value >= 0) (rule.effects ??= []).push({ type, value });
  }
  if (Object.keys(rule).length) rules[id] = rule;
}

writeFileSync(new URL('../data/race-skill-rules.json', import.meta.url),
  '{\n' + Object.entries(rules).map(([id, rule]) => ' ' + JSON.stringify(id) + ': ' + JSON.stringify(rule)).join(',\n') + '\n}\n');
console.log('同场技能规则：' + Object.keys(rules).length + ' 条');
