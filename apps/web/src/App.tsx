import { useEffect, useMemo, useState } from 'react';
import { BODY_LENGTH_METERS, simulate } from '@uma-race-sim/engine';
import type { SimResult } from '@uma-race-sim/engine';
import { AblationTable } from './components/AblationTable';
import { Chart } from './components/Chart';
import { ConfigPanel } from './components/ConfigPanel';
import { SkillRanking } from './components/SkillRanking';
import { TrackBar } from './components/TrackBar';
import { MAX_SELECTED_SKILLS, buildRunner, findCourse, fmtSec, type UiConfig } from './lib/sim';
import { useSkillTrial } from './lib/useSkillTrial';
import { defaultSavedConfig, readSavedConfig, toggleTrialSkill, writeSavedConfig } from './lib/savedConfig';
import type { HintLevel } from './lib/skillPoints';
import { availableTactic, baseSkillId, findCharacter, skillBranches } from './lib/characters';

function signedBodies(value: number): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
}

export function App(): JSX.Element {
  const [savedConfig, setSavedConfig] = useState(readSavedConfig);
  const { config, chosenPositions, disabledSkillIds, hintLevels } = savedConfig;
  const [resetVersion, setResetVersion] = useState(0);
  useEffect(() => writeSavedConfig(savedConfig), [savedConfig]);
  /** 两图联动悬停:赛道条与曲线图共享的全局悬停距离(null = 无悬停) */
  const [hoverMeter, setHoverMeter] = useState<number | null>(null);
  /** 曲线图绘图区 bbox 上报(仅作赛道条几何重测量的触发器) */
  const [plotArea, setPlotArea] = useState<{ left: number; width: number } | undefined>(undefined);

  const course = useMemo(() => findCourse(config.courseId), [config.courseId]);
  const { stats, tactic, runawayCompetition, runawayAptitude, distanceAptitude, surfaceAptitude, motivation,
    groundCondition, weather, season, courseFix, healPlan, skillIds } = config;
  const character = findCharacter(config.characterId);
  const rankingRunner = useMemo(
    () => buildRunner({ stats, tactic, runawayCompetition, runawayAptitude, distanceAptitude, surfaceAptitude,
      motivation, groundCondition, weather, season, courseFix, healPlan, skillIds: [] }),
    [stats, tactic, runawayCompetition, runawayAptitude, distanceAptitude, surfaceAptitude,
      motivation, groundCondition, weather, season, courseFix, healPlan],
  );
  const { runner, skillOrder, manualPositions, result, report, soloRows, groupSteps, calculating, describePoint } =
    useSkillTrial(course, rankingRunner, skillIds, chosenPositions, disabledSkillIds, config.conditionalRates);

  const changeConfig = (next: UiConfig): void => {
    setSavedConfig(previous => ({
      ...previous,
      config: {
        ...next,
        tactic: availableTactic(next.tactic, next.characterId),
        characterAddedSkillIds: next.characterAddedSkillIds?.filter(id => next.skillIds.includes(id)),
      },
      chosenPositions: next.courseId !== previous.config.courseId ? new Map()
        : next.skillIds !== previous.config.skillIds
          ? new Map([...previous.chosenPositions].filter(([id]) => next.skillIds.includes(id)))
          : previous.chosenPositions,
      disabledSkillIds: previous.disabledSkillIds.filter(id => next.skillIds.includes(id)),
    }));
  };

  const selectCharacter = (id: string | undefined): boolean => {
    if (id === config.characterId) return true;
    const card = findCharacter(id);
    const owned = new Set(config.characterAddedSkillIds);
    const manual = skillIds.filter(skillId => !owned.has(skillId));
    const manualBases = new Set(manual.map(baseSkillId));
    const gold = card?.gold.filter(group => !group.evolutions.some(route => manualBases.has(route))) ?? [];
    const desired = [...(card?.unique ?? []), ...gold.map(group => group.id)].flatMap(skillBranches);
    const added = [...new Set(desired)].filter(skillId => !manual.includes(skillId));
    if (manual.length + added.length > MAX_SELECTED_SKILLS) return false;
    changeConfig({ ...config, characterId: card?.id, characterAddedSkillIds: added, skillIds: [...manual, ...added] });
    return true;
  };

  const selectEvolution = (goldId: string, nextBaseId: string): boolean => {
    const group = character?.gold.find(gold => gold.id === goldId);
    if (group === undefined || (nextBaseId !== goldId && !group.evolutions.includes(nextBaseId))) return false;
    const family = new Set([group.id, ...group.evolutions]);
    const first = skillIds.findIndex(id => family.has(baseSkillId(id)));
    const nextSkills = skillIds.filter(id => !family.has(baseSkillId(id)));
    const replacement = skillBranches(nextBaseId);
    if (first < 0 || replacement.length === 0 || nextSkills.length + replacement.length > MAX_SELECTED_SKILLS) return false;
    nextSkills.splice(first, 0, ...replacement);
    const characterAddedSkillIds = (config.characterAddedSkillIds ?? []).filter(id => !family.has(baseSkillId(id)));
    changeConfig({ ...config, skillIds: nextSkills, characterAddedSkillIds: [...characterAddedSkillIds, ...replacement] });
    return true;
  };

  const changeHintLevel = (id: string, level: HintLevel): void => {
    setSavedConfig(previous => {
      const hintLevels = { ...previous.hintLevels };
      if (level === 0) delete hintLevels[id];
      else hintLevels[id] = level;
      return { ...previous, hintLevels };
    });
  };

  const changePosition = (id: string, meter: number | undefined): void => {
    setSavedConfig(previous => {
      if (previous.chosenPositions.get(id) === meter) return previous;
      const next = new Map(previous.chosenPositions);
      if (meter === undefined) next.delete(id);
      else next.set(id, meter);
      return { ...previous, chosenPositions: next };
    });
  };

  const addRankedSkill = (ids: readonly string[]): void => {
    setSavedConfig(previous => {
      const selected = previous.config.skillIds;
      const missing = ids.filter(id => !selected.includes(id));
      if (missing.length === 0 || selected.length + missing.length > MAX_SELECTED_SKILLS) return previous;
      return { ...previous, config: { ...previous.config, skillIds: [...selected, ...missing] } };
    });
  };

  const resetConfig = (): void => {
    setSavedConfig(defaultSavedConfig());
    setHoverMeter(null);
    setResetVersion(version => version + 1);
  };

  /** 适性 S↔A 马身差:同配置下分别以 S/A 模拟(距离适性影响终盘/末脚速度与加速度,场地适性影响加速度) */
  const aptCompare = useMemo(() => {
    const options = { manualPositions, recordTrajectory: false };
    const distS = simulate(course, { ...runner, distanceAptitude: 'S' }, options);
    const distA = simulate(course, { ...runner, distanceAptitude: 'A' }, options);
    const surfS = simulate(course, { ...runner, surfaceAptitude: 'S' }, options);
    const surfA = simulate(course, { ...runner, surfaceAptitude: 'A' }, options);
    const diff = (s: SimResult, a: SimResult) =>
      ((a.finishTimeSec - s.finishTimeSec) * s.spurtTargetSpeed) / BODY_LENGTH_METERS;
    return { distance: diff(distS, distA), surface: diff(surfS, surfA) };
  }, [course, runner, manualPositions]);

  /**
   * 完赛体力参考:探针模拟允许体力降至负值，所需 HP = maxHp − min(hp)。
   * 参考线 = 所需 ×1.04(判定余量)×1.05(默认安全余量)。
   * 到达度 = maxHp / 回避线;结论:≥100% 余量充足 / 实际能跑完但 <100% 无余量 / 否则耐力不足。
   */
  const staminaJudge = useMemo(() => {
    const probe = simulate(course, runner, { manualPositions, ignoreExhaustion: true });
    const requiredHp = (run: SimResult): number => run.maxHp - run.hp.reduce((min, hp) => Math.min(min, hp), run.maxHp);
    const required = requiredHp(probe);
    const competitionExtraRequired = probe.runawayCompetition === undefined ? undefined
      : required - requiredHp(simulate(course, { ...runner, runawayCompetition: 'none' }, { manualPositions, ignoreExhaustion: true }));
    const avoidLine = required * 1.04 * 1.05;
    const reach = (result.maxHp / avoidLine) * 100;
    const margin = result.maxHp - avoidLine;
    const verdict: 'safe' | 'tight' | 'short' =
      reach >= 100 ? 'safe' : required <= result.maxHp ? 'tight' : 'short';
    return { required, avoidLine, reach, margin, verdict, competitionExtraRequired };
  }, [course, runner, manualPositions]);

  const activatedCount = result.activations.length;

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-heading">
          <h1>uma-race-sim · 赛马娘赛道模拟器</h1>
          <span className="sub">
            单马确定性期望模型 · 赛道补正按门槛属性自动计算 · 与游戏实录基准偏差 0.26s · v0.3 开发版
          </span>
        </div>
        <button className="reset-config" type="button" onClick={resetConfig}>重置配置</button>
      </header>

      <div className="result-summary">
        <span className="big">{fmtSec(result.finishTimeSec)}</span>
        <span className="item">{report?.mcDraws === undefined ? '完赛时间' : '参考完赛时间'}({result.finishTimeSec.toFixed(2)}s)</span>
        <span className="item">
          赛道 <b>{course.name}</b>
        </span>
        <span className="item">
          技能发动 <b>{activatedCount}/{runner.skills.length}</b>
        </span>
        <span className="item warn">
          {result.exhaustedAtMeter === null ? '体力未耗尽' : `体力耗尽 @ ${Math.round(result.exhaustedAtMeter)}m`}
        </span>
        {result.runawayCompetition !== undefined && (
          <span className="item" title="按约 150 米开始、对手未提前拉开距离的争位情景估算。耗体是该区间总消耗，不温存额外需求是与同配置单大逃相比的差额。">
            大逃争位 <b>{Math.round(result.runawayCompetition.startMeter)}–{Math.round(result.runawayCompetition.endMeter)} 米</b>
            {' · '}耗体 <b>{Math.round(result.runawayCompetition.hpSpent)} HP</b>
            {staminaJudge.competitionExtraRequired !== undefined && (
              <> · 不温存额外需求 <b>{staminaJudge.competitionExtraRequired >= 0 ? '+' : ''}
                {Math.round(staminaJudge.competitionExtraRequired)} HP</b></>
            )}
          </span>
        )}
        {!calculating && report !== null && (
          <span className="item">
            {report.totalExpectedBody !== undefined ? '全技能平均收益'
              : runner.skills.some(skill => skill.conditionalPosition) ? '全技能参考收益' : '全技能总收益'} <b className={(report.totalExpectedBody ?? report.totalDeltaBody) >= 0 ? 'pos' : 'neg'}>
              {(report.totalExpectedBody ?? report.totalDeltaBody) >= 0 ? '+' : ''}
              {(report.totalExpectedBody ?? report.totalDeltaBody).toFixed(2)}
            </b> 马身(约)
          </span>
        )}
        <span className="item" title="同配置下分别以适性 S 与 A 模拟:距离适性影响终盘/末脚速度与加速度,场地适性影响加速度;正值 = S 比 A 快">
          适性 S−A:距离 <b>{signedBodies(aptCompare.distance)}</b> / 场地{' '}
          <b>{signedBodies(aptCompare.surface)}</b> 马身
        </span>
        <span
          className={`item ${staminaJudge.verdict === 'safe' ? '' : 'warn'}`}
          title={
            '完赛体力参考：不考虑耗尽减速时的所需 HP ' +
            `${Math.round(staminaJudge.required)} × 1.04(判定余量) × 1.05(安全余量) = 参考线 ` +
            `${Math.round(staminaJudge.avoidLine)};体力上限 ${Math.round(result.maxHp)};` +
            '到达度 = 上限/参考线，≥100% 判定余量充足。'
          }
        >
          耐力判定{' '}
          <b className={staminaJudge.verdict === 'safe' ? 'pos' : staminaJudge.verdict === 'tight' ? '' : 'neg'}>
            {staminaJudge.verdict === 'safe' ? '余量充足' : staminaJudge.verdict === 'tight' ? '无余量' : '耐力不足'}
          </b>{' '}
          ({staminaJudge.margin >= 0 ? '+' : ''}
          {Math.round(staminaJudge.margin)}HP · 到达度 {staminaJudge.reach.toFixed(1)}%)
        </span>
      </div>

      <div className="layout">
        <ConfigPanel key={resetVersion} config={config} onChange={changeConfig} onCharacterSelect={selectCharacter} />

        <div className="race-panels">
          <section className="panel">
            <h2>赛道条(弯道 / 坡度 / 阶段 / 技能发动位置,与下图按距离对齐)</h2>
            <TrackBar
              course={course}
              activations={result.activations}
              spurtStartMeter={result.spurtStartMeter}
              spurtStartSec={result.spurtStartSec}
              exhaustedAtMeter={result.exhaustedAtMeter}
              staminaConservationAtMeter={result.staminaConservationAtMeter}
              skillOrder={skillOrder}
              hoverMeter={hoverMeter}
              onHover={setHoverMeter}
              align={plotArea}
              describePoint={describePoint}
            />
          </section>

          <section className="panel">
            <Chart distance={course.distance} result={result} hoverMeter={hoverMeter} onHover={setHoverMeter} onPlotArea={setPlotArea} />
          </section>

          <section className="panel skill-gain-panel">
            <div className="skill-gain-heading">
              <h2>每技能马身收益</h2>
              <div className="aptitude-gains" aria-label="适性 S 对比 A">
                <span title="固定当前属性、技能及手动发动位置，只改场地适性，以 S 相对 A 节省的时间换算马身。">
                  场地 S（对比 A） <b className={aptCompare.surface >= 0 ? 'pos' : 'neg'}>
                    {signedBodies(aptCompare.surface)} 马身
                  </b>
                </span>
                <span title="固定当前属性、技能及手动发动位置，只改距离适性，以 S 相对 A 节省的时间换算马身。">
                  距离 S（对比 A） <b className={aptCompare.distance >= 0 ? 'pos' : 'neg'}>
                    {signedBodies(aptCompare.distance)} 马身
                  </b>
                </span>
              </div>
            </div>
            {calculating && <p className="note" role="status">正在更新技能收益…</p>}
            {report !== null ? (
              <AblationTable key={course.id} report={report} course={course} trajectory={result} manualPositions={manualPositions}
                soloRows={soloRows} groupSteps={groupSteps}
                skillOrder={skillOrder} disabledSkillIds={disabledSkillIds} chosenPositions={chosenPositions}
                onSkillToggle={id => setSavedConfig(current => ({
                  ...current, disabledSkillIds: toggleTrialSkill(current.config.skillIds, current.disabledSkillIds, id),
                }))}
                characterGold={character?.gold} conditionalRates={config.conditionalRates}
                onEvolutionSelect={selectEvolution} onPositionChange={changePosition} />
            ) : !calculating && (
              <p className="note">在左侧搜索并点选技能后,这里显示每个技能的发动位置与马身收益。</p>
            )}
          </section>
        </div>
        <SkillRanking key={resetVersion} course={course} runner={rankingRunner} selected={skillIds}
          hintLevels={hintLevels} conditionalRates={config.conditionalRates} onHintChange={changeHintLevel} onAdd={addRankedSkill} />
      </div>

      <p className="disclaimer">
        由 星途 参考 mioX 的 github 开源项目 通过 AI 进行更新维护,仅供个人测试使用,非官方同人开源工具(GPL-3.0),与 Cygames/bilibili 无关;《赛马娘 Pretty Derby》名称与商标归各权利方所有。
        数据来源:公开解包数据与社区攻略资料整理;数值仅作育成参考。随机机制(焦躁/追比/多马阻挡等)不参与 v0.1 计算,近似项已在界面标注。
      </p>
    </div>
  );
}
