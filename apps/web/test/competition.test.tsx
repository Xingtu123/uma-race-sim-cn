import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { CompetitionPreview } from '../src/CompetitionPreview';
import { CompetitionLineup } from '../src/components/CompetitionLineup';
import {
  COMPETITIONS, SUPPORT_BY_ID, SUPPORT_CARDS, SUPPORT_TYPE_ORDER, competitionCharacterLink, deckGoldSkillIds, readCompetitionLineup,
  supportWikiLink, writeCompetitionLineup,
} from '../src/lib/competition';
import { CHARACTERS, findCharacter } from '../src/lib/characters';
import { findCourse } from '../src/lib/sim';

vi.mock('../src/components/TrackBar', () => ({ TrackBar: () => <div aria-label="赛道图" /> }));

afterEach(() => vi.unstubAllGlobals());

const event = COMPETITIONS[0]!;

test('阪神预览复用草地 1400 米赛道并显示四跑法入口', () => {
  expect(findCourse(event.courseId)).toMatchObject({ distance: 1400, venue: '阪神', surface: 'turf' });
  const html = renderToStaticMarkup(<CompetitionPreview />);
  expect(html).toContain('<h1>阪神草地 1400 米</h1>');
  expect(html).toContain('hanshin-sprint-tw.png');
  expect(html).toContain('繁中服往期官方横幅');
  expect(html).toContain('933 米');
  expect(html).toContain('1044 米');
  for (const tactic of ['逃马', '先行', '差行', '追马']) expect(html).toContain(`>${tactic}</button>`);
});

test('赛事阵容独立保存马娘、跑法和六个协助卡槽', () => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  const lineup = readCompetitionLineup(event);
  expect(lineup).toHaveLength(3);
  expect(lineup[0]!.supportIds).toHaveLength(6);
  lineup[0] = { characterId: '100201', tactic: 'nige', supportIds: ['30028', '30192', '30076', '30044', null, null] };
  writeCompetitionLineup(event, lineup);
  expect(readCompetitionLineup(event)).toEqual(lineup);
  expect(readCompetitionLineup({ ...event, id: 'another-event' })[0]!.characterId).toBeUndefined();
  expect(decodeURIComponent(competitionCharacterLink(findCharacter('100201')!)!)).toContain('简/【无声无瑕】无声铃鹿');
  expect(decodeURIComponent(supportWikiLink(SUPPORT_BY_ID.get('30028')!)!)).toContain('简/【身后迫近的热浪是动力】北部玄驹');
  const html = renderToStaticMarkup(<CompetitionLineup competition={event} onRank={() => {}} />);
  expect(html).toContain('competition-avatars/100201.webp');
  expect(html).toMatch(/data-rarity="SSR" aria-hidden="true"><img[^>]*support-cards\/30028\.jpg/);
  for (const id of ['30192', '30076', '30044']) {
    expect(html).toMatch(new RegExp(`data-native-frame="true" aria-hidden="true"><img[^>]*support-cards/${id}\\.framed\\.jpg`));
  }
  expect(html).toContain('support-badges/type-speed.png');
  expect(html).toContain('support-badges/rarity-ssr.png');
  expect(html).toContain('可获得的金技能');
  expect(html).toContain('skill-badge--icon-only');
  expect(html).not.toContain('>【无声无瑕】无声铃鹿<');
  expect(html).not.toContain('>【身后迫近的热浪是动力】北部玄驹<');
});

test('协助卡按类型分组且按发布日期倒序，配卡的同一金技能只计一次', () => {
  expect([...new Set(SUPPORT_CARDS.map(card => card.type))]).toEqual(SUPPORT_TYPE_ORDER);
  for (const type of SUPPORT_TYPE_ORDER) {
    const dates = SUPPORT_CARDS.filter(card => card.type === type).map(card => card.release);
    expect(dates.every(date => date !== null && /^\d{4}-\d{2}-\d{2}$/.test(date))).toBe(true);
    expect(dates).toEqual([...dates].sort().reverse());
  }
  expect(deckGoldSkillIds(['30028', null, '30028'])).toEqual(['200331']);
});

test('所有已收录的阵容卡面都有本地图和 BWIKI 详情链接', () => {
  const avatars = import.meta.glob('../src/assets/competition-avatars/*.webp');
  const cards = import.meta.glob('../src/assets/support-cards/*.jpg');
  for (const character of CHARACTERS) {
    expect(avatars).toHaveProperty([`../src/assets/competition-avatars/${character.id}.webp`]);
    expect(competitionCharacterLink(character)).toMatch(/^https:\/\/wiki\.biligame\.com\/umamusume\/%E7%AE%80\/[^?]+$/);
  }
  for (const card of SUPPORT_CARDS) {
    const prefix = `../src/assets/support-cards/${card.id}`;
    expect(cards[`${prefix}.jpg`] ?? cards[`${prefix}.framed.jpg`]).toBeDefined();
    expect(supportWikiLink(card)).toMatch(/^https:\/\/wiki\.biligame\.com\/umamusume\/(%E7%AE%80\/)?%E3%80%90[^?]+$/);
  }
});
