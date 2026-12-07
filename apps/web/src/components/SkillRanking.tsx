import { useEffect, useMemo, useRef, useState } from 'react';
import type { Course, RunnerConfig, SkillEffect } from '@uma-race-sim/engine';
import type { ConditionalRates } from '@uma-race-sim/analysis';
import { discountedSkillPoints, HINT_DISCOUNTS, isHintLevel, SKILL_POINTS, type HintLevel, type HintLevels } from '../lib/skillPoints';
import { RANKING_POSITION_STEP_M, rankSkills, type RankedSkill } from '../lib/skillRanking';
import { MAX_SELECTED_SKILLS, RARITY_LABEL, rarityGroup } from '../lib/sim';
import { SkillBadge } from './SkillBadge';

const PAGE_SIZE = 25;
const SORT_LABELS = {
  meanBodies: '平均收益',
  maxBodies: '最大收益',
  medianBodies: '中位数',
  bodiesPerPt: '每 Pt 收益',
} as const;
type SortOrder = keyof typeof SORT_LABELS;

const EFFECT_GROUPS = {
  acceleration: '加速',
  targetSpeed: '速度',
  currentSpeed: '即时速度',
  heal: '体力',
  passive: '被动',
  lastSpurtExtension: '末脚延展',
} satisfies Partial<Record<SkillEffect['type'], string>>;
const RANK_ALIASES: Readonly<Record<string, string>> = {
  '100201': '钓鱼', '900201': '钓鱼',
  '100101': '树花 大树快车', '900101': '树花 大树快车',
  '100511': '树花 西野花', '900511': '树花 西野花',
};

interface Props {
  course: Course;
  runner: RunnerConfig;
  selected: readonly string[];
  hintLevels: HintLevels;
  conditionalRates?: ConditionalRates;
  onHintChange: (id: string, level: HintLevel) => void;
  onAdd?: (ids: readonly string[]) => void;
}

interface RankingResult {
  course: Course;
  runner: RunnerConfig;
  conditionalRates?: ConditionalRates;
  rows: RankedSkill[];
  complete: boolean;
}

export function SkillRanking({ course, runner, selected, hintLevels, conditionalRates, onHintChange, onAdd }: Props): JSX.Element {
  const [enabled, setEnabled] = useState(false);
  const [result, setResult] = useState<RankingResult | null>(null);
  const completed = useRef(new WeakMap<RunnerConfig, RankingResult>());
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState<keyof typeof RARITY_LABEL | 'all' | 'purchasable'>('all');
  const [effect, setEffect] = useState<keyof typeof EFFECT_GROUPS | 'all'>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('meanBodies');

  useEffect(() => {
    if (!enabled) return;
    const cache = completed.current;
    const cached = cache.get(runner);
    if (cached?.course === course && cached.conditionalRates === conditionalRates) {
      setResult(cached);
      return;
    }
    const remaining = rankSkills(course, runner, conditionalRates);
    const ranked: RankedSkill[] = [];
    let timer = window.setTimeout(compute, 0);
    let lastPublished = performance.now();

    function publish(complete: boolean): void {
      const snapshot = { course, runner, conditionalRates, rows: [...ranked], complete };
      if (complete) cache.set(runner, snapshot);
      setResult(snapshot);
      lastPublished = performance.now();
    }

    // 让出渲染时间，用户修改配置后可取消上一轮。
    function compute(): void {
      const deadline = performance.now() + 12;
      do {
        const next = remaining.next();
        if (next.done) {
          publish(true);
          return;
        }
        if (next.value !== null) ranked.push(next.value);
      } while (performance.now() < deadline);
      if (ranked.length > 0 && performance.now() - lastPublished >= 300) publish(false);
      timer = window.setTimeout(compute, 0);
    }
    return () => window.clearTimeout(timer);
  }, [course, runner, enabled, conditionalRates]);

  const current = result?.course === course && result.runner === runner && result.conditionalRates === conditionalRates ? result : null;
  const showHint = sortOrder === 'bodiesPerPt';
  const sorted = useMemo(() => {
    const priced = (current?.rows ?? [])
      .filter(skill => {
        const group = rarityGroup(skill.variants[0]!.rarity);
        if (rarity === 'purchasable') {
          return group !== 'unique' && group !== 'evolved' && (SKILL_POINTS[skill.id]?.pt ?? 0) > 0;
        }
        return rarity === 'all' || group === rarity;
      })
      .filter(skill => effect === 'all' || skill.effectTypes.has(effect))
      .map(skill => {
        const points = SKILL_POINTS[skill.id];
        const pt = points === undefined ? undefined : discountedSkillPoints(skill.id, points, hintLevels);
        const efficiency = pt !== undefined && pt > 0 ? skill.meanBodies / pt : undefined;
        return { ...skill, points, pt, efficiency };
      });
    const metric = (skill: typeof priced[number]) => sortOrder === 'bodiesPerPt'
      ? (skill.efficiency ?? -Infinity) : skill[sortOrder];
    return priced.sort((a, b) => metric(b) - metric(a) || b.meanBodies - a.meanBodies || a.id.localeCompare(b.id));
  }, [current, rarity, effect, sortOrder, hintLevels]);
  const search = query.trim().toLowerCase();
  const rows = sorted
    .map((skill, index) => ({ ...skill, rank: index + 1 }))
    .filter(skill => search === '' || [skill.name, skill.id, RANK_ALIASES[skill.id],
      ...skill.variants.flatMap(variant => [variant.nameJa, variant.nameTrad])]
      .some(name => name?.toLowerCase().includes(search)));

  return (
    <section className="panel skill-ranking">
      <h2>技能马身收益排行</h2>
      <p className="note">
        随机位置及临场时机不确定的技能，在可发动区间内按距离加权。单个区间分支每段最多 {RANKING_POSITION_STEP_M} 米。
        体力回复不计入马身收益。
        {conditionalRates === undefined ? '临场技能的平均值以发动一次为前提。'
          : `临场技能按首次 ${conditionalRates.first}%、每次再发动 ${conditionalRates.repeat}% 估算。`}
      </p>
      {!enabled && <button type="button" onClick={() => setEnabled(true)}>计算排行</button>}
      {enabled && !current?.complete && (
        <p className="note" role="status">
          正在计算 {course.name} 的技能排行…{current !== null && `已完成 ${current.rows.length} 项，当前名次为暂定。`}
        </p>
      )}
      {current !== null && (
        <>
          <div className="skill-search rank-search">
            <input
              type="text"
              aria-label="搜索排行技能"
              placeholder="搜索技能名、简称或 ID"
              value={query}
              onChange={event => { setQuery(event.target.value); setLimit(PAGE_SIZE); }}
            />
            <span className="note">显示 {Math.min(limit, rows.length)} / {rows.length} 项</span>
          </div>
          <div className="rank-filters">
            <label>
              排序
              <select value={sortOrder} onChange={event => { setSortOrder(event.target.value as SortOrder); setLimit(PAGE_SIZE); }}>
                {Object.entries(SORT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label>
              稀有度
              <select value={rarity} onChange={event => { setRarity(event.target.value as typeof rarity); setLimit(PAGE_SIZE); }}>
                <option value="all">全部稀有度</option>
                <option value="purchasable">可用 Pt 购买</option>
                {Object.entries(RARITY_LABEL).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
              </select>
            </label>
            <label>
              效果类型
              <select value={effect} onChange={event => { setEffect(event.target.value as typeof effect); setLimit(PAGE_SIZE); }}>
                <option value="all">全部效果</option>
                {Object.entries(EFFECT_GROUPS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
              </select>
            </label>
          </div>
          {showHint && <p className="note">上位技能总价含下位技能，两档各用自己的 Hint 等级折扣。</p>}
          {rows.length === 0 ? <p className="note">{current.complete ? '当前没有匹配且能模拟发动的技能。' : '已计算的项目中暂无匹配技能。'}</p> : (
            <div className="table-scroll">
              <table className="ablation ranking-table">
                <thead><tr>
                  <th scope="col">排名</th>
                  <th scope="col" className="left">技能</th>
                  {showHint && <th scope="col">Hint 等级</th>}
                  <th scope="col" title="从未学习到该技能的折后总技能点，含下位技能。约表示参考价或折扣估算。">技能 Pt</th>
                  <th scope="col" aria-sort={sortOrder === 'meanBodies' ? 'descending' : undefined} title="各段的收益乘以该段占全部可发动距离的比例，再求和">平均（马身）</th>
                  <th scope="col" aria-sort={sortOrder === 'medianBodies' ? 'descending' : undefined} title="按可发动距离加权的第 50 百分位">中位数（马身）</th>
                  <th scope="col" aria-sort={sortOrder === 'maxBodies' ? 'descending' : undefined} title="样本中的最小与最大收益，保留两位小数后相同时只显示一个值">最小～最大（马身）</th>
                  <th scope="col" aria-sort={showHint ? 'descending' : undefined} title="平均马身收益除以折后总技能点">马身 / Pt</th>
                  <th scope="col" title="区间内的模拟次数，另列用于检查极值的边界补测">样本数</th>
                  <th scope="col">平均省时（秒）</th>
                  <th scope="col" title="临场条件在首个符合位置时已成立的参考情景">规则位置（马身）</th>
                </tr></thead>
                <tbody>{rows.slice(0, limit).map(skill => {
                  const { points, pt, efficiency } = skill;
                  const minBodies = skill.minBodies.toFixed(2);
                  const maxBodies = skill.maxBodies.toFixed(2);
                  const hasRange = Number(minBodies) !== Number(maxBodies);
                  const hint = hintLevels[skill.id] ?? 0;
                  const estimated = points?.estimatedDiscount === true && hint > 0;
                  const priceTitle = estimated ? '下位价格缺少确认，按总价估算折扣'
                    : points?.reference ? '跨服参考，简中 Pt 待核实'
                    : points === undefined
                      ? (skill.variants[0]!.rarity === 'evolved' || skill.variants[0]!.rarity.startsWith('unique') && skill.variants[0]!.rarity !== 'uniqueHeir'
                        ? '该技能无法直接用 Pt 学习' : '暂无可靠的技能 Pt 数据')
                      : pt !== points.pt ? `原价 ${points.pt} Pt` : undefined;
                  const missingIds = skill.variants.map(variant => variant.id).filter(id => !selected.includes(id));
                  const added = missingIds.length === 0;
                  const full = selected.length + missingIds.length > MAX_SELECTED_SKILLS;
                  const action = added ? '已添加' : full ? '已达上限' : missingIds.length < skill.variants.length ? '补齐' : '添加';
                  return (
                    <tr key={skill.id}>
                      <td>{skill.rank}</td>
                      <td className="left">
                        <SkillBadge name={skill.name} skill={skill.variants[0]!} variants={skill.variants} />
                        {skill.conditional && <span className="badge approx">{conditionalRates === undefined ? '假设临场条件成立' : '临场概率估算'}</span>}
                        {skill.sampleCount > 1 ? <span className="badge cn">区间加权</span>
                          : !skill.conditional && skill.approximate && <span className="badge approx">规则近似</span>}
                        {onAdd !== undefined && <button
                          type="button"
                          className="skill-action skill-action--add"
                          aria-label={`${action} ${skill.name}`}
                          title={full && !added ? `最多选 ${MAX_SELECTED_SKILLS} 项，删除部分已选技能后可添加` : undefined}
                          disabled={added || full}
                          onClick={() => onAdd(missingIds)}
                        >{action}</button>}
                      </td>
                      {showHint && (
                        <td>{points !== undefined && points.pt > 0 ? (
                          <select
                            aria-label={`${skill.name} Hint 等级`}
                            value={hint}
                            onChange={event => {
                              const level = Number(event.currentTarget.value);
                              if (isHintLevel(level)) onHintChange(skill.id, level);
                            }}
                          >
                            {HINT_DISCOUNTS.map((discount, level) =>
                              <option key={level} value={level}>{level} 级{discount > 0 ? ` · −${discount}%` : ''}</option>)}
                          </select>
                        ) : '—'}</td>
                      )}
                      <td title={priceTitle}>{pt === undefined ? '—' : `${points?.reference || estimated ? '约 ' : ''}${pt}`}</td>
                      <td className={skill.meanBodies > 0 ? 'pos' : skill.meanBodies < 0 ? 'neg' : undefined}>{skill.meanBodies.toFixed(2)}</td>
                      <td>{skill.medianBodies.toFixed(2)}</td>
                      <td className="notranslate" translate="no">
                        {hasRange ? (
                          <><span>{minBodies}</span>{' ～ '}<span>{maxBodies}</span></>
                        ) : Number(maxBodies) === 0 ? '0.00' : maxBodies}
                      </td>
                      <td>{efficiency === undefined ? '—' : efficiency.toFixed(5)}</td>
                      <td>
                        {skill.sampleCount}
                        {skill.boundaryCount > 0 && <span className="meta"> + {skill.boundaryCount} 边界</span>}
                      </td>
                      <td>{skill.meanSeconds.toFixed(3)}</td>
                      <td>{skill.ruleBodies.toFixed(2)}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
          {rows.length > limit && <button type="button" onClick={() => setLimit(limit + PAGE_SIZE)}>显示更多</button>}
        </>
      )}
    </section>
  );
}
