import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { AblationReport, AblationRow, ConditionalRates } from '@uma-race-sim/analysis';
import { hasStartingPassives, isFieldOnly, isPositiveRecovery, type RunnerConfig, type Course, type SimResult } from '@uma-race-sim/engine';
import { ActivationPosition } from './ActivationPosition';
import { SkillBadge } from './SkillBadge';
import { SKILLS, describeCondition, describeEffects, describePrereq, describeRestriction, describeUndetermined, precisionDetail, precisionLabel, skillsForIds } from '../lib/sim';
import { baseSkillId, skillBranches, type CharacterGoldSkill } from '../lib/characters';
import type { TrialSkillStep } from '../lib/trialSkillGroups';

const signed = (v: number, digits: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;

/** 每技能马身收益(leave-one-out 消融);区段随机类技能显示联合抽样期望,可展开逐位置明细 */
interface Props {
  report: AblationReport;
  soloRows: ReadonlyMap<string, AblationRow>;
  groupSteps: ReadonlyMap<string, TrialSkillStep>;
  course: Course;
  runner?: RunnerConfig;
  trajectory: Pick<SimResult, 'x' | 't'>;
  manualPositions: ReadonlyMap<string, number>;
  chosenPositions: ReadonlyMap<string, number>;
  skillOrder: readonly string[];
  disabledSkillIds: readonly string[];
  onSkillToggle: (id: string) => void;
  characterGold?: readonly CharacterGoldSkill[];
  conditionalRates?: ConditionalRates;
  onEvolutionSelect?: (goldId: string, routeId: string) => boolean;
  onPositionChange: (id: string, meter: number | undefined) => void;
}

export function AblationTable({
  report, soloRows, groupSteps, course, runner, trajectory, manualPositions, chosenPositions, skillOrder, disabledSkillIds, onSkillToggle,
  characterGold, conditionalRates, onEvolutionSelect, onPositionChange,
}: Props): JSX.Element {
  const order = report.rows;
  const rowById = new Map(order.map(row => [row.skillId, row]));
  const [sort, setSort] = useState<'ascending' | 'descending' | 'none'>('none');
  const blocks = new Map<number | string, string[]>();
  for (const id of skillOrder) {
    const key = groupSteps.get(id)?.group ?? id;
    const block = blocks.get(key);
    if (block === undefined) blocks.set(key, [id]);
    else block.push(id);
  }
  const sortedBlocks = [...blocks.values()];
  for (const block of sortedBlocks) {
    block.sort((a, b) => (groupSteps.get(a)?.index ?? 0) - (groupSteps.get(b)?.index ?? 0));
  }
  if (sort !== 'none') {
    const blockScore = (ids: string[]): number | undefined => {
      const row = rowById.get(ids[0]!);
      if (row === undefined) return undefined;
      return ids.length > 1 ? ids.reduce((sum, id) => sum + (groupSteps.get(id)?.body ?? 0), 0)
        : row.expectedBody ?? row.deltaBody;
    };
    sortedBlocks.sort((a, b) => {
      const left = blockScore(a);
      const right = blockScore(b);
      if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined);
      return sort === 'ascending' ? left - right : right - left;
    });
  }
  const rowIds = sortedBlocks.flat();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [evolutionMenu, setEvolutionMenu] = useState<string>();
  const [evolutionError, setEvolutionError] = useState(false);
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const table = tableRef.current;
    const scroller = scrollRef.current;
    if (table === null || scroller === null) return;
    const updateHeight = (): void => {
      const scrollbarHeight = scroller.offsetHeight - scroller.clientHeight;
      const height = Math.ceil(table.getBoundingClientRect().height) + scrollbarHeight;
      scroller.style.setProperty('--ablation-table-height', `${height}px`);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(table);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);
  const totalIsAverage = report.totalExpectedBody !== undefined;
  const keepsRecovery = order.some(row => {
    const skill = SKILLS.find(entry => entry.id === row.skillId);
    return row.applicable && skill !== undefined && skill.precision !== 'unsupported' && skill.effects.some(isPositiveRecovery);
  });
  const labelTime = (seconds: number): string => `${seconds.toFixed(3)} 秒`;
  const conditionalReference = conditionalRates === undefined &&
    skillsForIds(order.map(row => row.skillId)).some(skill => skill.conditionalPosition);

  return (
    <div className="ablation-content">
      <p className="note">
        同色技能按加速、速度的顺序逐项加算。第一项显示单独开启该效果的收益，后续显示再加一项的收益。对照时保留已选技能的发动前提。
      </p>
      <div ref={scrollRef} className="table-scroll ablation-scroll" role="region" aria-label="每技能收益明细" tabIndex={0}>
      <table ref={tableRef} className="ablation">
        <thead>
          <tr>
            <th>#</th>
            <th className="left">技能</th>
            <th className="left">发动条件 / 效果</th>
            <th>参考发动位置</th>
            <th scope="col" aria-sort={sort}>
              <span className="ablation-sort">
                当前收益（马身）
                <span className="ablation-sort-buttons">
                  <button type="button" aria-label="马身收益升序" aria-pressed={sort === 'ascending'}
                    title={sort === 'ascending' ? '恢复添加顺序' : '从低到高排序'}
                    onClick={() => setSort(sort === 'ascending' ? 'none' : 'ascending')}>▲</button>
                  <button type="button" aria-label="马身收益降序" aria-pressed={sort === 'descending'}
                    title={sort === 'descending' ? '恢复添加顺序' : '从高到低排序'}
                    onClick={() => setSort(sort === 'descending' ? 'none' : 'descending')}>▼</button>
                </span>
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rowIds.map(id => {
            const r = rowById.get(id);
            const skill = runner?.skills.find(s => s.id === id) ?? SKILLS.find(s => s.id === id);
            const idx = skillOrder.indexOf(id) + 1;
            const disabled = disabledSkillIds.includes(id);
            const toggle = skill === undefined ? null : (
              <button type="button" className="skill-action ablation-skill-toggle"
                aria-label={`${disabled ? '恢复' : '关闭'} ${skill.name}`}
                onClick={() => onSkillToggle(id)}>{disabled ? '恢复' : '关闭'}</button>
            );
            if (disabled && skill !== undefined) {
              const meter = chosenPositions.get(id);
              return (
                <Fragment key={id}>
                  <tr className="ablation-skill-disabled">
                    <td>{idx}</td>
                    <td className="left">
                      <div className="ablation-skill-cell">
                        <div>{toggle}</div>
                        <div><SkillBadge skill={skill} /></div>
                      </div>
                    </td>
                    <td className="left">
                      <div>{describeCondition(skill.condition)}</div>
                      <div className="meta">{describeEffects(skill)}</div>
                    </td>
                    <td>{meter === undefined ? '已关闭' : `已关闭 · 保留 ${meter} m`}</td>
                    <td>—</td>
                  </tr>
                </Fragment>
              );
            }
            if (r === undefined) return null;
            const step = groupSteps.get(id);
            const solo = soloRows.get(id);
            const sampled = r.positionSamples !== undefined && r.positionSamples.length > 0;
            const multi = r.firingSamples !== undefined && r.firingSamples.length > 1;
            const open = expanded === r.skillId;
            const openFiring = expanded === `${r.skillId}#f`;
            const body = step?.body ?? r.expectedBody ?? r.deltaBody;
            const firingSum = multi ? r.firingSamples!.reduce((a, f) => a + f.deltaBody, 0) : 0;
            const fieldOnly = skill !== undefined && isFieldOnly(skill);
            const isPassiveRaceStart =
              skill !== undefined && hasStartingPassives(skill) && skill.condition.kind === 'raceStart';
            const need = skill !== undefined ? describeRestriction(skill) : '';
            const cond = skill !== undefined ? describeUndetermined(skill) : '';
            const manualMeter = manualPositions.get(r.skillId);
            const baseId = baseSkillId(r.skillId);
            const gold = characterGold?.find(entry => entry.evolutions.length > 0 &&
              (entry.id === baseId || entry.evolutions.includes(baseId)));
            const firstBranch = order.find(row => baseSkillId(row.skillId) === baseId)?.skillId === r.skillId;
            return (
              <Fragment key={r.skillId}>
                <tr className={!r.applicable ? 'row-off' : step === undefined ? undefined : 'ablation-linked-row'}
                  style={step === undefined ? undefined : { '--skill-group-hue': step.group * 137 + 203 } as CSSProperties}>
                  <td>{idx}</td>
                  <td className="left">
                    <div className="ablation-skill-cell">
                      <div>{toggle}</div>
                      <div>
                        {skill === undefined ? r.name : <SkillBadge skill={skill} />}
                        {onEvolutionSelect !== undefined && gold !== undefined && firstBranch && (
                          <span className="evolution-controls">
                            <button type="button" className="skill-action" aria-expanded={evolutionMenu === r.skillId}
                              aria-label={`${r.name} 选择进化`}
                              onClick={() => { setEvolutionMenu(evolutionMenu === r.skillId ? undefined : r.skillId); setEvolutionError(false); }}>
                              {baseId === gold.id ? '进化' : '改进化'}
                            </button>
                            {evolutionMenu === r.skillId && (
                              <span className="evolution-routes">
                                {[gold.id, ...gold.evolutions].filter(id => id !== baseId).map(id => {
                                  const variants = skillsForIds(skillBranches(id));
                                  const route = variants[0];
                                  if (route === undefined) return null;
                                  const name = route.name.replace(/\([12]\)$/, '');
                                  return (
                                    <SkillBadge key={id} skill={route} variants={variants}
                                      name={id === gold.id ? `还原 ${name}` : name} onActivate={() => {
                                      if (onEvolutionSelect(gold.id, id)) setEvolutionMenu(undefined);
                                      else setEvolutionError(true);
                                    }} />
                                  );
                                })}
                                {evolutionError && <span role="status" className="meta">请先腾出技能栏空间</span>}
                              </span>
                            )}
                          </span>
                        )}
                        {skill !== undefined && (
                          <span className={`badge ${manualMeter === undefined ? skill.precision : 'cn'}`} title={precisionDetail(skill)}>
                            {manualMeter === undefined ? precisionLabel(skill) : '指定位置'}
                          </span>
                        )}
                        {!r.applicable && (cond !== '' ? (
                          <span
                            className="badge cond"
                            title={`临场条件:${cond} —— 由开赛时的实际情况决定(闸位/人气/抽选/赛事等级),赛道与跑法确定不了,不能保证 100% 发动 ⇒ 默认不计收益`}
                          >
                            临场条件
                          </span>
                        ) : (
                          <span className="badge off" title={need === '' ? '当前赛道/环境不满足装配限制' : `需:${need}`}>
                            不生效
                          </span>
                        ))}
                        {skill !== undefined && skill.prereq !== undefined && (
                          <span className="badge pre" title={`前提:${describePrereq(skill)}`}>前提</span>
                        )}
                        {r.dependentIds !== undefined && (
                          <span
                            className="badge dep"
                            title={`从牌组删掉它会连带失去:${r.dependentIds.map(id => SKILLS.find(x => x.id === id)?.name ?? id).join('、')}`}
                          >
                            被依赖 {r.dependentIds.length}
                          </span>
                        )}
                        {r.carryOverSpeed !== undefined && (
                          <span
                            className="badge carry"
                            title={
                              `进入末脚(最终冲刺)时起步速度被抬高 +${r.carryOverSpeed.toFixed(2)} m/s`
                              + (r.carryOverLeftSec === undefined
                                ? ''
                                : r.carryOverLeftSec >= 0
                                  ? `(技能还在生效,剩 ${r.carryOverLeftSec.toFixed(1)}s)`
                                  : `(技能已在进入末脚前 ${(-r.carryOverLeftSec).toFixed(1)}s 结束,残余部分按阶段减速度衰减后剩下的)`)
                              + '。这段速度会被带进终盘加速段:加速段不用从原速重新爬,技能结束后也不用"还回去" —— 即「存速」'
                            }
                          >
                            存速 +{r.carryOverSpeed.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="left">
                    {skill !== undefined ? (
                      <>
                        <div>{skill.hpPercentAtMost !== undefined ? '剩余体力 ≤ 30%' :
                          skill.fieldOnly ? '同场条件' : describeCondition(skill.condition)}</div>
                        <div className="meta">{describeEffects(skill)}</div>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {!r.applicable
                      ? cond !== ''
                        ? <span title={`临场条件:${cond}(默认不计收益)`}>需临场条件</span>
                        : <span>不生效{need !== '' && <span className="meta"> · 需{need}</span>}</span>
                      : isPassiveRaceStart
                        ? '常时'
                        : r.activatedAtMeter === null
                          ? manualMeter !== undefined ? '指定位置未发动' : '—'
                          : r.activationCount > 1
                            ? <span title={r.firingSamples?.map(f => `第${f.index}次 ${Math.round(f.atMeter)}m (${f.atSec.toFixed(1)}s)`).join('  ') ?? ''}>{`${Math.round(r.activatedAtMeter)}m ×${r.activationCount}次`}</span>
                            : manualMeter === undefined
                              ? `${Math.round(r.activatedAtMeter)}m`
                              : <span title={`指定 ${manualMeter}m，显示首次到达或越过该位置的模拟帧。`}>{r.activatedAtMeter.toFixed(2)}m</span>}
                    {skill !== undefined && skill.precision !== 'unsupported' && r.applicable && !isPassiveRaceStart && !fieldOnly && (
                      <ActivationPosition
                        course={course}
                        skill={skill}
                        trajectory={trajectory}
                        meter={manualMeter}
                        onChange={meter => onPositionChange(r.skillId, meter)}
                      />
                    )}
                  </td>
                  <td className={!r.applicable || fieldOnly ? '' : body > 0 ? 'pos' : 'neg'}>
                    {fieldOnly ? <span className="meta">比赛模拟中估算</span> : !r.applicable ? (
                      <span className="meta" title={cond !== '' ? `临场条件:${cond} —— 不能保证 100% 发动,按 0 计` : undefined}>—</span>
                    ) : step !== undefined ? (
                      <>
                        <span>{signed(body, 2)}</span>
                        <div className="meta">{step.index === 0 ? '组内单带' : '加入后增加'}{step.averaged ? '（平均）' : ''}</div>
                      </>
                    ) : r.expectedBody !== undefined ? (
                      <>
                        {sampled ? <button
                          type="button"
                          className="linkish"
                          onClick={() => setExpanded(open ? null : r.skillId)}
                          title="在候选区间取多个发动位置，点击展开逐位置收益"
                        >
                          {signed(body, 2)} {open ? '▲' : '▼'}
                        </button> : <span>{signed(body, 2)}</span>}
                        <div className="meta">
                          区间 {signed(r.bodyRange![0], 2)} ~ {signed(r.bodyRange![1], 2)}
                        </div>
                      </>
                    ) : multi ? (
                      <>
                        <button
                          type="button"
                          className="linkish"
                          onClick={() => setExpanded(openFiring ? null : `${r.skillId}#f`)}
                          title="同场多次发动(带冷却);点击展开每一次各值多少马身"
                        >
                          {signed(r.deltaBody, 2)}
                        </button>
                        <div className="meta">逐次{openFiring ? '▲' : '▼'}</div>
                      </>
                    ) : (
                      <span title={manualPositions.size > 0 ? '当前手动情景下的单项边际收益' : '按技能规则发动的单项边际收益'}>
                        {signed(r.deltaBody, 2)}{skill?.conditionalPosition && conditionalRates === undefined ? '（临场参考）' : ''}
                      </span>
                    )}
                    {r.applicable && step === undefined && solo !== undefined && (
                      <div className="meta">
                        单带 {signed(solo.expectedBody ?? solo.deltaBody, 2)}
                        {!solo.activated && solo.expectedBody === undefined && skill?.prereq !== undefined ? '（未发动）' : ''}
                      </div>
                    )}
                  </td>
                </tr>
                {step === undefined && multi && openFiring && (
                  <tr className="sample-row">
                    <td colSpan={5}>
                      <div className="meta" style={{ padding: '2px 8px' }}>
                        逐次发动（保留回复，只移除这一次的其他效果）
                        {r.firingSamples!.map(f => (
                          <span key={f.index} style={{ marginLeft: 10, whiteSpace: 'nowrap' }}>
                            第{f.index}次 {Math.round(f.atMeter)}m({f.atSec.toFixed(1)}s) →{' '}
                            <b className={f.deltaBody > 0 ? 'pos' : 'neg'}>{signed(f.deltaBody, 2)}</b>
                          </span>
                        ))}
                        。整条技能都去掉为 {signed(r.deltaBody, 2)} 马身,逐次之和 {signed(firingSum, 2)}
                        (差额来自前后段耦合:去掉前一次会改变后续发动位置与体力节奏)。
                      </div>
                    </td>
                  </tr>
                )}
                {step === undefined && sampled && open && (
                  <tr className="sample-row">
                    <td colSpan={5}>
                      <div className="meta" style={{ padding: '2px 8px' }}>
                        位置明细在候选区间取 {r.positionSamples!.length} 点。其余技能按手动位置或参考规则发动：
                        {r.positionSamples!.map(s => (
                          <span key={s.meter} style={{ marginLeft: 10, whiteSpace: 'nowrap' }}>
                            {s.meter}m → <b className={s.deltaBody > 0 ? 'pos' : 'neg'}>{signed(s.deltaBody, 2)}</b>
                          </span>
                        ))}
                        。规则取位(进区段即发动)为 {signed(r.deltaBody, 2)} 马身,仅供对照。
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {rowIds.length === 0 && (
            <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)' }}>左侧搜索并点选技能后显示收益</td></tr>
          )}
        </tbody>
        {rowIds.length > 0 && (
          <tfoot>
            <tr>
              <td colSpan={4} className="left">
                <strong>{totalIsAverage ? '整套技能平均收益' : conditionalReference ? '整套技能参考收益' : '整套技能收益'}</strong>
                <div className="meta">
                  {keepsRecovery ? '只保留正向回复及发动记录' : '不带技能'} → 当前启用的整套技能
                </div>
                <div className="meta">
                  {totalIsAverage ? '参考轨迹的完赛时间' : '完赛时间'}{' '}
                  {labelTime(report.fullTimeSec + report.totalDeltaSec)} → {labelTime(report.fullTimeSec)}
                </div>
              </td>
              <td>{signed(report.totalExpectedBody ?? report.totalDeltaBody, 2)} 马身
                <div className="meta">{signed(report.totalExpectedSec ?? report.totalDeltaSec, 3)} 秒</div>
              </td>
            </tr>
          </tfoot>
        )}
      </table>
      </div>
      <p className="note">
        计算马身收益时，对照组保留正向体力回复和技能发动记录，只移除该技能的其他效果。纯回复技能的马身收益为 0，回复量仍计入体力曲线和耐力判定。
        绿底「存速 +x」= 进入末脚那一帧该项速度加成仍在生效:它把起步速度抬高了 x,终盘加速段(约 10s)因此缩短,
        所以同样数值越靠近末脚起点收益越大;在末脚起点之后才发动、又在爬到原上限前结束的技能,加速段会把它吃掉(收益≈0)。
        标「被依赖」的技能，从牌组里删掉会连带失去依赖它的技能。
        手动指定位置时，仍须满足当时的末脚状态和技能前提。带冷却技能的后续发动按原规则判定。
        「平均」来自多组模拟。时机取决于临场事件的技能采用均匀位置情景，默认假设发动一次。该情景值供试算参考。图中发动标记和「逐次」使用参考轨迹。
        固定位置技能也会随其他技能的发动位置产生联动区间。赛道条显示一条参考轨迹。
        同场多次发动的技能(带冷却)标「逐次」,点击展开每一次各值多少马身。
      </p>
    </div>
  );
}
