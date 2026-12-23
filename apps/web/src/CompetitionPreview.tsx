import { TacticOptions, tacticHint } from './components/TacticOptions';
import { CourseInfo } from './components/CourseInfo';
import { compatibleSkills } from './lib/characters';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { realStraights } from '@uma-race-sim/engine';
import type { Course, RunnerConfig, Stats } from '@uma-race-sim/engine';
import { AblationTable } from './components/AblationTable';
import { Chart } from './components/Chart';
import { SkillPicker } from './components/SkillPicker';
import { CompetitionLineup } from './components/CompetitionLineup';
import { SkillRanking } from './components/SkillRanking';
import { TrackBar } from './components/TrackBar';
import { COMPETITION_HREF, COMPETITIONS, COMPETITION_TACTICS, type Competition, type CompetitionEnvironment, type CompetitionTactic } from './lib/competition';
import { readCompetitionSkillTrial, toggleTrialSkill, writeCompetitionSkillTrial } from './lib/savedConfig';
import { useSkillTrial } from './lib/useSkillTrial';
import { isHintLevel, type HintLevels } from './lib/skillPoints';
import {
  APTITUDES, DEFAULT_CONFIG, GROUND_LABEL, MAX_SELECTED_SKILLS, MOTIVATION_LABEL, SEASON_LABEL, TACTIC_LABEL,
  WEATHER_LABEL, buildRunner, findCourse,
} from './lib/sim';
import './competition.css';

const SECTIONS = { course: '赛道概览', lineup: '阵容配卡', ranking: '技能排行' } as const;
type Section = keyof typeof SECTIONS;
const STAT_LABELS: Record<keyof Stats, string> = { speed: '速度', stamina: '耐力', power: '力量', guts: '根性', wisdom: '智力' };

export function CompetitionEvent({ event }: { event: Competition }): JSX.Element {
  const course = findCourse(event.courseId);
  const [section, setSection] = useState<Section>('course');
  const [tactic, setTactic] = useState<CompetitionTactic>('nige');
  const [adjustedEnvironment, setAdjustedEnvironment] = useState(event.environment);
  const environmentEditable = event.format === 'loh';
  const environment = environmentEditable ? adjustedEnvironment : event.environment;
  const [stats, setStats] = useState(DEFAULT_CONFIG.stats);
  const [distanceAptitude, setDistanceAptitude] = useState(DEFAULT_CONFIG.distanceAptitude);
  const [tacticAptitude, setTacticAptitude] = useState<typeof DEFAULT_CONFIG.distanceAptitude>('A');
  const [surfaceAptitude, setSurfaceAptitude] = useState(DEFAULT_CONFIG.surfaceAptitude);
  const [motivation, setMotivation] = useState(DEFAULT_CONFIG.motivation);
  const [hintLevels, setHintLevels] = useState<HintLevels>({});
  const [trial, setTrial] = useState(() => readCompetitionSkillTrial(event.id, course));
  const trialHeading = useRef<HTMLHeadingElement>(null);
  const scrollToTrial = useRef(false);
  useEffect(() => writeCompetitionSkillTrial(event.id, trial), [event.id, trial]);
  useEffect(() => {
    if (section === 'course' && scrollToTrial.current) {
      scrollToTrial.current = false;
      trialHeading.current?.focus({ preventScroll: true });
      trialHeading.current?.scrollIntoView({ block: 'start' });
    }
  }, [section]);
  const runners = useMemo(() => new Map(COMPETITION_TACTICS.map(style => [style, buildRunner({
    ...DEFAULT_CONFIG, ...environment, tactic: style, stats, distanceAptitude, surfaceAptitude, tacticAptitude, motivation,
  })])), [environment, stats, distanceAptitude, surfaceAptitude, tacticAptitude, motivation]);

  function addTrialSkills(ids: readonly string[]): boolean {
    const skillIds = compatibleSkills([...trial.skillIds, ...ids]);
    if (skillIds.length > MAX_SELECTED_SKILLS) return false;
    setTrial(current => ({ ...current, skillIds }));
    return true;
  }

  const referenceFields = <>
    {(Object.keys(STAT_LABELS) as (keyof Stats)[]).map(key => (
      <label key={key}>{STAT_LABELS[key]} <input type="number" min={1} max={2400} value={stats[key]}
        onChange={event => {
          const value = Math.min(2400, Math.max(1, Number(event.target.value) || 1));
          setStats(current => current[key] === value ? current : { ...current, [key]: value });
        }} /></label>
    ))}
    <label>距离适性 <select value={distanceAptitude} onChange={event => setDistanceAptitude(event.target.value as typeof distanceAptitude)}>
      {APTITUDES.map(value => <option key={value}>{value}</option>)}
    </select></label>
    <label>跑法适性 <select title={tacticHint} value={tacticAptitude} onChange={event => setTacticAptitude(event.target.value as typeof tacticAptitude)}>
              <TacticOptions />
            </select></label>
            <label>场地适性 <select value={surfaceAptitude} onChange={event => setSurfaceAptitude(event.target.value as typeof surfaceAptitude)}>
      {APTITUDES.map(value => <option key={value}>{value}</option>)}
    </select></label>
    <label>干劲 <select value={motivation} onChange={event => setMotivation(event.target.value as typeof motivation)}>
      {Object.entries(MOTIVATION_LABEL).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select></label>
  </>;

  return (
    <>
      <header className="competition-header">
        <h1>
          {event.banner === undefined ? event.name :
            <img className="competition-banner" src={event.banner.image} alt={event.banner.alt} />}
        </h1>
        {event.banner !== undefined && <a className="competition-banner-source" href={event.banner.sourceUrl}
          target="_blank" rel="noopener noreferrer">{event.banner.sourceLabel} ↗</a>}
      </header>
      <nav className="competition-nav" aria-label="大赛预览栏目">
        {(Object.keys(SECTIONS) as Section[]).map(key => (
          <button type="button" key={key} aria-pressed={section === key} onClick={() => setSection(key)}>{SECTIONS[key]}</button>
        ))}
      </nav>

      {section === 'course' && (
        <CompetitionCourseTrial course={course} runner={runners.get(tactic)!} runnerControls={
          <div className="competition-controls competition-course-runner" role="group" aria-label="赛道试算配置">
            {referenceFields}
            <label>跑法 <select value={tactic} onChange={event => {
              const style = COMPETITION_TACTICS.find(value => value === event.target.value);
              if (style !== undefined) setTactic(style);
            }}>
              {COMPETITION_TACTICS.map(value => <option key={value} value={value}>{TACTIC_LABEL[value]}</option>)}
            </select></label>
          </div>
        }
          environment={environment} environmentSource={event.environmentSource}
          environmentSourceLabel={event.environmentSourceLabel}
          onEnvironmentChange={environmentEditable ? setAdjustedEnvironment : undefined}
          trialHeading={trialHeading} skillIds={trial.skillIds} chosenPositions={trial.chosenPositions}
          disabledSkillIds={trial.disabledSkillIds}
          onSkillToggle={id => setTrial(current => ({
            ...current, disabledSkillIds: toggleTrialSkill(current.skillIds, current.disabledSkillIds, id),
          }))}
          onSkillsChange={skillIds => setTrial(current => ({
            skillIds,
            chosenPositions: new Map([...current.chosenPositions].filter(([id]) => skillIds.includes(id))),
            disabledSkillIds: current.disabledSkillIds.filter(id => skillIds.includes(id)),
          }))}
          onPositionChange={(id, meter) => setTrial(current => {
            if (current.chosenPositions.get(id) === meter) return current;
            const chosenPositions = new Map(current.chosenPositions);
            if (meter === undefined) chosenPositions.delete(id);
            else chosenPositions.set(id, meter);
            return { ...current, chosenPositions };
          })} />
      )}

      <div hidden={section !== 'lineup'}>
        <CompetitionLineup competition={event} course={course} runners={runners} active={section === 'lineup'}
          onRank={next => { setTactic(next); setSection('ranking'); }}
          onImportSkills={(ids, style) => {
            if (!addTrialSkills(ids)) return false;
            scrollToTrial.current = true;
            setTactic(style);
            setSection('course');
            return true;
          }} />
      </div>

      <section className="competition-ranking" hidden={section !== 'ranking'} aria-label="大赛四跑法排行">
        <div className="panel competition-reference">
          <h2>排行参考配置</h2>
          <div className="competition-nav" role="group" aria-label="排行跑法">
            {COMPETITION_TACTICS.map(value => <button key={value} type="button" aria-pressed={tactic === value}
              onClick={() => setTactic(value)}>{TACTIC_LABEL[value]}</button>)}
          </div>
          <div className="competition-controls">{referenceFields}</div>
        </div>
        <SkillRanking course={course} runner={runners.get(tactic)!} selected={trial.skillIds} hintLevels={hintLevels}
          onAdd={addTrialSkills}
          onHintChange={(id, level) => {
            if (isHintLevel(level)) setHintLevels(current => ({ ...current, [id]: level }));
          }} />
      </section>

    </>
  );
}

function CompetitionCourseTrial({
  course, runner, runnerControls, environment, environmentSource, environmentSourceLabel, onEnvironmentChange,
  trialHeading, skillIds, chosenPositions, disabledSkillIds, onSkillToggle, onSkillsChange, onPositionChange,
}: {
  course: Course;
  runner: RunnerConfig;
  runnerControls: ReactNode;
  environment: CompetitionEnvironment;
  environmentSource: string;
  environmentSourceLabel: string;
  onEnvironmentChange?: (value: CompetitionEnvironment) => void;
  trialHeading: Ref<HTMLHeadingElement>;
  skillIds: readonly string[];
  chosenPositions: ReadonlyMap<string, number>;
  disabledSkillIds: readonly string[];
  onSkillToggle: (id: string) => void;
  onSkillsChange: (ids: readonly string[]) => void;
  onPositionChange: (id: string, meter: number | undefined) => void;
}): JSX.Element {
  const [hoverMeter, setHoverMeter] = useState<number | null>(null);
  const [plotArea, setPlotArea] = useState<{ left: number; width: number }>();
  const [resetVersion, setResetVersion] = useState(0);
  const { runner: trialRunner, result, report, soloRows, groupSteps, skillOrder, manualPositions, calculating, describePoint } =
    useSkillTrial(course, runner, skillIds, chosenPositions, disabledSkillIds);
  const lastCorner = course.corners.at(-1);
  const lastStraight = realStraights(course).at(-1);

  return (
    <>
      <section className="panel competition-course" aria-labelledby="competition-course-heading">
        <div className="competition-course-heading">
          <div className="competition-course-info">
            <h2 id="competition-course-heading">{course.name}</h2>
            <fieldset className="competition-controls competition-environment" aria-label="试算环境"
              disabled={onEnvironmentChange === undefined}>
              <label>场地状态 <select value={environment.groundCondition} onChange={e => onEnvironmentChange?.({
                ...environment, groundCondition: Number(e.target.value) as CompetitionEnvironment['groundCondition'],
              })}>
                {Object.entries(GROUND_LABEL).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select></label>
              <label>天气 <select value={environment.weather} onChange={e => onEnvironmentChange?.({
                ...environment, weather: Number(e.target.value) as CompetitionEnvironment['weather'],
              })}>
                {Object.entries(WEATHER_LABEL).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select></label>
              <label>季节 <select value={environment.season} onChange={e => onEnvironmentChange?.({
                ...environment, season: Number(e.target.value) as CompetitionEnvironment['season'],
              })}>
                {Object.entries(SEASON_LABEL).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select></label>
            </fieldset>
          </div>
          {runnerControls}
        </div>
        <CourseInfo course={course} environment={environment} />
        <TrackBar course={course} tall activations={result.activations} skillOrder={skillOrder}
          spurtStartMeter={result.spurtStartMeter} spurtStartSec={result.spurtStartSec} exhaustedAtMeter={result.exhaustedAtMeter}
          staminaConservationAtMeter={result.staminaConservationAtMeter}
          hoverMeter={hoverMeter} onHover={setHoverMeter} align={plotArea} describePoint={describePoint} />
        <Chart distance={course.distance} result={result} hoverMeter={hoverMeter} onHover={setHoverMeter} onPlotArea={setPlotArea} />
        <dl className="competition-metrics">
          <div><dt>中盘起点</dt><dd>{course.phaseBounds.midStart} 米</dd></div>
          <div><dt>终盘起点</dt><dd>{course.phaseBounds.lateStart} 米</dd></div>
          {lastCorner !== undefined && <div><dt>最终弯道</dt><dd>{lastCorner.start}–{lastCorner.end} 米</dd></div>}
          {lastStraight !== undefined && <div><dt>最终直线起点</dt><dd>{lastStraight[0]} 米</dd></div>}
        </dl>
        <p className="note competition-environment-source">默认环境参考<a href={environmentSource}
          target="_blank" rel="noopener noreferrer">{environmentSourceLabel}</a>，简中服正式环境待确认。</p>
      </section>
      <section className="panel competition-skill-trial" aria-labelledby="competition-skill-trial-heading">
        <div className="competition-skill-trial-heading">
          <h2 id="competition-skill-trial-heading" ref={trialHeading} tabIndex={-1}>技能试算</h2>
          <button type="button" className="skill-action" onClick={() => {
            onSkillsChange([]);
            setResetVersion(version => version + 1);
          }}>重置技能试算</button>
        </div>
        <SkillPicker key={resetVersion} selected={skillIds} onChange={onSkillsChange} course={course} runner={runner} />
        {calculating && <p className="note" role="status">正在更新技能收益…</p>}
        {report === null ? !calculating && <p className="note">尚未选择技能。搜索并添加后可查看发动位置和马身收益。</p> : (
          <>
            <h2>每技能马身收益</h2>
            <AblationTable runner={trialRunner} report={report} course={course} trajectory={result} manualPositions={manualPositions} onPositionChange={onPositionChange}
              soloRows={soloRows} groupSteps={groupSteps}
              skillOrder={skillOrder} disabledSkillIds={disabledSkillIds} chosenPositions={chosenPositions} onSkillToggle={onSkillToggle} />
          </>
        )}
      </section>
    </>
  );
}

export function CompetitionPreview({ eventId }: { eventId?: string } = {}): JSX.Element {
  const event = COMPETITIONS.find(item => item.id === eventId);
  return (
    <div className="app competition-preview">
      {event === undefined ? (
        <section className="competition-gallery" aria-labelledby="competition-gallery-title">
          <h1 id="competition-gallery-title">选择大赛</h1>
          <ul className="competition-gallery-grid">
            {COMPETITIONS.map(item => (
              <li key={item.id}>
                <a className="competition-gallery-card" href={`${COMPETITION_HREF}/${item.id}`}>
                  {item.banner !== undefined && <span className="mode-label">{item.name}</span>}
                  {item.banner !== undefined && <img className="competition-gallery-banner" src={item.banner.image} alt="" />}
                  <div className="competition-gallery-caption">
                    <h2>{item.name}</h2>
                    <span>{item.layout} · {item.format === 'loh' ? '英杰集结战（LOH）' : '冠军集会'}</span>
                    {item.format === 'loh' && item.banner !== undefined && <span className="competition-gallery-source"> · {item.banner.sourceLabel}</span>}
                  </div>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <a className="toolbox-back competition-return" href={COMPETITION_HREF}>
            <span aria-hidden="true">←</span> 返回大赛选择
          </a>
          <CompetitionEvent key={event.id} event={event} />
        </>
      )}
    </div>
  );
}
