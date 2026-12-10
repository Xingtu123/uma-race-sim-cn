import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  calculateCarats, cnNow, cnTime, EMPTY_BUDGET, quantity, recurringIncome,
  type Banner, type Budget, type Income, type Pool, type RecurringIncome, type Resources,
} from './lib/caratPlanner';
import {
  ANNIVERSARY_ANCHOR, CM_REWARDS, DEFAULT_RACE_PLAN, DRAW_RULES_SOURCE, FIXED_INCOME, LOH_REWARDS,
  RACE_EVENTS, REGULAR_INCOME_SOURCE, SCHEDULE_SOURCE, TARGET_BANNERS, raceIncome, type RaceIncomeEvent, type RacePlan,
} from './lib/caratCalendar';
import './carat-planner.css';

const STORAGE = 'uma-race-sim:carat-planner:v1';
const POOL_LABEL: Record<Pool, string> = { character: '马娘池', support: '协助卡池' };
const MODE_LABEL: Record<Budget['mode'], string> = { skip: '跳过', carats: '指定萝卜', pulls: '指定抽数', spark: '一井' };
const NUMBER = new Intl.NumberFormat('zh-CN');
const format = (n: number | undefined) => n === undefined ? '—' : NUMBER.format(n);
const displayDate = (value: string) => value.replace('T', ' ').slice(0, 16) || '待填写';
const resourceKeys = ['carats', 'character', 'support'] as const;
const resourceLabel: Record<keyof Resources, string> = { carats: '萝卜', character: '马娘券', support: '协助卡券' };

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
  start: cnNow(), wallet: { carats: 0, character: 0, support: 0 }, recurring: { daily: 0, weekly: 0, monthly: 0 },
  budgets: {}, schedule: {}, customBanners: [], income: [], rewardEdits: {}, races: {}, claimed: [],
});

function readPlan(): Planner {
  const initial = newPlan();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? 'null') as Partial<Planner> | null;
    return saved && typeof saved === 'object' ? { ...initial, ...saved, start: saved.start || initial.start } : initial;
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
    <summary><span>{entry.name || '自定义收入'}<small>{entry.estimated ? ' 参考' : ''}{claimed ? ' · 已计入余额 / 跳过' : ''}</small></span>
      <span>{format(entry.resources.carats)} 萝卜</span></summary>
    <div className="carat-fields">
      {onRemove && <label>收入名称<input value={entry.name} onChange={event => onChange({ name: event.currentTarget.value })} /></label>}
      <DateInput label="预计到账" value={entry.at} onChange={at => onChange({ at })} />
      {resourceKeys.map(key => <Amount key={key} label={resourceLabel[key]} value={entry.resources[key] ?? 0}
        onChange={value => onChange({ resources: { ...entry.resources, [key]: value } })} />)}
      {onClaim && <label className="carat-check"><input type="checkbox" checked={claimed}
        onChange={event => onClaim(event.currentTarget.checked)} /> 已计入余额 / 跳过</label>}
      {onRemove && <label className="carat-check"><input type="checkbox" checked={entry.estimated ?? false}
        onChange={event => onChange({ estimated: event.currentTarget.checked })} /> 作为参考估算</label>}
    </div>
    {entry.source && <Source href={entry.source}>奖励来源</Source>}
    {entry.expires && <small> · 按首批发放估算领取期限 {displayDate(entry.expires)}</small>}
    {onRemove && <button type="button" className="carat-text-button" onClick={onRemove}>删除收入</button>}
  </details>;
}

function RaceReward({ event, plan, onChange }: {
  event: RaceIncomeEvent; plan: RacePlan; onChange: (patch: Partial<RacePlan>) => void;
}) {
  const totals = raceIncome(event, plan).reduce((sum, row) => sum + (row.resources.carats ?? 0), 0);
  return <details className="carat-reward">
    <summary><span>{event.name}<small>{event.dateConfirmed && !plan.at ? ' · 国服档期' : ' · 情景排期'}</small></span><span>{format(totals)} 萝卜</span></summary>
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
    <p className="carat-note">{event.type === 'cm' ? '预赛按轮次结束日汇总。首版按免费及用报名券参赛计算。' : '按历史段位累计；段位奖励先汇总到选定结算日。'}</p>
    <div className="carat-links"><Source href={event.source}>赛程来源</Source><Source href={event.type === 'cm' ? CM_REWARDS : LOH_REWARDS}>参考奖励表</Source></div>
  </details>;
}

type Projection = ReturnType<typeof calculateCarats>[number];

function Balance({ value }: { value: number | undefined }) {
  return <span className={value !== undefined && value < 0 ? 'carat-shortfall' : undefined}>
    {value !== undefined && value < 0 ? `缺 ${format(-value)}` : format(value)}
  </span>;
}

function BannerCard({ banner, budget, confirmed, forecast, onBudget, onSchedule, onRemove, onEdit }: {
  banner: Banner; budget: Budget; confirmed: Projection; forecast: Projection;
  onBudget: (patch: Partial<Budget>) => void; onSchedule: (patch: Partial<Pick<Banner, 'open' | 'close'>>) => void;
  onRemove?: () => void; onEdit?: (patch: Partial<Banner>) => void;
}) {
  const spend = forecast.spend;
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
  return <article className="carat-banner">
    <div className="carat-banner-heading">
      <div className={`carat-art carat-art--${banner.pool}`} aria-hidden="true">
        {banner.art?.length ? banner.art.map(src => <img key={src} src={src} alt="" />) : <span>◆</span>}
      </div>
      <div><span className="carat-meta">{POOL_LABEL[banner.pool]} <b>{banner.estimated ? '情景排期' : '自定义'}</b></span>
        <h3>{banner.name || '自定义卡池'}</h3>{banner.subtitle && <p>{banner.subtitle}</p>}</div>
      <div className="carat-window"><time>{displayDate(banner.open)}</time><span>至</span><time>{displayDate(banner.close)}</time></div>
    </div>
    <table className="carat-balances"><thead><tr><th scope="col">萝卜</th><th scope="col">开池可用</th><th scope="col">关池可用</th><th scope="col">计划花费</th><th scope="col">抽后结余</th></tr></thead>
      <tbody>{([['已确认及自填', confirmed], ['含参考估算', forecast]] as const).map(([label, row]) =>
        <tr key={label}><th scope="row">{label}</th><td><Balance value={row.open?.carats} /></td><td><Balance value={row.close?.carats} /></td>
          <td>{format(row.spend?.carats ?? (budget.mode === 'skip' ? 0 : undefined))}</td>
          <td><Balance value={row.spend?.after ?? (budget.mode === 'skip' ? row.close?.carats : undefined)} /></td></tr>)}</tbody>
    </table>
    <div className="carat-fields carat-spend">
      <label>抽卡计划<select value={budget.mode} onChange={e => onBudget({ mode: e.currentTarget.value as Budget['mode'] })}>
        {Object.entries(MODE_LABEL).map(([key, label]) => <option key={key} value={key}>{label}{key === 'spark' ? ` · ${banner.sparkPulls ?? 200} 抽` : ''}</option>)}
      </select></label>
      {(budget.mode === 'carats' || budget.mode === 'pulls') && <Amount label={budget.mode === 'pulls' ? '抽数' : '萝卜'}
        value={budget.amount} onChange={amount => onBudget({ amount })} />}
      {budget.mode !== 'skip' && <label>扣款时点<select value={budget.timing}
        onChange={e => onBudget({ timing: e.currentTarget.value as Budget['timing'] })}>
        <option value="open">开池时</option><option value="close">关池前</option><option value="custom">指定时间</option></select></label>}
      {budget.mode !== 'skip' && budget.timing === 'custom' && <DateInput label="抽卡时间" value={budget.at} onChange={at => onBudget({ at })} />}
      {spend && (spend.tickets || spend.free) > 0 && <small className="carat-offset">使用 {spend.tickets} 张{resourceLabel[banner.pool]}{spend.free > 0 && `、${spend.free} 次免费抽`}</small>}
    </div>
    {(!validDates || invalidCharge) && <p role="status" className="carat-shortfall">{!validDates ? '请填写有效的开池和关池时间。' : '抽卡时间须在卡池开放期间。'}</p>}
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
        {banner.referenceFree && <label className="carat-check"><input type="checkbox" checked={budget.useReferenceFree !== false}
          onChange={e => onBudget({ useReferenceFree: e.currentTarget.checked })} /> 使用日服免费抽节奏</label>}
        <Amount label="手动设置本池免费抽数（覆盖参考）" value={budget.freePulls} onChange={freePulls => onBudget({ freePulls })} />
        {budget.freePulls > 0 && <DateInput label="上述免费抽全部凑齐的时间" value={budget.freeAt} onChange={freeAt => onBudget({ freeAt })} />}
      </div>
      <p className="carat-note">关池可用以未在本池抽卡计算，含同一时点前的其他计划。本截止时间前其他池合计消耗 {format(previous)} 萝卜。
        {forecast.close && ` 可用${resourceLabel[banner.pool]} ${forecast.close[banner.pool]} 张。`}</p>
      {itemized.length > 0 && <ul className="carat-ledger">{itemized.map(item => <li key={item.id}>
        <span>{item.source ? <Source href={item.source}>{item.name}</Source> : item.name}
          <small> · {item.count > 1 ? `${item.count} 次` : displayDate(item.at)}{item.estimated ? ' · 参考' : ''}</small></span>
        <span>{resourceKeys.filter(key => item.resources[key]).map(key => `+${format(item.resources[key])} ${resourceLabel[key]}`).join(' · ')}</span>
      </li>)}</ul>}
      {banner.source && <Source href={banner.source}>日服卡池资料</Source>}
      {banner.referenceFree && <div className="carat-links"><Source href={banner.referenceFree.source}>
        日服最多 {banner.referenceFree.days * banner.referenceFree.dailyPulls} 免费抽，国服待公布
      </Source></div>}
      {onRemove && <button type="button" className="carat-text-button" onClick={onRemove}>删除自定义卡池</button>}
    </details>
  </article>;
}

export function CaratPlanner(): JSX.Element {
  const [plan, setPlan] = useState(readPlan);
  const [now] = useState(cnNow);
  const start = plan.start || now;
  useEffect(() => {
    try { localStorage.setItem(STORAGE, JSON.stringify(plan)); } catch { /* 隐私模式下可继续试算。 */ }
  }, [plan]);

  const fixed = FIXED_INCOME.map(entry => ({ ...entry, ...plan.rewardEdits[entry.id] }));
  const { banners, forecast, confirmed } = useMemo(() => {
    const banners = [...TARGET_BANNERS, ...plan.customBanners].map(banner => ({ ...banner, ...plan.schedule[banner.id] }))
      .sort((a, b) => (cnTime(a.open) || Infinity) - (cnTime(b.open) || Infinity));
    const end = banners.reduce((latest, banner) => cnTime(banner.close) > cnTime(latest) ? banner.close : latest, start);
    const timeline = [
      ...FIXED_INCOME.map(entry => ({ ...entry, ...plan.rewardEdits[entry.id] })), ...plan.income,
      ...recurringIncome(start, end, plan.recurring),
      ...RACE_EVENTS.flatMap(event => raceIncome(event, plan.races[event.id] ?? DEFAULT_RACE_PLAN)),
    ];
    return { banners,
      confirmed: calculateCarats(start, plan.wallet, banners, plan.budgets, timeline, plan.claimed, false),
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
          {([['daily', '每日任务及常规登录'], ['weekly', '团队竞技场每周'], ['monthly', '社团每月']] as const).map(([key, label]) =>
            <Amount key={key} label={label} value={plan.recurring[key]}
              onChange={value => setPlan(old => ({ ...old, recurring: { ...old.recurring, [key]: value } }))} />)}
        </div><p className="carat-note">按实收填写。日常与周结算按 05:00、社团按每月 1 日 12:00 入账。</p>
          <Source href={REGULAR_INCOME_SOURCE}>国服奖励调整说明</Source></section>
        <section><h2>大赛与 LOH</h2>{RACE_EVENTS.map(event => <RaceReward key={event.id} event={event}
          plan={plan.races[event.id] ?? DEFAULT_RACE_PLAN} onChange={patch => setPlan(old => ({ ...old, races: {
            ...old.races, [event.id]: { ...(old.races[event.id] ?? DEFAULT_RACE_PLAN), ...patch },
          } }))} />)}</section>
        <section><h2>活动与礼物</h2>
          {fixed.map(entry => <RewardRow key={entry.id} entry={entry} claimed={plan.claimed.includes(entry.id)}
            onClaim={claimed => setPlan(old => ({ ...old, claimed: claimed ? [...old.claimed, entry.id] : old.claimed.filter(id => id !== entry.id) }))}
            onChange={patch => setPlan(old => ({ ...old, rewardEdits: {
              ...old.rewardEdits, [entry.id]: { at: patch.at ?? entry.at, resources: patch.resources ?? entry.resources },
            } }))} />)}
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
          <p>五个节点的国服招募时间尚待确认。当前以 2027 年 1 月 8 日纪念赛事作为测算锚点，后续首发间隔暂按日服约 75% 推算，并可逐池调整。</p>
          <p>已确认及自填只计已核实礼物和你填报的收入。参考列另计按历史档位推算的大赛、剧情与周年奖励。剧情活动暂用每次 2,250 萝卜的参考模板，在活动结束时入账。未核实的交流杯及其他额外赠礼暂未计入。</p>
          <div className="carat-links"><Source href={SCHEDULE_SOURCE}>国服活动月刊</Source><Source href={ANNIVERSARY_ANCHOR}>三周年纪念赛事</Source>
            <Source href={DRAW_RULES_SOURCE}>国服招募规则</Source><Source href="https://uma.guide/pull-planner/">滚动预算参考</Source></div>
        </details>
        {banners.map((banner, index) => {
          const custom = plan.customBanners.some(item => item.id === banner.id);
          return <BannerCard key={banner.id} banner={banner} budget={plan.budgets[banner.id] ?? EMPTY_BUDGET}
            confirmed={confirmed[index]!} forecast={forecast[index]!}
            onBudget={patch => setPlan(old => ({ ...old, budgets: { ...old.budgets,
              [banner.id]: { ...(old.budgets[banner.id] ?? EMPTY_BUDGET), ...patch },
            } }))}
            onSchedule={patch => setPlan(old => ({ ...old, schedule: { ...old.schedule,
              [banner.id]: { open: banner.open, close: banner.close, ...patch },
            } }))}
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
