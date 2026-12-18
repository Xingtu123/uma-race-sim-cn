import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ARENA_WEEKLY_REFERENCE, calculateCarats, cnNow, cnTime, DEFAULT_RECURRING_INCOME, EMPTY_BUDGET,
  PREMIUM_PASS_PURCHASE, quantity, recurringIncome, restoreRecurringIncome, TRAINING_PASS_PROGRESS,
  type Banner, type Budget, type Income, type Pool, type RecurringIncome, type Resources,
} from './lib/caratPlanner';
import {
  ANNIVERSARY_ANCHOR, ARENA_REWARD_REFERENCE, CM_REWARDS, DEFAULT_RACE_PLAN, DRAW_RULES_SOURCE, FIXED_INCOME, LOH_REWARDS,
  RACE_EVENTS, REGULAR_INCOME_SOURCE, SCHEDULE_SOURCE, TARGET_BANNERS, TRAINING_PASS_REWARD_REFERENCE, TRAINING_PASS_SOURCE,
  TW_BANNER_ORDER, raceIncome, type RaceIncomeEvent, type RacePlan,
} from './lib/caratCalendar';
import { EXTRA_ACTIVITY_GROUPS } from './lib/caratActivities';
import './carat-planner.css';

const STORAGE = 'uma-race-sim:carat-planner:v1';
const POOL_LABEL: Record<Pool, string> = { character: '马娘池', support: '协助卡池' };
const NUMBER = new Intl.NumberFormat('zh-CN');
const format = (n: number | undefined) => n === undefined ? '—' : NUMBER.format(n);
const displayDate = (value: string) => value.replace('T', ' ').slice(0, 16) || '待填写';
const resourceKeys = ['carats', 'character', 'support'] as const;
const resourceLabel: Record<keyof Resources, string> = { carats: '萝卜', character: '马娘券', support: '协助卡券' };
const activityGroups = {
  '登录与周年礼物': FIXED_INCOME.filter(entry => !entry.id.endsWith('-story')),
  '剧情活动': FIXED_INCOME.filter(entry => entry.id.endsWith('-story')),
  ...EXTRA_ACTIVITY_GROUPS,
};
const activities = Object.values(activityGroups).flat();

function activityWithEdit(entry: Income, edit: Planner['rewardEdits'][string] | undefined): Income {
  if (!edit) return entry;
  const at = edit.at || entry.at;
  const manual = !Object.values(entry.resources).some(Boolean) && at && Object.values(edit.resources).some(Boolean);
  return { ...entry, ...edit, at, estimated: manual ? false : entry.estimated };
}

function describeRewards(resources: Income['resources']) {
  return resourceKeys.filter(key => resources[key]).map(key => `${format(resources[key])} ${resourceLabel[key]}`).join(' · ');
}

interface Planner {
  start: string;
  wallet: Resources;
  recurring: RecurringIncome;
  budgets: Record<string, Budget>;
  schedule: Record<string, Pick<Banner, 'open' | 'close'>>;
  customBanners: Banner[];
  income: Income[];
  rewardEdits: Record<string, Pick<Income, 'at' | 'resources'>>;
  races: Record<string, RacePlan>;
  claimed: string[];
}

const newPlan = (): Planner => ({
  start: cnNow(), wallet: { carats: 0, character: 0, support: 0 }, recurring: { ...DEFAULT_RECURRING_INCOME },
  budgets: {}, schedule: {}, customBanners: [], income: [], rewardEdits: {}, races: {}, claimed: [],
});

function readPlan(): Planner {
  const initial = newPlan();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as Partial<Planner> | null;
    if (!saved || typeof saved !== 'object') return initial;
    const plan = { ...initial, ...saved, start: saved.start || initial.start, recurring: restoreRecurringIncome(saved.recurring) };
    const announcedUaf = TARGET_BANNERS.find(banner => banner.id === 'uaf')!;
    const oldUafSchedule = plan.schedule.uaf;
    const usesOldOpen = oldUafSchedule?.open?.slice(0, 16) === '2027-01-08T12:00';
    const usesOldClose = oldUafSchedule?.close?.slice(0, 16) === '2027-01-22T11:59';
    if (oldUafSchedule && (usesOldOpen || usesOldClose)) {
      plan.schedule.uaf = {
        open: usesOldOpen ? announcedUaf.open : oldUafSchedule.open,
        close: usesOldClose ? announcedUaf.close : oldUafSchedule.close,
      };
    }
    const uafBudget = plan.budgets.uaf;
    if (uafBudget?.timing === 'custom' && uafBudget.at?.slice(0, 16) === '2027-01-22T11:59') {
      plan.budgets.uaf = { ...uafBudget, at: announcedUaf.close };
    }
    if (typeof saved.recurring?.weeklyLogin !== 'number') {
      // The old plan saved the default date even when only the amount was edited.
      const formerDates: Record<string, string> = {
        'cn-holiday-story': '2026-12-23T11:59', 'jp-anniversary-gift': '2027-01-08T12:00',
        'jp-anniversary-login': '2027-02-03T04:59', 'jp-ruby-story': '2027-02-12T11:59',
        'jp-may-story': '2027-03-08T11:59', 'jp-vivlos-story': '2027-03-30T11:59', 'jp-falcon-story': '2027-05-14T11:59',
      };
      for (const [id, date] of Object.entries(formerDates)) {
        if (plan.rewardEdits[id]?.at === date) plan.rewardEdits[id] = { ...plan.rewardEdits[id]!, at: '' };
      }
      const combined = plan.rewardEdits['jp-anniversary-login'];
      if (combined) {
        const first = Math.min(3000, quantity(combined.resources.carats));
        plan.rewardEdits['tw-anniversary-main-login'] = { at: combined.at, resources: { carats: first } };
        plan.rewardEdits['jp-anniversary-login'] = {
          at: combined.at, resources: { ...combined.resources, carats: quantity(combined.resources.carats) - first },
        };
      }
      if (plan.claimed.includes('jp-anniversary-login')) plan.claimed = [...plan.claimed, 'tw-anniversary-main-login'];
    }
    return plan;
  } catch {
    return initial;
  }
}

function Source({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children} ↗</a>;
}

function Amount({ label, value, onChange, max = 10_000_000 }: {
  label: string; value: number; onChange: (n: number) => void; max?: number;
}) {
  return <label>{label}<input type="number" min={0} max={max} step={1} value={value || ''}
    placeholder="0" onChange={event => onChange(Math.min(max, quantity(event.currentTarget.valueAsNumber)))} /></label>;
}

function DateInput({ label, value, onChange }: { label: string; value: string; onChange: (date: string) => void }) {
  return <label>{label}<input type="datetime-local" step={1} value={value} onChange={event => onChange(event.currentTarget.value)} /></label>;
}

function RewardRow({ entry, claimed, onClaim, onChange, onRemove }: {
  entry: Income; claimed?: boolean; onClaim?: (claimed: boolean) => void;
  onChange: (patch: Partial<Income>) => void; onRemove?: () => void;
}) {
  return <details className="carat-reward">
    <summary><span>{entry.name || '自定义收入'}<small>{entry.estimated && describeRewards(entry.resources) ? ' 参考' : ''}{claimed ? ' · 已计入余额 / 跳过' : ''}</small></span>
      <span>{describeRewards(entry.resources) || '待填写'}</span></summary>
    <div className="carat-fields">
      {onRemove && <label>收入名称<input value={entry.name} onChange={event => onChange({ name: event.currentTarget.value })} /></label>}
      <DateInput label={entry.loginPerDay ? '首日发放时间' : entry.byPool ? '手动指定到账时间' : '预计到账'} value={entry.at} onChange={at => onChange({ at })} />
      {(entry.loginPerDay ? ['carats'] as const : resourceKeys).map(key => <Amount key={key} label={resourceLabel[key]} value={entry.resources[key] ?? 0}
        onChange={value => onChange({ resources: { ...entry.resources, [key]: value } })} />)}
      {onClaim && <label className="carat-check"><input type="checkbox" checked={claimed}
        onChange={event => onClaim(event.currentTarget.checked)} /> 已计入余额 / 跳过</label>}
      {onRemove && <label className="carat-check"><input type="checkbox" checked={entry.estimated ?? false}
        onChange={event => onChange({ estimated: event.currentTarget.checked })} /> 作为参考估算</label>}
    </div>
    {entry.byPool && <p className="carat-note">{entry.at ? '按手动时间入账，清空后恢复相对顺序。' : entry.byPool.label}</p>}
    {entry.loginPerDay && <p className="carat-note">首次发放后按每天 05:00 入账，每日 {entry.loginPerDay} 萝卜。余额记录日之前已发放的份额视作已包含在当前持有。</p>}
    {entry.note && <p className="carat-note">{entry.note}</p>}
    <div className="carat-links">
      {entry.source && <Source href={entry.source}>活动资料</Source>}
      {entry.rewardSource && <Source href={entry.rewardSource}>奖励数量参考</Source>}
    </div>
    {entry.expires && <small>{entry.loginPerDay ? '登录活动截止' : '领取期限'} {displayDate(entry.expires)}</small>}
    {onRemove && <button type="button" className="carat-text-button" onClick={onRemove}>删除收入</button>}
  </details>;
}

function RaceReward({ event, plan, onChange }: {
  event: RaceIncomeEvent; plan: RacePlan; onChange: (patch: Partial<RacePlan>) => void;
}) {
  const totals = raceIncome(event, plan).reduce((sum, row) => sum + (row.resources.carats ?? 0), 0);
  return <details className="carat-reward">
    <summary><span>{event.name}<small>{plan.at ? ' · 手动日期' : event.dateConfirmed ? ' · 国服档期' : ' · 参考顺序'}</small></span><span>{format(totals)} 萝卜</span></summary>
    <div className="carat-fields">
      <label className="carat-check"><input type="checkbox" checked={plan.include}
        onChange={e => onChange({ include: e.currentTarget.checked })} /> 计入参考估算</label>
      <DateInput label={event.type === 'cm' ? '决赛日' : '段位奖励结算日'} value={plan.at || event.at} onChange={at => onChange({ at })} />
      {event.type === 'cm' ? <>
        <label>联赛<select value={plan.league} onChange={e => onChange({ league: e.currentTarget.value as RacePlan['league'] })}>
          <option value="graded">分级</option><option value="open">公开</option></select></label>
        <Amount label="第 1 轮参赛次数" value={plan.r1Entries} max={8} onChange={r1Entries => onChange({ r1Entries })} />
        <Amount label="第 1 轮每次胜场" value={plan.r1Wins} max={5} onChange={r1Wins => onChange({ r1Wins })} />
        <label>第 2 轮组别<select value={plan.second} onChange={e => onChange({ second: e.currentTarget.value as RacePlan['second'] })}>
          <option>A</option><option>B</option></select></label>
        <Amount label="第 2 轮参赛次数" value={plan.r2Entries} max={8} onChange={r2Entries => onChange({ r2Entries })} />
        <Amount label="第 2 轮每次胜场" value={plan.r2Wins} max={5} onChange={r2Wins => onChange({ r2Wins })} />
        <label>决赛组别<select value={plan.final} onChange={e => onChange({ final: e.currentTarget.value as RacePlan['final'] })}>
          <option value="none">未晋级 / 不参加</option><option value="A">A 组</option><option value="B">B 组</option></select></label>
        {plan.final !== 'none' && <label>决赛名次<select value={plan.rank} onChange={e => onChange({ rank: Number(e.currentTarget.value) })}>
          {[1, 2, 3].map(rank => <option key={rank} value={rank}>第 {rank} 名</option>)}</select></label>}
      </> : <>
        <Amount label="目标 LOH 积分" value={plan.points} max={100000} onChange={points => onChange({ points })} />
        <label className="carat-check"><input type="checkbox" checked={plan.lohBonus} onChange={e => onChange({ lohBonus: e.currentTarget.checked })} /> 含加赛点赞及观赛</label>
      </>}
    </div>
    {event.byPool && !plan.at && <p className="carat-note">{event.byPool.label}</p>}
    <p className="carat-note">{event.type === 'cm' ? '填入决赛日可按轮次分别入账。参赛次数按免费和报名券计算。' : '按历史档位累计段位奖励。'}</p>
    <div className="carat-links"><Source href={event.source}>赛程来源</Source><Source href={event.type === 'cm' ? CM_REWARDS : LOH_REWARDS}>参考奖励表</Source></div>
  </details>;
}

type Projection = ReturnType<typeof calculateCarats>[number];

function Balance({ value }: { value: number | undefined }) {
  return <span className={value !== undefined && value < 0 ? 'carat-shortfall' : undefined}>
    {value !== undefined && value < 0 ? `缺 ${format(-value)}` : format(value)}
  </span>;
}

function BannerCard({ banner, budget, forecast, onBudget, onSchedule, onResetSchedule, onRemove, onEdit }: {
  banner: Banner; budget: Budget; forecast: Projection;
  onBudget: (patch: Partial<Budget>) => void; onSchedule: (patch: Partial<Pick<Banner, 'open' | 'close'>>) => void;
  onResetSchedule?: () => void;
  onRemove?: () => void; onEdit?: (patch: Partial<Banner>) => void;
}) {
  const spend = forecast.spend;
  const freeDraw = banner.referenceFree;
  const freeCount = freeDraw ? freeDraw.days * freeDraw.dailyPulls : 0;
  const freePeriod = freeDraw?.confirmedPeriod;
  const missesFreePeriod = freePeriod && (cnTime(banner.open) > cnTime(freePeriod.close) || cnTime(banner.close) < cnTime(freePeriod.open));
  const sparkPulls = banner.sparkPulls ?? 200;
  const validDates = cnTime(banner.open) <= cnTime(banner.close);
  const customCharge = cnTime(budget.at);
  const invalidCharge = budget.mode !== 'skip' && budget.timing === 'custom' &&
    !(customCharge >= cnTime(banner.open) && customCharge <= cnTime(banner.close));
  const previous = forecast.earlierSpends.reduce((sum, row) => sum + row.carats, 0);
  const itemized = [...forecast.income.reduce((groups, item) => {
    const key = item.source ? item.id : item.name;
    const group = groups.get(key);
    if (group) {
      group.count++;
      for (const type of resourceKeys) group.resources[type] = (group.resources[type] ?? 0) + (item.resources[type] ?? 0);
    } else groups.set(key, { ...item, resources: { ...item.resources }, count: 1 });
    return groups;
  }, new Map<string, Income & { count: number }>()).values()];
  return <article className="carat-banner" data-budget-mode={budget.mode}>
    <div className="carat-banner-heading">
      {banner.image && <a className="carat-banner-image" href={banner.image.source} target="_blank" rel="noreferrer"
        aria-label={`查看${banner.name}的横幅来源`}><img src={banner.image.src} alt="" loading="lazy" /></a>}
      <div><span className="carat-meta">{POOL_LABEL[banner.pool]} <b>{banner.estimated ? '情景排期' : onEdit ? '自定义' : '国服公告'}</b>
        {freeDraw && <b>{freeDraw.confirmedPeriod ? '国服' : '繁中参考 · '}送 {freeCount} 抽</b>}</span>
        <h3>{banner.name || '自定义卡池'}</h3>{banner.subtitle && <p>{banner.subtitle}</p>}</div>
      <div className="carat-window"><time>{displayDate(banner.open)}</time><span>至</span><time>{displayDate(banner.close)}</time></div>
    </div>
    <table className="carat-balances"><thead><tr><th scope="col">萝卜</th><th scope="col">开池可用</th><th scope="col">关池可用</th><th scope="col">计划花费</th><th scope="col">抽后结余</th></tr></thead>
      <tbody>
        <tr><th scope="row">含参考估算</th><td><Balance value={forecast.open?.carats} /></td><td><Balance value={forecast.close?.carats} /></td>
          <td className="carat-planned-cost">{format(spend?.carats ?? (budget.mode === 'skip' ? 0 : undefined))}
            {spend && spend.tickets > 0 && ` 萝卜 + ${format(spend.tickets)} 张${resourceLabel[spend.pool]}`}
            {spend && spend.free > 0 && <small className="carat-free-discount">
              免费 {format(spend.free)} 抽<br />抵 {format(spend.freeCarats)} 萝卜
            </small>}
          </td>
          <td><Balance value={spend?.after ?? (budget.mode === 'skip' ? forecast.close?.carats : undefined)} /></td></tr>
      </tbody>
    </table>
    <div className="carat-fields carat-spend">
      <label>抽卡计划<select value={budget.mode} onChange={e => onBudget({ mode: e.currentTarget.value as Budget['mode'] })}>
        <option value="skip">跳过</option>
        <option value="carats">指定萝卜</option>
        <option value="pulls">指定抽数</option>
        <option value="spark">一井 · {sparkPulls} 抽</option>
        <option value="two-sparks">两井 · {2 * sparkPulls} 抽</option>
      </select></label>
      {(budget.mode === 'carats' || budget.mode === 'pulls') && <Amount label={budget.mode === 'pulls' ? '抽数' : '抵扣前萝卜'}
        value={budget.amount} onChange={amount => onBudget({ amount })} />}
      {budget.mode !== 'skip' && <label>扣款时点<select value={budget.timing}
        onChange={e => onBudget({ timing: e.currentTarget.value as Budget['timing'] })}>
        <option value="open">开池时</option><option value="close">关池前</option><option value="custom">指定时间</option></select></label>}
      {budget.mode !== 'skip' && budget.timing === 'custom' && <DateInput label="抽卡时间" value={budget.at} onChange={at => onBudget({ at })} />}
      {freeDraw?.confirmedPeriod && budget.useReferenceFree === false && <button type="button"
        onClick={() => onBudget({ useReferenceFree: true })}>启用国服免费抽</button>}
    </div>
    {(!validDates || invalidCharge) && <p role="status" className="carat-shortfall">{!validDates ? '请填写有效的开池和关池时间。' : '抽卡时间须在卡池开放期间。'}</p>}
    {missesFreePeriod && <div className="carat-fields carat-spend">
      <small className="carat-shortfall" role="status">当前卡池档期与免费招募期未重叠。</small>
      {onResetSchedule && <button type="button" onClick={onResetSchedule}>恢复公告档期</button>}
    </div>}
    <details className="carat-banner-details" open={onEdit ? true : undefined}>
      <summary>档期、免费抽与账本</summary>
      <div className="carat-fields">
        {onEdit && <>
          <label>卡池名称<input value={banner.name} onChange={e => onEdit({ name: e.currentTarget.value })} /></label>
          <label>卡池类型<select value={banner.pool} onChange={e => onEdit({ pool: e.currentTarget.value as Pool })}>
            <option value="character">马娘池</option><option value="support">协助卡池</option></select></label>
          <Amount label="单抽价格" value={banner.pullPrice ?? 150} onChange={pullPrice => onEdit({ pullPrice: pullPrice || 150 })} />
          <Amount label="一井抽数" value={banner.sparkPulls ?? 200} onChange={sparkPulls => onEdit({ sparkPulls: sparkPulls || 200 })} />
        </>}
        <DateInput label="开池时间" value={banner.open} onChange={open => onSchedule({ open })} />
        <DateInput label="关池时间" value={banner.close} onChange={close => onSchedule({ close })} />
        {onResetSchedule && !missesFreePeriod && <button type="button" onClick={onResetSchedule}>恢复公告档期</button>}
        {freeDraw && <label className="carat-check"><input type="checkbox" checked={budget.useReferenceFree !== false}
          onChange={e => onBudget({ useReferenceFree: e.currentTarget.checked })} /> 计入{freeDraw.confirmedPeriod ? '国服公告' : '繁中服参考'}免费抽</label>}
        <Amount label="手动设置本池免费抽数（覆盖参考）" value={budget.freePulls} onChange={freePulls => onBudget({ freePulls })} />
        {budget.freePulls > 0 && <DateInput label="上述免费抽全部凑齐的时间" value={budget.freeAt} onChange={freeAt => onBudget({ freeAt })} />}
      </div>
      <p className="carat-note">关池可用以未在本池抽卡计算，含同一时点前的其他计划。本截止时间前其他池合计消耗 {format(previous)} 萝卜。
        {forecast.close && ` 可用${resourceLabel[banner.pool]} ${forecast.close[banner.pool]} 张。`}</p>
      {itemized.length > 0 && <ul className="carat-ledger">{itemized.map(item => <li key={item.id}>
        <span>{item.source ? <Source href={item.source}>{item.name}</Source> : item.name}
          <small> · {item.count > 1 ? `${item.count} 次` : item.at ? displayDate(item.at) : item.byPool?.label}{item.estimated ? ' · 参考' : ''}</small></span>
        <span>{resourceKeys.filter(key => item.resources[key]).map(key => `+${format(item.resources[key])} ${resourceLabel[key]}`).join(' · ')}</span>
      </li>)}</ul>}
      {banner.source && <Source href={banner.source}>卡池资料</Source>}
      {freeDraw?.confirmedPeriod && <p className="carat-note">
        免费招募至 {displayDate(freeDraw.confirmedPeriod.close)}，关池预算按活动期内已用完符合条件的免费抽计算。
      </p>}
      {freeDraw && <div className="carat-links"><Source href={freeDraw.source}>
        {freeDraw.confirmedPeriod ? '国服公告' : '繁中服首发'}最多 {freeCount} 免费抽
      </Source></div>}
      {onRemove && <button type="button" className="carat-text-button" onClick={onRemove}>删除自定义卡池</button>}
    </details>
  </article>;
}

export function CaratPlanner(): JSX.Element {
  const [plan, setPlan] = useState(readPlan);
  const [now] = useState(cnNow);
  const start = plan.start || now;
  const pass = TRAINING_PASS_PROGRESS[plan.recurring.trainingPass];
  useEffect(() => {
    try { localStorage.setItem(STORAGE, JSON.stringify(plan)); } catch { /* 隐私模式下可继续试算。 */ }
  }, [plan]);

  const { banners, forecast } = useMemo(() => {
    const banners = [...TARGET_BANNERS, ...plan.customBanners].map(banner => ({ ...banner, ...plan.schedule[banner.id] }))
      .sort((a, b) => (cnTime(a.open) || Infinity) - (cnTime(b.open) || Infinity));
    const end = banners.reduce((latest, banner) => cnTime(banner.close) > cnTime(latest) ? banner.close : latest, start);
    const timeline = [
      ...activities.map(entry => activityWithEdit(entry, plan.rewardEdits[entry.id])),
      ...plan.income,
      ...recurringIncome(start, end, plan.recurring),
      ...RACE_EVENTS.flatMap(event => raceIncome(event, plan.races[event.id] ?? DEFAULT_RACE_PLAN)),
    ];
    return { banners,
      forecast: calculateCarats(start, plan.wallet, banners, plan.budgets, timeline, plan.claimed, true),
    };
  }, [plan, start]);

  const addBanner = () => setPlan(previous => ({ ...previous, customBanners: [...previous.customBanners, {
    id: 'banner-' + Date.now(), name: '自定义卡池', pool: 'support', open: '', close: '',
  }] }));
  const addIncome = () => setPlan(previous => ({ ...previous, income: [...previous.income, {
    id: 'income-' + Date.now(), name: '自定义收入', at: '', resources: { carats: 0 },
  }] }));

  return <div className="carat-page">
    <header className="carat-hero">
      <div><p>闪耀！优俊少女 · 简中服</p><h1>萝卜计算器</h1>
        <p>按卡池计算能攒多少萝卜，试算抽完后还能留下多少。</p></div>
      <button type="button" onClick={() => setPlan(newPlan())}>重置计划</button>
    </header>
    <div className="carat-layout">
      <aside className="carat-settings">
        <section><h2>当前持有</h2><div className="carat-fields">
          <DateInput label="余额记录时间（北京时间）" value={start} onChange={start => setPlan(old => ({ ...old, start: start || now }))} />
          {resourceKeys.map(key => <Amount key={key} label={resourceLabel[key]} value={plan.wallet[key]}
            onChange={value => setPlan(old => ({ ...old, wallet: { ...old.wallet, [key]: value } }))} />)}
        </div></section>
        <section><h2>常规收入</h2><div className="carat-fields">
          {([['daily', '每日任务'], ['weeklyLogin', '常规登录（每周）'], ['monthly', '社团每月'],
            ['arenaWeekly', '竞技场（每周）']] as const).map(([key, label]) =>
            <Amount key={key} label={label} value={plan.recurring[key]}
              onChange={value => setPlan(old => ({ ...old, recurring: { ...old.recurring, [key]: value } }))} />)}
          <label>训练通行证<select value={plan.recurring.trainingPass} onChange={event => {
            const trainingPass = event.currentTarget.value as RecurringIncome['trainingPass'];
            setPlan(old => ({ ...old, recurring: { ...old.recurring, trainingPass, passProgressCarats: undefined } }));
          }}>
            <option value="premium">每月购买高级</option><option value="standard">只领普通奖励</option><option value="off">跳过</option>
          </select></label>
          {plan.recurring.trainingPass !== 'off' && <Amount label="通行证进度萝卜"
            value={plan.recurring.passProgressCarats ?? pass.carats} onChange={passProgressCarats => setPlan(old => ({
              ...old, recurring: { ...old.recurring, passProgressCarats },
            }))} />}
        </div>
          <p className="carat-note">每日任务按 05:00 入账，登录每满 7 天计一次，社团按月初 12:00 入账。</p>
          <p className="carat-note">竞技场按周一 05:00 入账，6 阶保级参考 {ARENA_WEEKLY_REFERENCE} 萝卜，可按实收修改。</p>
          {plan.recurring.trainingPass !== 'off' && <p className="carat-note">
            {plan.recurring.trainingPass === 'premium' && `高级通行证购买赠送 ${PREMIUM_PASS_PURCHASE} 付费萝卜，按月初 12:00 估算。`}
            进度奖励按月末满档估算，另含马娘券和协助卡券各 {pass.character} 张。
          </p>}
          <div className="carat-links"><Source href={REGULAR_INCOME_SOURCE}>国服奖励调整</Source>
            <Source href={ARENA_REWARD_REFERENCE}>段位数额参考</Source>
            <Source href={TRAINING_PASS_SOURCE}>国服通行证公告</Source>
            <Source href={TRAINING_PASS_REWARD_REFERENCE}>进度奖励参考</Source></div>
        </section>
        <section><h2>大赛与 LOH</h2>{RACE_EVENTS.map(event => <RaceReward key={event.id} event={event}
          plan={plan.races[event.id] ?? DEFAULT_RACE_PLAN} onChange={patch => setPlan(old => ({ ...old, races: {
            ...old.races, [event.id]: { ...(old.races[event.id] ?? DEFAULT_RACE_PLAN), ...patch },
          } }))} />)}</section>
        <section><h2>活动与礼物</h2>
          <p className="carat-note">参考估算按能拿满的任务和首胜奖励计算。已领取或不打算完成的项目可跳过，也可直接填写预计实收。</p>
          {Object.entries(activityGroups).map(([label, entries]) => <details className="carat-activity-group" key={label}>
            <summary>{label} <small>{entries.length} 项</small></summary>
            {entries.map(activity => {
              const entry = activityWithEdit(activity, plan.rewardEdits[activity.id]);
              return <RewardRow key={entry.id} entry={entry} claimed={plan.claimed.includes(entry.id)}
                onClaim={claimed => setPlan(old => ({ ...old, claimed: claimed ? [...old.claimed, entry.id] : old.claimed.filter(id => id !== entry.id) }))}
                onChange={patch => setPlan(old => ({ ...old, rewardEdits: {
                  ...old.rewardEdits, [entry.id]: { at: patch.at ?? entry.at, resources: patch.resources ?? entry.resources },
                } }))} />;
            })}
          </details>)}
          {plan.income.map(entry => <RewardRow key={entry.id} entry={entry}
            onChange={patch => setPlan(old => ({ ...old, income: old.income.map(item => item.id === entry.id ? { ...item, ...patch } : item) }))}
            onRemove={() => setPlan(old => ({ ...old, income: old.income.filter(item => item.id !== entry.id) }))} />)}
          <button type="button" onClick={addIncome}>+ 添加收入</button>
        </section>
      </aside>
      <section className="carat-targets" aria-labelledby="carat-targets-title">
        <div className="carat-targets-head"><h2 id="carat-targets-title">卡池计划</h2><button type="button" onClick={addBanner}>+ 添加卡池</button></div>
        <details className="carat-assumptions">
          <summary>排期与奖励口径</summary>
          <p>已公告的卡池采用国服档期。三周年 U.A.F. 于 12 月 23 日维护后开池，试算暂按 12:00。未公布的日期可手动调整。</p>
          <p>参考列包含竞技场、通行证、大赛、LOH、限时赛事和庆典。国服档期未定的活动按繁中服活动顺序，在对应卡池开池或关池时入账。可修改预计到账日及实收数量。奖励未公布或因账号而异的项目，默认等你填入后再计算。</p>
          <div className="carat-links"><Source href={SCHEDULE_SOURCE}>国服活动月刊</Source><Source href={ANNIVERSARY_ANCHOR}>三周年纪念赛事</Source>
            <Source href={DRAW_RULES_SOURCE}>国服招募规则</Source><Source href={TW_BANNER_ORDER}>繁中服卡池顺序</Source></div>
        </details>
        {banners.map((banner, index) => {
          const custom = plan.customBanners.some(item => item.id === banner.id);
          return <BannerCard key={banner.id} banner={banner} budget={plan.budgets[banner.id] ?? EMPTY_BUDGET}
            forecast={forecast[index]!}
            onBudget={patch => setPlan(old => ({ ...old, budgets: { ...old.budgets,
              [banner.id]: { ...(old.budgets[banner.id] ?? EMPTY_BUDGET), ...patch },
            } }))}
            onSchedule={patch => setPlan(old => ({ ...old, schedule: { ...old.schedule,
              [banner.id]: { open: banner.open, close: banner.close, ...patch },
            } }))}
            onResetSchedule={!custom && !banner.estimated && plan.schedule[banner.id] ? () => setPlan(old => {
              const schedule = { ...old.schedule };
              delete schedule[banner.id];
              return { ...old, schedule };
            }) : undefined}
            onEdit={custom ? patch => setPlan(old => ({ ...old, customBanners: old.customBanners.map(item => item.id === banner.id ? { ...item, ...patch } : item) })) : undefined}
            onRemove={custom ? () => setPlan(old => {
              const budgets = { ...old.budgets };
              const schedule = { ...old.schedule };
              delete budgets[banner.id];
              delete schedule[banner.id];
              return { ...old, budgets, schedule, customBanners: old.customBanners.filter(item => item.id !== banner.id) };
            }) : undefined} />;
        })}
      </section>
    </div>
  </div>;
}
