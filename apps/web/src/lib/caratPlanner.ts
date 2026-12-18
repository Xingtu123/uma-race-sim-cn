export type Pool = 'character' | 'support';
export type Resource = 'carats' | Pool;
export type Timing = 'open' | 'close' | 'custom';
export type BudgetMode = 'skip' | 'carats' | 'pulls' | 'spark' | 'two-sparks';
export type Resources = Record<Resource, number>;

export interface Banner {
  id: string;
  name: string;
  pool: Pool;
  open: string;
  close: string;
  estimated?: boolean;
  source?: string;
  subtitle?: string;
  image?: { src: string; source: string };
  pullPrice?: number;
  sparkPulls?: number;
  referenceFree?: {
    dailyPulls: number;
    days: number;
    source: string;
    confirmedPeriod?: { open: string; close: string };
  };
}

export interface Budget {
  mode: BudgetMode;
  amount: number;
  timing: Timing;
  at: string;
  freePulls: number;
  freeAt: string;
  useReferenceFree?: boolean;
}

export const EMPTY_BUDGET: Budget = { mode: 'skip', amount: 0, timing: 'close', at: '', freePulls: 0, freeAt: '' };

export interface Income {
  id: string;
  name: string;
  at: string;
  expires?: string;
  byPool?: { bannerId: string; timing: 'open' | 'close'; label: string };
  resources: Partial<Resources>;
  estimated?: boolean;
  source?: string;
  rewardSource?: string;
  note?: string;
  loginPerDay?: number;
}

export const quantity = (value: unknown): number => typeof value === 'number' && Number.isFinite(value)
  ? Math.min(10_000_000, Math.max(0, Math.floor(value)))
  : 0;

// 输入和账本均使用北京时间，避开浏览器所在地时区和夏令时。
export function cnTime(value: string): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)) return NaN;
  return Date.parse(value + '+08:00');
}

export function cnNow(): string {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 16);
}

export interface RecurringIncome {
  daily: number;
  weeklyLogin: number;
  monthly: number;
  arenaWeekly: number;
  trainingPass: 'premium' | 'standard' | 'off';
  passProgressCarats?: number;
}

// 简中服公告确认段位奖励调高，周额参考同日调整后的 6 阶保级档。
export const ARENA_WEEKLY_REFERENCE = 375;
export const PREMIUM_PASS_PURCHASE = 350;
// 进度奖励参考日服历史通行证满档，付费档包含普通档的进度奖励。
export const TRAINING_PASS_PROGRESS: Record<RecurringIncome['trainingPass'], Resources> = {
  premium: { carats: 1850, character: 4, support: 4 },
  standard: { carats: 500, character: 2, support: 2 },
  off: { carats: 0, character: 0, support: 0 },
};

export const DEFAULT_RECURRING_INCOME: RecurringIncome = {
  daily: 75, weeklyLogin: 100, monthly: 0, arenaWeekly: ARENA_WEEKLY_REFERENCE, trainingPass: 'premium',
};

export function restoreRecurringIncome(saved?: Partial<RecurringIncome>): RecurringIncome {
  return {
    daily: typeof saved?.weeklyLogin === 'number' ? quantity(saved.daily ?? DEFAULT_RECURRING_INCOME.daily) : DEFAULT_RECURRING_INCOME.daily,
    weeklyLogin: quantity(saved?.weeklyLogin ?? DEFAULT_RECURRING_INCOME.weeklyLogin),
    monthly: quantity(saved?.monthly ?? DEFAULT_RECURRING_INCOME.monthly),
    arenaWeekly: quantity(saved?.arenaWeekly ?? DEFAULT_RECURRING_INCOME.arenaWeekly),
    trainingPass: saved?.trainingPass === 'off' || saved?.trainingPass === 'standard' ? saved.trainingPass : 'premium',
    passProgressCarats: typeof saved?.passProgressCarats === 'number' ? quantity(saved.passProgressCarats) : undefined,
  };
}

export function recurringIncome(start: string, end: string, amounts: RecurringIncome): Income[] {
  const day = 86_400_000;
  const startDay = cnTime(start.slice(0, 10) + 'T05:00');
  const endDay = cnTime(end.slice(0, 10) + 'T23:59');
  const entries: Income[] = [];
  const pass = TRAINING_PASS_PROGRESS[amounts.trainingPass];
  for (let at = startDay; at <= endDay && at < startDay + 366 * 5 * day; at += day) {
    const calendar = new Date(at + 8 * 3_600_000);
    const date = calendar.toISOString().slice(0, 10);
    const add = (key: string, name: string, due: string, resources: Partial<Resources>, estimated = false) => {
      if (Object.values(resources).some(value => value > 0)) {
        entries.push({ id: `${key}-${date}`, name, at: date + due, resources, estimated });
      }
    };
    add('daily', '每日任务', 'T05:00', { carats: quantity(amounts.daily) });
    if (calendar.getUTCDay() === 1) {
      add('arena', '团队竞技场周结算', 'T05:00', { carats: quantity(amounts.arenaWeekly) }, true);
    }
    if (calendar.getUTCDate() === 1) {
      add('monthly', '社团月结算', 'T12:00', { carats: quantity(amounts.monthly) });
      if (amounts.trainingPass === 'premium') {
        add('pass-purchase', '高级通行证购买赠送', 'T12:00', { carats: PREMIUM_PASS_PURCHASE }, true);
      }
    }
    const nextDate = new Date(calendar.getTime() + day);
    if (amounts.trainingPass !== 'off' && nextDate.getUTCDate() === 1) {
      add('pass-progress', '训练通行证进度奖励', 'T23:59',
        { ...pass, carats: quantity(amounts.passProgressCarats ?? pass.carats) }, true);
    }
  }
  const week = 7 * day;
  const startTime = cnTime(start);
  const weeklyLogin = quantity(amounts.weeklyLogin);
  for (let at = startTime + week; weeklyLogin && at <= endDay && at < startTime + 366 * 5 * day; at += week) {
    const timestamp = new Date(at + 8 * 3_600_000).toISOString().slice(0, 19);
    entries.push({ id: `weeklyLogin-${timestamp}`, name: '常规登录', at: timestamp, resources: { carats: weeklyLogin } });
  }
  return entries;
}

function budgetTime(banner: Banner, budget: Budget): number {
  return cnTime(budget.timing === 'custom' ? budget.at : banner[budget.timing]);
}

function availableFreePulls(banner: Banner, budget: Budget, time: number, includeEstimates: boolean): number {
  const open = cnTime(banner.open);
  const freeAt = cnTime(budget.freeAt);
  const manual = quantity(budget.freePulls);
  if (includeEstimates && manual > 0 && freeAt >= open && freeAt <= time) return manual;
  const reference = banner.referenceFree;
  if (!reference || budget.useReferenceFree === false || (!includeEstimates && !reference.confirmedPeriod)) return 0;
  const first = reference.confirmedPeriod ? Math.max(open, cnTime(reference.confirmedPeriod.open)) : open;
  const availableThrough = reference.confirmedPeriod ? Math.min(time, cnTime(reference.confirmedPeriod.close)) : time;
  if (availableThrough < first) return 0;
  const day = 86_400_000;
  const date = new Date(first + 8 * 3_600_000).toISOString().slice(0, 10);
  const firstDayReset = cnTime(date + 'T05:00');
  const nextReset = first < firstDayReset ? firstDayReset : firstDayReset + day;
  const days = availableThrough < nextReset ? 1 : 2 + Math.floor((availableThrough - nextReset) / day);
  return Math.min(days, reference.days) * reference.dailyPulls;
}

export function calculateCarats(
  start: string, wallet: Resources, banners: readonly Banner[], budgets: Readonly<Record<string, Budget>>,
  income: readonly Income[], claimed: readonly string[], includeEstimates: boolean,
) {
  const startTime = cnTime(start);
  const availableIncome = income.flatMap(item => {
    if (claimed.includes(item.id) || (item.estimated && !includeEstimates)) return [];
    if (!Object.values(item.resources).some(value => quantity(value) > 0)) return [];
    const anchor = item.byPool && banners.find(banner => banner.id === item.byPool?.bannerId);
    const date = item.at || (anchor && item.byPool ? anchor[item.byPool.timing] : '');
    const at = cnTime(date);
    const expires = item.expires ? cnTime(item.expires) : Infinity;
    if (!Number.isFinite(at) || expires < Math.max(at, startTime)) return [];
    if (item.loginPerDay && item.loginPerDay > 0) {
      const daily = item.loginPerDay;
      const total = quantity(item.resources.carats);
      const day = 86_400_000;
      const reset = cnTime(date.slice(0, 10) + 'T05:00');
      const nextReset = at < reset ? reset : reset + day;
      const firstFuture = at > startTime ? 0 : Math.max(1, 2 + Math.floor((startTime - nextReset) / day));
      const installments: (Income & { time: number })[] = [];
      for (let i = firstFuture; i * daily < total; i++) {
        const time = i === 0 ? at : nextReset + (i - 1) * day;
        if (time > expires) break;
        installments.push({ ...item, at: new Date(time + 8 * 3_600_000).toISOString().slice(0, 16),
          time, resources: { carats: Math.min(daily, total - i * daily) } });
      }
      return installments;
    }
    if (at <= startTime && !item.expires) return [];
    return [{ ...item, time: Math.max(at, startTime) }];
  });
  const spendOrder = banners.flatMap(banner => {
    const budget = budgets[banner.id] ?? EMPTY_BUDGET;
    const time = budgetTime(banner, budget);
    if (budget.mode === 'skip' || !(time >= startTime && time >= cnTime(banner.open) && time <= cnTime(banner.close))) return [];
    return [{ banner, budget, time }];
  }).sort((a, b) => a.time - b.time || a.banner.id.localeCompare(b.banner.id));

  const spends: {
    id: string; pool: Pool; time: number; carats: number; tickets: number; free: number; freeCarats: number; before: number; after: number;
  }[] = [];
  function balance(time: number, skip?: string): Resources {
    const totals = { carats: quantity(wallet.carats), character: quantity(wallet.character), support: quantity(wallet.support) };
    for (const item of availableIncome) {
      if (item.time > time) continue;
      for (const key of ['carats', 'character', 'support'] as const) totals[key] += quantity(item.resources[key]);
    }
    for (const spend of spends) {
      if (spend.time > time || spend.id === skip) continue;
      totals.carats -= spend.carats;
      totals[spend.pool] -= spend.tickets;
    }
    return totals;
  }

  for (const { banner, budget, time } of spendOrder) {
    const before = balance(time);
    const pullPrice = banner.pullPrice || 150;
    const sparkPulls = banner.sparkPulls ?? 200;
    const amount = quantity(budget.amount);
    let pulls = amount;
    if (budget.mode === 'spark') pulls = sparkPulls;
    if (budget.mode === 'two-sparks') pulls = 2 * sparkPulls;
    if (budget.mode === 'carats') pulls = Math.floor(amount / pullPrice);
    const free = Math.min(pulls, availableFreePulls(banner, budget, time, includeEstimates));
    const freeCarats = free * pullPrice;
    const tickets = budget.mode === 'carats' ? 0 : Math.min(pulls - free, before[banner.pool]);
    const beforeDiscount = budget.mode === 'carats' ? amount : pulls * pullPrice;
    const carats = beforeDiscount - freeCarats - tickets * pullPrice;
    spends.push({ id: banner.id, pool: banner.pool, time, carats, tickets, free, freeCarats, before: before.carats, after: before.carats - carats });
  }

  return banners.map(banner => {
    const open = cnTime(banner.open);
    const close = cnTime(banner.close);
    const spend = spends.find(item => item.id === banner.id);
    const milestone = (time: number) => Number.isFinite(time) && time >= startTime ? balance(time, banner.id) : null;
    return {
      id: banner.id, open: milestone(open), close: milestone(close), spend,
      income: availableIncome.filter(entry => entry.time <= close).sort((a, b) => a.time - b.time),
      earlierSpends: spends.filter(entry => entry.id !== banner.id && entry.time <= close),
    };
  });
}
