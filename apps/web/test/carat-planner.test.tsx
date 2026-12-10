import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CaratPlanner } from '../src/CaratPlanner';
import { DEFAULT_RACE_PLAN, raceIncome, RACE_EVENTS } from '../src/lib/caratCalendar';
import { calculateCarats, EMPTY_BUDGET, recurringIncome, type Banner, type Budget, type Income } from '../src/lib/caratPlanner';

const start = '2026-12-09T12:00';
const banners: Banner[] = [
  { id: 'support', name: '协助卡池', pool: 'support', open: '2026-12-12T12:00', close: '2026-12-26T11:59:59' },
  { id: 'character', name: '马娘池', pool: 'character', open: '2026-12-20T12:00', close: '2027-01-03T11:59:59' },
];
const wallet = { carats: 34_000, character: 10, support: 5 };
const income: Income[] = [
  { id: 'gift', name: '礼物', at: '2026-12-07T12:00', expires: '2027-01-06T12:00', resources: { carats: 3000 } },
  { id: 'preview', name: '未来活动', at: '2026-12-15T12:00', resources: { carats: 2500, character: 8 }, estimated: true },
  { id: 'past-close', name: '关池后的奖励', at: '2026-12-26T12:00', resources: { carats: 1500 } },
];
const supportPlan: Budget = { ...EMPTY_BUDGET, mode: 'spark', timing: 'open', freePulls: 20, freeAt: '2026-12-22T05:00' };

test('跨池结转以实际抽卡日期扣款，关池后的奖励只进入后续卡池', () => {
  const [support, character] = calculateCarats(start, wallet, banners, {
    support: supportPlan, character: { ...EMPTY_BUDGET, mode: 'pulls', amount: 20, timing: 'open' },
  }, income, [], true);
  expect(support!.spend).toMatchObject({ before: 37_000, after: 7750, carats: 29_250, free: 0, tickets: 5 });
  expect(character!.spend).toMatchObject({ carats: 300, tickets: 18, before: 10250, after: 9950 });
  expect(support!.income.map(entry => entry.id)).not.toContain('past-close');
  expect(character!.close?.carats).toBe(11_750);
});

test('参考情景才纳入预计奖励和本池免费抽，已领取礼物不重算', () => {
  const budgets = { support: { ...supportPlan, timing: 'close' as const } };
  const [confirmed] = calculateCarats(start, wallet, banners, budgets, income, ['gift'], false);
  const [estimate] = calculateCarats(start, wallet, banners, budgets, income, ['gift'], true);
  expect(confirmed!.spend).toMatchObject({ before: 34_000, carats: 29_250, tickets: 5 });
  expect(estimate!.spend).toMatchObject({ before: 36_500, carats: 26_250, free: 20, tickets: 5 });
});

test('周年免费抽从开池当天开始逐日累加，并只用于该卡池', () => {
  const [support, character] = calculateCarats(start, wallet, [
    { ...banners[0]!, referenceFree: { days: 12, dailyPulls: 10, source: '' } }, banners[1]!,
  ], {
    support: { ...EMPTY_BUDGET, mode: 'spark', timing: 'custom', at: '2026-12-15T05:00' },
    character: { ...EMPTY_BUDGET, mode: 'spark' },
  }, [], [], true);
  expect(support!.spend).toMatchObject({ free: 40, carats: 23_250 });
  expect(character!.spend?.free).toBe(0);
});

test('余额快照过滤已发生的日常，保留当天晚于快照的月结算', () => {
  const entries = recurringIncome('2027-02-01T10:00', '2027-02-02T12:00', { daily: 75, weekly: 300, monthly: 500 });
  const [milestone] = calculateCarats('2027-02-01T10:00', { carats: 100, character: 0, support: 0 },
    [{ ...banners[0]!, open: '2027-02-01T12:00', close: '2027-02-02T12:00' }], {}, entries, [], false);
  expect(milestone!.open?.carats).toBe(600);
  expect(milestone!.close?.carats).toBe(675);
});

test('冠军集会按轮次和决赛分别入账，LOH 累加已达到段位', () => {
  const cm = raceIncome(RACE_EVENTS[0]!, { ...DEFAULT_RACE_PLAN, r1Entries: 2, r1Wins: 5, final: 'A', rank: 1 });
  expect(cm.map(row => [row.at, row.resources])).toEqual([
    ['2026-12-19T12:00', { carats: 100 }],
    ['2026-12-22T12:00', { carats: 2500, character: 5, support: 5 }],
  ]);
  const loh = raceIncome(RACE_EVENTS.find(event => event.type === 'loh')!, { ...DEFAULT_RACE_PLAN, points: 32000, lohBonus: true });
  expect(loh[0]!.resources).toEqual({ carats: 3550, character: 2, support: 2 });
});

test('萝卜计算器首屏显示五个目标和两种预算口径', () => {
  const html = renderToStaticMarkup(<CaratPlanner />);
  for (const name of ['3 周年剧本池', '换装第一红宝', '速强击', '速寄寄子', '速爱如往昔', '已确认及自填', '含参考估算']) {
    expect(html).toContain(name);
  }
});
