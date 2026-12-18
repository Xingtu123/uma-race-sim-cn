import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CaratPlanner } from '../src/CaratPlanner';
import { EXTRA_ACTIVITY_GROUPS } from '../src/lib/caratActivities';
import { DEFAULT_RACE_PLAN, FIXED_INCOME, raceIncome, RACE_EVENTS, TARGET_BANNERS } from '../src/lib/caratCalendar';
import { calculateCarats, DEFAULT_RECURRING_INCOME, EMPTY_BUDGET, recurringIncome, restoreRecurringIncome,
  type Banner, type Budget, type Income } from '../src/lib/caratPlanner';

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

test('国服三周年免费抽按公告单独计入并受活动期间限制', () => {
  const uaf = TARGET_BANNERS.find(banner => banner.id === 'uaf')!;
  expect([uaf.open, uaf.close]).toEqual(['2026-12-23T12:00', '2027-01-18T11:59:59']);
  const free = (banner: Banner, budget: Partial<Budget> = {}, includeEstimates = false) =>
    calculateCarats(start, wallet, [banner], { uaf: { ...EMPTY_BUDGET, mode: 'spark', ...budget } }, [], [], includeEstimates)[0]?.spend?.free;
  expect(free(uaf, { timing: 'open' })).toBe(10);
  expect(free(uaf, { timing: 'custom', at: '2026-12-24T04:59' })).toBe(10);
  expect(free(uaf, { timing: 'custom', at: '2026-12-24T05:00' })).toBe(20);
  expect(free(uaf)).toBe(120);
  expect(free(uaf, {}, true)).toBe(120);
  expect(free(uaf, { freePulls: 60, freeAt: '' }, true)).toBe(120);
  expect(free(uaf, { freePulls: 60, freeAt: '2027-01-22T11:59' }, true)).toBe(120);
  expect(free(uaf, { freePulls: 60, freeAt: '2027-01-04T04:59' }, false)).toBe(120);
  expect(free(uaf, { freePulls: 60, freeAt: '2027-01-04T04:59' }, true)).toBe(60);
  expect(free(uaf, { useReferenceFree: false })).toBe(0);
  expect(free({ ...uaf, open: '2027-01-01T12:00' })).toBe(30);
  expect(free({ ...uaf, open: '2027-01-04T05:00' })).toBe(0);
});

test('智麦昆与耐万籁十选二采用国服第二期档期，独立于 U.A.F. 免费抽', () => {
  const select = TARGET_BANNERS.find(banner => banner.id === 'third-anniversary-mcqueen-sounds')!;
  const uaf = TARGET_BANNERS.find(banner => banner.id === 'uaf')!;
  expect([select.open, select.close, select.pool]).toEqual(['2026-12-30T12:00', '2027-01-08T11:59:59', 'support']);
  const plan = { ...EMPTY_BUDGET, mode: 'spark' as const };
  const rows = calculateCarats(start, { carats: 90000, character: 0, support: 0 }, [uaf, select], {
    uaf: { ...plan, timing: 'custom', at: '2027-01-04T04:59' }, [select.id]: plan,
  }, [], [], false);
  expect(rows[0]?.spend).toMatchObject({ free: 120, freeCarats: 18000, carats: 12000 });
  expect(rows[1]?.spend).toMatchObject({ free: 0, freeCarats: 0, carats: 30000, before: 78000 });
});

test('两井使用两倍兑换门槛，免费抽与正确类型的招募券只抵扣一次', () => {
  const uaf = TARGET_BANNERS.find(banner => banner.id === 'uaf')!;
  const project = (banner: Banner, timing: Budget['timing']) =>
    calculateCarats(start, wallet, [banner], { [banner.id]: { ...EMPTY_BUDGET, mode: 'two-sparks', timing } }, [], [], false)[0]!.spend;
  expect(project(uaf, 'close')).toMatchObject({ free: 120, freeCarats: 18000, tickets: 5, carats: 41250 });
  expect(project(uaf, 'open')).toMatchObject({ free: 10, freeCarats: 1500, tickets: 5, carats: 57750 });
  expect(project({ ...banners[1]!, sparkPulls: 160, pullPrice: 120 }, 'close'))
    .toMatchObject({ free: 0, tickets: 10, carats: 37200 });
});

test('指定抵扣前萝卜时，按预算覆盖的整抽数抵扣免费抽', () => {
  const banner = { ...banners[0]!, pullPrice: 120, referenceFree: { days: 8, dailyPulls: 10, source: '' } };
  const project = (amount: number, timing: Budget['timing'] = 'close', useReferenceFree = true) =>
    calculateCarats(start, wallet, [banner], {
      support: { ...EMPTY_BUDGET, mode: 'carats', amount, timing, useReferenceFree },
    }, [], [], true)[0]!.spend;
  expect(project(12000)).toMatchObject({ free: 80, freeCarats: 9600, tickets: 0, carats: 2400 });
  expect(project(12000, 'open')).toMatchObject({ free: 10, freeCarats: 1200, carats: 10800 });
  expect(project(12000, 'close', false)).toMatchObject({ free: 0, freeCarats: 0, carats: 12000 });
  expect(project(625)).toMatchObject({ free: 5, freeCarats: 600, tickets: 0, carats: 25 });
});

test('余额快照过滤已发生的日常，保留当天晚于快照的月结算', () => {
  const entries = recurringIncome('2027-02-01T10:00', '2027-02-02T12:00', { ...DEFAULT_RECURRING_INCOME, monthly: 500 });
  const [milestone] = calculateCarats('2027-02-01T10:00', { carats: 100, character: 0, support: 0 },
    [{ ...banners[0]!, open: '2027-02-01T12:00', close: '2027-02-02T12:00' }], {}, entries, [], false);
  expect(milestone!.open?.carats).toBe(600);
  expect(milestone!.close?.carats).toBe(675);
});

test('常规登录每满七天计入，旧计划补齐新收入默认值并保留已修改的数额', () => {
  const legacy = { daily: 95, weekly: 300, monthly: 500 };
  expect(restoreRecurringIncome(legacy)).toMatchObject({ daily: 75, weeklyLogin: 100, monthly: 500, arenaWeekly: 375, trainingPass: 'premium' });
  expect(restoreRecurringIncome({ daily: 0, weeklyLogin: 0, monthly: 500, arenaWeekly: 0, trainingPass: 'off' }))
    .toMatchObject({ daily: 0, weeklyLogin: 0, monthly: 500, arenaWeekly: 0, trainingPass: 'off' });
  expect(restoreRecurringIncome({ weeklyLogin: 100, trainingPass: 'standard', passProgressCarats: 0 }).passProgressCarats).toBe(0);
  const rows = recurringIncome('2026-12-09T12:30', '2026-12-23T23:00', DEFAULT_RECURRING_INCOME);
  expect(rows.filter(row => row.name === '常规登录').map(row => [row.at, row.resources.carats])).toEqual([
    ['2026-12-16T12:30:00', 100], ['2026-12-23T12:30:00', 100],
  ]);
  expect(rows.find(row => row.name === '每日任务')?.resources.carats).toBe(75);
});

test('团队竞技场周一入账，高级通行证月初记购买宝石、月末记进度与抽卡券', () => {
  const from = '2027-01-31T12:00';
  const to = '2027-02-28T23:59:59';
  const amounts = { ...DEFAULT_RECURRING_INCOME, daily: 0, weeklyLogin: 0 };
  const entries = recurringIncome(from, to, amounts);
  expect(entries.filter(row => row.id.startsWith('arena-')).map(row => [row.at, row.resources.carats])).toEqual([
    ['2027-02-01T05:00', 375], ['2027-02-08T05:00', 375], ['2027-02-15T05:00', 375], ['2027-02-22T05:00', 375],
  ]);
  expect(entries.find(row => row.id === 'pass-purchase-2027-02-01')).toMatchObject({
    at: '2027-02-01T12:00', resources: { carats: 350 },
  });
  expect(entries.find(row => row.id === 'pass-progress-2027-02-28')).toMatchObject({
    at: '2027-02-28T23:59', resources: { carats: 1850, character: 4, support: 4 },
  });
  const target = [{ ...banners[0]!, open: '2027-02-01T12:00', close: to }];
  const [preview] = calculateCarats(from, wallet, target, {}, entries, [], true);
  expect(preview!.open?.carats).toBe(wallet.carats + 2575);
  expect(preview!.close).toEqual({ carats: wallet.carats + 5550, character: wallet.character + 8, support: wallet.support + 8 });
  expect(calculateCarats(from, wallet, target, {}, entries, [], false)[0]?.close).toEqual(wallet);

  const standard = recurringIncome(from, to, { ...amounts, arenaWeekly: 0, trainingPass: 'standard', passProgressCarats: 450 });
  expect(standard.map(row => row.resources)).toEqual([
    { carats: 450, character: 2, support: 2 }, { carats: 450, character: 2, support: 2 },
  ]);
  expect(recurringIncome(from, to, { ...amounts, arenaWeekly: 0, trainingPass: 'off' })).toEqual([]);
});

test('顺序奖励跟随目标池档期，手填时间优先，日期未定时只纳入参考列', () => {
  const meal = FIXED_INCOME.find(row => row.id === 'jp-vivlos-story')!;
  const shifted = TARGET_BANNERS.map(banner => banner.id === 'vivlos-speed'
    ? { ...banner, open: '2027-03-13T12:00', close: '2027-03-24T12:00' }
    : banner);
  const project = (item: Income, estimates: boolean) => calculateCarats(start, wallet, shifted, {}, [item], [], estimates);
  const vivlos = project(meal, true).find(row => row.id === 'vivlos-speed')!;
  expect(vivlos.open?.carats).toBe(wallet.carats);
  expect(vivlos.close).toEqual({ carats: wallet.carats + 2550, character: 12, support: 7 });
  expect(project(meal, false).find(row => row.id === 'vivlos-speed')?.close?.carats).toBe(wallet.carats);
  expect(project({ ...meal, at: '2027-03-26T12:00' }, true).find(row => row.id === 'vivlos-speed')?.close?.carats).toBe(wallet.carats);
});

test('国服周年登录逐日发放，余额快照前的份额不再加到目标池', () => {
  const anniversary = FIXED_INCOME.filter(row => row.loginPerDay || row.id === 'jp-anniversary-gift');
  const empty = { carats: 0, character: 0, support: 0 };
  const project = (from: string, claimed: string[] = []) =>
    calculateCarats(from, empty, TARGET_BANNERS.slice(0, 2), {}, anniversary, claimed, false);
  const [uaf, tenSelect] = project('2026-12-14T12:00');
  expect(uaf!.open?.carats).toBe(4500);
  expect(uaf!.close?.carats).toBe(9450);
  expect(tenSelect!.open?.carats).toBe(6750);
  expect(tenSelect!.close?.carats).toBe(8700);
  expect(project('2026-12-14T12:00', ['tw-anniversary-prelogin'])[0]!.open?.carats).toBe(3300);
  expect(project('2026-12-12T12:00')[0]!.close?.carats).toBe(9750);
});

test('新增活动按公告日期或卡池相对顺序入账，待填写奖励不会产生空账目', () => {
  const events = Object.values(EXTRA_ACTIVITY_GROUPS).flat();
  const selected = events.filter(row => ['cn-uaf-trainer-exam', 'tw-carnival-202602', 'cn-g1-202612-gift'].includes(row.id));
  const project = (entries: Income[], includeEstimates: boolean, claimed: string[] = []) =>
    calculateCarats('2026-12-14T12:00', wallet, TARGET_BANNERS, {}, entries, claimed, includeEstimates);
  expect(new Set(events.map(row => row.id)).size).toBe(events.length);
  expect(events.every(row => row.source && (!row.byPool || TARGET_BANNERS.some(banner => banner.id === row.byPool?.bannerId)))).toBe(true);
  expect(project(selected, false)[0]!.income).toEqual([]);
  const preview = project(selected, true);
  expect(preview[0]!.open).toEqual(wallet);
  expect(preview[0]!.income.map(row => row.id)).toEqual(['cn-uaf-trainer-exam']);
  expect(preview[0]!.close?.carats).toBe(wallet.carats + 450);
  expect(project(selected, true, ['cn-uaf-trainer-exam'])[0]!.close).toEqual(wallet);
  expect(preview.find(row => row.id === 'halloween-mayano')?.close?.carats).toBe(wallet.carats + 450);
  expect(preview.find(row => row.id === 'mecha-shakur')?.open)
    .toEqual({ carats: wallet.carats + 1450, character: 13, support: 8 });
  const gift = selected.find(row => row.id === 'cn-g1-202612-gift')!;
  expect(project([{ ...gift, resources: { carats: 300 } }], true)[0]!.open?.carats).toBe(wallet.carats + 300);
});

test('按繁中服顺序结算大赛，手填比赛日期可覆盖默认顺序', () => {
  const race = RACE_EVENTS.find(event => event.id === 'cm-tokyo')!;
  const rows = raceIncome(race, { ...DEFAULT_RACE_PLAN, r1Entries: 1 });
  expect(rows.map(row => row.byPool?.bannerId)).toEqual(['harvest', 'harvest', 'harvest']);
  const project = (entries: Income[]) => calculateCarats(start, wallet, TARGET_BANNERS, {}, entries, [], true);
  expect(project(rows).find(row => row.id === 'vivlos-speed')?.close?.carats).toBe(wallet.carats);
  expect(project(rows).find(row => row.id === 'harvest')?.open?.carats).toBe(wallet.carats + 3140);
  const manual = raceIncome(race, { ...DEFAULT_RACE_PLAN, at: '2027-03-19T12:00' });
  expect(project(manual).find(row => row.id === 'vivlos-speed')?.open?.carats).toBe(wallet.carats + 3420);
});

test('冠军集会按轮次和决赛分别入账，LOH 累加已达到段位', () => {
  const cm = raceIncome(RACE_EVENTS[0]!, { ...DEFAULT_RACE_PLAN, league: 'graded', r1Entries: 2, r1Wins: 5, r2Entries: 0 });
  expect(cm.map(row => [row.at, row.resources])).toEqual([
    ['2026-12-19T12:00', { carats: 100 }],
    ['2026-12-22T12:00', { carats: 2500, character: 5, support: 5 }],
  ]);
  const loh = raceIncome(RACE_EVENTS.find(event => event.type === 'loh')!, { ...DEFAULT_RACE_PLAN, lohBonus: true });
  expect(loh[0]!.resources).toEqual({ carats: 3550, character: 2, support: 2 });
});

test('大赛默认按分级 A 组第一名计 3420 萝卜，LOH 默认 32000 分', () => {
  expect(DEFAULT_RACE_PLAN).toMatchObject({
    league: 'graded', r1Entries: 8, r1Wins: 4, second: 'A', r2Entries: 8, r2Wins: 4, final: 'A', rank: 1, points: 32000,
  });
  expect(raceIncome(RACE_EVENTS[0]!, DEFAULT_RACE_PLAN).map(row => row.resources.carats)).toEqual([320, 600, 2500]);
  const loh = raceIncome(RACE_EVENTS.find(event => event.type === 'loh')!, DEFAULT_RACE_PLAN);
  expect(loh[0]!.resources).toEqual({ carats: 3390, character: 2, support: 2 });
});

test('萝卜计算器显示带横幅的目标、独立常规收入和含参考估算的余额', () => {
  const html = renderToStaticMarkup(<CaratPlanner />);
  for (const name of ['黄金巨匠', '第一红宝石', '维普露斯', '醒目飞鹰', '爱如往昔', '西野花', '秋川理事长', '贵妇人',
    '每日任务', '常规登录（每周）', '训练通行证', '每月购买高级', '6 阶保级参考 375', '含参考估算',
    '两井 · 400 抽', '国服送 120 抽', '3 周年庆典十选二 · 目白麦昆、万籁争鸣', '大地与我们的合奏']) {
    expect(html).toContain(name);
  }
  expect(html.match(/class="carat-banner-image"/g)).toHaveLength(15);
  expect(html).not.toContain('已确认及自填');
  expect(TARGET_BANNERS.find(banner => banner.id === 'gentildonna')?.pool).toBe('character');
  expect(TARGET_BANNERS.find(banner => banner.id === 'gentildonna')?.open).toBe(TARGET_BANNERS.find(banner => banner.id === 'still-speed')?.open);
  const budgets = Object.fromEntries(['harvest', 'still-speed', 'gentildonna'].map(id => [id, { ...EMPTY_BUDGET, mode: 'spark' as const }]));
  const projected = calculateCarats(start, wallet, TARGET_BANNERS, budgets, [], [], true);
  expect(projected.find(row => row.id === 'harvest')?.spend?.free).toBe(80);
  expect(projected.find(row => row.id === 'still-speed')?.spend?.free).toBe(100);
  expect(projected.find(row => row.id === 'gentildonna')?.spend?.free).toBe(0);
});

test('后续卡池按首发顺序开放，同期马娘池与协助卡池独立结算', () => {
  const ids = ['summer-tarumae-flash', 'halloween-mayano', 'mecha-shakur', 'rudolf-wisdom',
    'orfevre', 'almond-eye-speed', 'parade-rickey-falcon'];
  const targets = TARGET_BANNERS.filter(banner => ids.includes(banner.id));
  expect(targets.map(banner => banner.id)).toEqual(ids);
  expect(targets.map(banner => banner.open)).toEqual(targets.map(banner => banner.open).sort());
  expect(targets.map(banner => banner.pool)).toEqual(['character', 'character', 'support', 'support', 'character', 'support', 'character']);
  expect(targets[0]?.open).toBe(TARGET_BANNERS.find(banner => banner.id === 'falcon-speed')?.open);
  expect(targets[4]?.open).toBe(targets[5]?.open);
  expect(targets.every(banner => banner.image && banner.source)).toBe(true);

  const budgets = Object.fromEntries(ids.map(id => [id, { ...EMPTY_BUDGET, mode: 'spark' as const }]));
  const projections = calculateCarats(start, wallet, TARGET_BANNERS, budgets, FIXED_INCOME, [], true);
  expect(targets.map(banner => projections.find(row => row.id === banner.id)?.spend?.free)).toEqual([0, 0, 80, 100, 0, 120, 0]);
  const byId = (id: string) => projections.find(row => row.id === id)!;
  expect(byId('orfevre').spend?.pool).toBe('character');
  expect(byId('almond-eye-speed').spend?.pool).toBe('support');
  expect(byId('halloween-mayano').income.some(row => row.id === 'tw-mecha-launch')).toBe(false);
  expect(byId('mecha-shakur').income.some(row => row.id === 'tw-mecha-launch')).toBe(true);
  expect(byId('orfevre').income.some(row => row.id === 'tw-fourth-anniversary-gift')).toBe(true);
  expect(byId('parade-rickey-falcon').income.some(row => row.id === 'tw-parade-story')).toBe(true);
});

test('目标池只启用各自公告适用的免费招募', () => {
  const free = Object.fromEntries(TARGET_BANNERS.flatMap(banner => {
    const campaign = banner.referenceFree;
    return campaign ? [[banner.id, campaign.dailyPulls * campaign.days]] : [];
  }));
  expect(free).toEqual({
    uaf: 120, harvest: 80, 'still-speed': 100, 'mecha-shakur': 80, 'rudolf-wisdom': 100, 'almond-eye-speed': 120,
  });
});
