export type Pool = 'character' | 'support';
export type Resource = 'carats' | Pool;
export type Timing = 'open' | 'close' | 'custom';
export type BudgetMode = 'skip' | 'carats' | 'pulls' | 'spark';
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
  art?: string[];
  pullPrice?: number;
  sparkPulls?: number;
  referenceFree?: { dailyPulls: number; days: number; source: string };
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
  resources: Partial<Resources>;
  estimated?: boolean;
  source?: string;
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
  weekly: number;
  monthly: number;
}

export function recurringIncome(start: string, end: string, amounts: RecurringIncome): Income[] {
  const day = 86_400_000;
  const startDay = cnTime(start.slice(0, 10) + 'T05:00');
  const endDay = cnTime(end.slice(0, 10) + 'T23:59');
  const entries: Income[] = [];
  for (let at = startDay; at <= endDay && at < startDay + 366 * 5 * day; at += day) {
    const calendar = new Date(at + 8 * 3_600_000);
    const date = calendar.toISOString().slice(0, 10);
    const add = (key: keyof RecurringIncome, name: string, due: string) => {
      const carats = quantity(amounts[key]);
      if (carats) entries.push({ id: `${key}-${date}`, name, at: date + due, resources: { carats } });
    };
    add('daily', '日常与常规登录', 'T05:00');
    if (calendar.getUTCDay() === 1) add('weekly', '团队竞技场周结算', 'T05:00');
    if (calendar.getUTCDate() === 1) add('monthly', '社团月结算', 'T12:00');
  }
  return entries;
}

function budgetTime(banner: Banner, budget: Budget): number {
  return cnTime(budget.timing === 'custom' ? budget.at : banner[budget.timing]);
}

function availableFreePulls(banner: Banner, budget: Budget, time: number): number {
  const open = cnTime(banner.open);
  const freeAt = cnTime(budget.freeAt);
  if (quantity(budget.freePulls) > 0) return freeAt >= open && freeAt <= time ? quantity(budget.freePulls) : 0;
  const reference = banner.referenceFree;
  if (!reference || budget.useReferenceFree === false) return 0;
  const day = 86_400_000;
  const firstDayReset = cnTime(banner.open.slice(0, 10) + 'T05:00');
  const nextReset = open < firstDayReset ? firstDayReset : firstDayReset + day;
  const days = time < nextReset ? 1 : 2 + Math.floor((time - nextReset) / day);
  return Math.min(days, reference.days) * reference.dailyPulls;
}

export function calculateCarats(
  start: string, wallet: Resources, banners: readonly Banner[], budgets: Readonly<Record<string, Budget>>,
  income: readonly Income[], claimed: readonly string[], includeEstimates: boolean,
) {
  const startTime = cnTime(start);
  const availableIncome = income.flatMap(item => {
    if (claimed.includes(item.id) || (item.estimated && !includeEstimates)) return [];
    const at = cnTime(item.at);
    const expires = item.expires ? cnTime(item.expires) : Infinity;
    if (!Number.isFinite(at) || expires < Math.max(at, startTime)) return [];
    if (at <= startTime && !item.expires) return [];
    return [{ ...item, time: Math.max(at, startTime) }];
  });
  const spendOrder = banners.flatMap(banner => {
    const budget = budgets[banner.id] ?? EMPTY_BUDGET;
    const time = budgetTime(banner, budget);
    if (budget.mode === 'skip' || !(time >= startTime && time >= cnTime(banner.open) && time <= cnTime(banner.close))) return [];
    return [{ banner, budget, time }];
  }).sort((a, b) => a.time - b.time || a.banner.id.localeCompare(b.banner.id));

  const spends: { id: string; pool: Pool; time: number; carats: number; tickets: number; free: number; before: number; after: number }[] = [];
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
    const pulls = budget.mode === 'spark' ? banner.sparkPulls ?? 200 : quantity(budget.amount);
    const free = budget.mode !== 'carats' && includeEstimates ? Math.min(pulls, availableFreePulls(banner, budget, time)) : 0;
    const tickets = budget.mode === 'carats' ? 0 : Math.min(pulls - free, before[banner.pool]);
    const carats = budget.mode === 'carats' ? quantity(budget.amount) : (pulls - free - tickets) * (banner.pullPrice ?? 150);
    spends.push({ id: banner.id, pool: banner.pool, time, carats, tickets, free, before: before.carats, after: before.carats - carats });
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
