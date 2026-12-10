import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CompetitionPedigree } from '../src/components/CompetitionPedigree';
import { inheritanceSlotsForPedigree } from '../src/lib/competition';
import { baseAffinity, pedigreeConflict, pedigreeSlots, readPedigree, slotAffinity } from '../src/lib/pedigree';

test('解包点数按角色共有关系统计，换装相同，祖辈为育成马娘时为零', () => {
  expect(baseAffinity('100101', '100201')).toBe(27);
  expect(baseAffinity('100102', '100201')).toBe(27);
  expect(baseAffinity('100101', '100201', '100301')).toBe(19);
  expect(baseAffinity('100101', '100201', '100102')).toBe(0);
  expect(baseAffinity('100101', '999999')).toBeUndefined();
});

test('主要固有只自动填父辈，识别卡面并保留手选和清空', () => {
  const inherited = ['900201', '900021', '900011'];
  const slots = pedigreeSlots('106801', inherited, {});
  expect(slots).toEqual(['102001', '100201', null, null, null, null]);
  expect(pedigreeSlots('106801', inherited, { 0: null, 1: '100301', 3: '100101' }))
    .toEqual([null, '100301', null, '100101', null, null]);
  expect(pedigreeSlots('100202', inherited, {})[1]).toBeNull();
  expect(readPedigree({ 0: null, 4: '100101', 5: 'missing', 6: '100101' })).toEqual({ 0: null, 4: '100101' });
});

test('父辈 2 加计两位父辈的相性，祖辈按所在分支计算', () => {
  const slots = ['100201', '100301', '100301', null, '100201', null];
  expect(slotAffinity('100101', slots, 1, slots[1]!))
    .toBe(baseAffinity('100101', '100301')! + baseAffinity('100201', '100301')!);
  expect(slotAffinity('100101', slots, 2, slots[2]!)).toBe(19);
  expect(slotAffinity('100101', slots, 4, slots[4]!)).toBe(19);
});

test('北黑配重炮的 71 分由直接相性 39 和青云天空与重炮的 32 组成', () => {
  const slots = ['102001', '102401'];
  expect(baseAffinity('106801', '102402')).toBe(39);
  expect(baseAffinity('102001', '102401')).toBe(32);
  expect(slotAffinity('106801', slots, 1, '102401')).toBe(71);
});

test('父辈可以出现在另一分支的祖辈，同一分支仍检查同角色', () => {
  const slots = pedigreeSlots('106801', [], {
    0: '100101', 1: '100201', 2: '102401', 3: '102402', 4: '100102', 5: '102402',
  });
  expect(slots).toEqual(['100101', '100201', '102401', null, '100102', '102402']);
  expect(pedigreeConflict('106801', slots, 0, '106802')).toBe(true);
  expect(pedigreeConflict('106801', slots, 1, '100102')).toBe(true);
  expect(pedigreeConflict('106801', slots, 3, '102402')).toBe(true);
  expect(pedigreeConflict('106801', slots, 4, '100102')).toBe(false);
  expect(pedigreeConflict('106801', slots, 4, '100202')).toBe(true);
  expect(pedigreeConflict('106801', slots, 0, '102402')).toBe(true);
  expect(pedigreeConflict('106801', slots, 4, '106802')).toBe(false);
  const mayano = ['102401', '102001', null, null, null, null];
  expect(pedigreeConflict('106801', mayano, 2, '102402')).toBe(true);
  expect(pedigreeConflict('106801', mayano, 4, '102402')).toBe(false);
  expect(pedigreeSlots('106801', [], { 0: '102401', 1: '102001', 4: '102402' })[4]).toBe('102402');
  expect(pedigreeConflict('106801', [null, '102001', null, null, '102402'], 0, '102401')).toBe(false);
});

test('种马选择按钮关联弹窗，关闭时角色详情不显示', () => {
  const html = renderToStaticMarkup(<CompetitionPedigree trainee="106801" inherited={['900201']} choices={{}}
    portrait={() => undefined} onConfirm={() => {}} />);
  expect(html).toContain('aria-haspopup="dialog"');
  expect(html).toContain('<dialog');
  expect(html).not.toContain('北部玄驹');
});

test('确认种马按家系顺序填继承固有，重复技能合并且重置保留空位', () => {
  const previous = ['900201', '900021', '900011'];
  expect(inheritanceSlotsForPedigree(['102001', null, '100101', null, '102001', '100201'], previous))
    .toEqual(['900201', null, '900011', null, null, '900021']);
  const reset = Object.fromEntries(Array.from({ length: 6 }, (_, slot) => [slot, null]));
  const cards = pedigreeSlots('106801', previous, reset);
  expect(inheritanceSlotsForPedigree(cards, previous)).toEqual(Array(6).fill(null));
});
