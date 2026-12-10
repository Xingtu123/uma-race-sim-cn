import orfevre from '../assets/support-cards/30187.jpg';
import tsurugi from '../assets/support-cards/30188.jpg';
import vivlos from '../assets/support-cards/30206.framed.jpg';
import falcon from '../assets/support-cards/30210.jpg';
import still from '../assets/support-cards/30215.jpg';
import { cnTime, quantity, type Banner, type Income, type Resources } from './caratPlanner';

export const SCHEDULE_SOURCE = 'https://www.taptap.cn/moment/877669923789210625';
export const ANNIVERSARY_ANCHOR = 'https://www.taptap.cn/moment/877591296535955048';
export const DRAW_RULES_SOURCE = 'https://game.bilibili.com/pd/news/?news_detail_id=18613';
export const REGULAR_INCOME_SOURCE = 'https://www.qieyou.com/content/137270';
export const CM_REWARDS = 'https://wiki.biligame.com/umamusume/群英月赛';
export const LOH_REWARDS = 'https://wiki.biligame.com/umamusume/英雄联赛';
const JP_ANNIVERSARY = 'https://umamusume.jp/news/detail.php?id=1794';
const JP_ANNIVERSARY_REWARDS = 'https://prtimes.jp/main/html/rd/p/000000903.000005593.html';
const JP_STORY_CALENDAR = 'https://kamigame.jp/umamusume/page/110672516762042375.html';
const JP_RACE_CALENDAR = 'https://note.com/mustbethetruth/n/nece035ba9819';

// 以三周年纪念赛事周作为情景起点，后续按日服首发相对间隔 ×0.75 排列。
// 卡池窗口为可编辑的预算参考；国服实际排期以招募公告为准。
export const TARGET_BANNERS: readonly Banner[] = [
  { id: 'uaf', name: '3 周年剧本池', pool: 'support', subtitle: '黄金巨匠 · 都留岐凉花',
    open: '2027-01-08T12:00', close: '2027-01-22T11:59:59', estimated: true, source: JP_ANNIVERSARY, art: [orfevre, tsurugi],
    referenceFree: { dailyPulls: 10, days: 12, source: JP_ANNIVERSARY_REWARDS } },
  { id: 'ruby-ballroom', name: '换装第一红宝', pool: 'character', subtitle: '舞会版 · 第一红宝',
    open: '2027-02-02T12:00', close: '2027-02-12T11:59:59', estimated: true, source: 'https://gametora.com/ja/umamusume/characters/108502-daiichi-ruby' },
  { id: 'vivlos-speed', name: '速强击', pool: 'support', subtitle: '维普露斯 · 速度 SSR',
    open: '2027-03-20T12:00', close: '2027-03-30T11:59:59', estimated: true, source: 'https://umamusume.jp/news/detail?id=1972', art: [vivlos] },
  { id: 'falcon-speed', name: '速寄寄子', pool: 'support', subtitle: '夏日醒目飞鹰 · 速度 SSR',
    open: '2027-05-04T12:00', close: '2027-05-14T11:59:59', estimated: true, source: 'https://mihonostudios.com/database/support-cards/jp/30210', art: [falcon] },
  { id: 'still-speed', name: '速爱如往昔', pool: 'support', subtitle: 'Devilish Whispers · 速度 SSR',
    open: '2027-05-24T12:00', close: '2027-06-07T11:59:59', estimated: true, source: 'https://umamusume.jp/steam-news/detail?id=2098', art: [still] },
];

export const FIXED_INCOME: readonly Income[] = [
  { id: 'winter-gift-2026', name: '国服雪季感谢礼物', at: '2026-12-07T12:00', expires: '2027-01-06T12:00',
    resources: { carats: 3000 }, source: 'https://www.taptap.cn/moment/878970622783261854' },
  { id: 'jp-anniversary-gift', name: '三周年纪念礼物（日服参考）', at: '2027-01-08T12:00',
    resources: { carats: 3000 }, estimated: true, source: JP_ANNIVERSARY },
  { id: 'jp-anniversary-login', name: '三周年其余礼物及登录（日服上限，到期汇总）', at: '2027-02-03T04:59',
    resources: { carats: 5250 }, estimated: true, source: JP_ANNIVERSARY_REWARDS },
  ...([
    ['cn-holiday-story', '温馨和睦幸味庵'],
    ['jp-ruby-story', '彗星兰舞会'],
    ['jp-may-story', '下克上剧情'],
    ['jp-vivlos-story', '波珍珠剧情'],
    ['jp-falcon-story', '海滨青春剧情'],
  ] as const).map(([id, name], index): Income => ({
    id, name: name + ' · 剧情活动奖励',
    at: ['2026-12-23T11:59', '2027-02-12T11:59', '2027-03-08T11:59', '2027-03-30T11:59', '2027-05-14T11:59'][index]!,
    resources: { carats: 2250 }, estimated: true, source: JP_STORY_CALENDAR,
  })),
];

export interface RaceIncomeEvent {
  id: string;
  name: string;
  at: string;
  type: 'cm' | 'loh';
  source: string;
  dateConfirmed?: boolean;
}

export const RACE_EVENTS: readonly RaceIncomeEvent[] = [
  { id: 'cm-dec-sprint', name: '国服群英联赛 · 短距离', at: '2026-12-22T12:00', type: 'cm', dateConfirmed: true,
    source: 'https://www.taptap.cn/moment/878995533270614472?group_id=294254' },
  { id: 'cm-sakura', name: '樱花赏 · 阪神 1600 米', at: '2027-02-20T12:00', type: 'cm', source: JP_RACE_CALENDAR },
  { id: 'loh-tenno', name: '天皇赏（春）· 京都 3200 米', at: '2027-03-13T12:00', type: 'loh', source: JP_RACE_CALENDAR },
  { id: 'cm-tokyo', name: '中距离 · 东京 2400 米', at: '2027-04-08T12:00', type: 'cm', source: JP_RACE_CALENDAR },
  { id: 'loh-niigata', name: 'LOH · 新潟 1000 米', at: '2027-05-02T12:00', type: 'loh', source: JP_RACE_CALENDAR },
  { id: 'cm-dirt', name: '泥地 · 中京 1800 米', at: '2027-05-25T12:00', type: 'cm', source: JP_RACE_CALENDAR },
];

export interface RacePlan {
  include: boolean;
  at: string;
  league: 'graded' | 'open';
  second: 'A' | 'B';
  r1Entries: number;
  r1Wins: number;
  r2Entries: number;
  r2Wins: number;
  final: 'A' | 'B' | 'none';
  rank: number;
  points: number;
  lohBonus: boolean;
}

export const DEFAULT_RACE_PLAN: RacePlan = {
  include: true, at: '', league: 'graded', second: 'B', r1Entries: 0, r1Wins: 2, r2Entries: 0, r2Wins: 2,
  final: 'B', rank: 3, points: 20000, lohBonus: false,
};

const FIRST_ROUND = { open: [5, 10, 15, 20, 25, 30], graded: [10, 15, 20, 30, 40, 50] };
const SECOND_ROUND = {
  open: { A: [15, 20, 30, 40, 50, 100], B: [10, 15, 20, 30, 40, 50] },
  graded: { A: [20, 30, 40, 50, 75, 150], B: [15, 20, 30, 40, 50, 100] },
};
// 每项依序为宝石、马娘券、协助卡券，按决赛第 1 至第 3 名排列。
const FINAL_ROUND = {
  open: { A: [[1000, 3, 3], [850, 2, 2], [700, 1, 1]], B: [[700, 2, 1], [600, 2, 0], [500, 1, 0]] },
  graded: { A: [[2500, 5, 5], [1800, 4, 4], [1200, 3, 3]], B: [[1200, 3, 3], [900, 2, 2], [700, 1, 1]] },
};
const LOH_TIERS = [
  [1000, 30], [2000, 30], [3000, 30], [4000, 50], [5500, 50], [7000, 100], [8500, 100],
  [10000, 150, 0, 1], [12500, 150, 1], [15000, 300, 0, 1], [17500, 300, 1],
  [20000, 500], [23000, 500], [26000, 500], [30000, 500],
];

export function raceIncome(event: RaceIncomeEvent, plan: RacePlan): Income[] {
  const at = plan.at || event.at;
  const time = cnTime(at);
  if (!plan.include || !Number.isFinite(time)) return [];
  const source = event.type === 'cm' ? CM_REWARDS : LOH_REWARDS;
  const entry = (id: string, label: string, due: string, resources: Partial<Resources>): Income =>
    ({ id: event.id + '-' + id, name: event.name + ' · ' + label, at: due, resources, estimated: true, source });
  if (event.type === 'loh') {
    const points = quantity(plan.points);
    const totals: Resources = { carats: Math.floor(Math.max(0, points - 30000) / 2000) * 100 + (plan.lohBonus ? 160 : 0),
      character: 0, support: 0 };
    for (const tier of LOH_TIERS) {
      if (points < tier[0]!) continue;
      totals.carats += tier[1]!;
      totals.character += tier[2] ?? 0;
      totals.support += tier[3] ?? 0;
    }
    return [entry('tiers', '段位及积分', at, totals)];
  }
  const before = (days: number) => new Date(time + 8 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 16);
  const r1 = Math.min(8, quantity(plan.r1Entries)) * (FIRST_ROUND[plan.league][Math.min(5, quantity(plan.r1Wins))] ?? 0);
  const r2 = Math.min(8, quantity(plan.r2Entries)) * (SECOND_ROUND[plan.league][plan.second][Math.min(5, quantity(plan.r2Wins))] ?? 0);
  const rows: Income[] = [];
  if (r1 > 0) rows.push(entry('r1', '第 1 轮', before(3), { carats: r1 }));
  if (r2 > 0) rows.push(entry('r2', '第 2 轮', before(1), { carats: r2 }));
  if (plan.final !== 'none') {
    const [carats, character, support] = FINAL_ROUND[plan.league][plan.final][Math.min(2, Math.max(0, quantity(plan.rank) - 1))]!;
    rows.push(entry('final', '决赛', at, { carats, character, support }));
  }
  return rows;
}
