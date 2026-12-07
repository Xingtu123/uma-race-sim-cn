import { useEffect, useMemo, useState } from 'react';
import { realStraights } from '@uma-race-sim/engine';
import type { Course, RunnerConfig, Stats } from '@uma-race-sim/engine';
import { AblationTable } from './components/AblationTable';
import { SkillPicker } from './components/SkillPicker';
import { CompetitionLineup } from './components/CompetitionLineup';
import { SkillRanking } from './components/SkillRanking';
import { TrackBar } from './components/TrackBar';
import { COMPETITIONS, COMPETITION_TACTICS, type Competition, type CompetitionEnvironment, type CompetitionTactic } from './lib/competition';
import { readCompetitionSkillTrial, writeCompetitionSkillTrial } from './lib/savedConfig';
import { useSkillTrial } from './lib/useSkillTrial';
import { isHintLevel, type HintLevels } from './lib/skillPoints';
import {
  APTITUDES, DEFAULT_CONFIG, GROUND_LABEL, MOTIVATION_LABEL, SEASON_LABEL, TACTIC_LABEL,
  WEATHER_LABEL, buildRunner, findCourse,
} from './lib/sim';
import './competition.css';

const SECTIONS = { course: '赛道概览', ranking: '技能排行', lineup: '阵容配卡' } as const;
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
  const [surfaceAptitude, setSurfaceAptitude] = useState(DEFAULT_CONFIG.surfaceAptitude);
  const [motivation, setMotivation] = useState(DEFAULT_CONFIG.motivation);
  const [hintLevels, setHintLevels] = useState<HintLevels>({});
  const [trial, setTrial] = useState(() => readCompetitionSkillTrial(event.id, course));
  useEffect(() => writeCompetitionSkillTrial(event.id, trial), [event.id, trial]);
  const runners = useMemo(() => new Map(COMPETITION_TACTICS.map(style => [style, buildRunner({
    ...DEFAULT_CONFIG, ...environment, tactic: style, stats, distanceAptitude, surfaceAptitude, motivation,
  })])), [environment, stats, distanceAptitude, surfaceAptitude, motivation]);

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
        <CompetitionCourseTrial course={course} runner={runners.get(tactic)!} tactic={tactic} onTacticChange={setTactic}
          environment={environment} environmentSource={event.environmentSource}
          onEnvironmentChange={environmentEditable ? setAdjustedEnvironment : undefined}
          skillIds={trial.skillIds} chosenPositions={trial.chosenPositions}
          onSkillsChange={skillIds => setTrial(current => ({
            skillIds,
            chosenPositions: new Map([...current.chosenPositions].filter(([id]) => skillIds.includes(id))),
          }))}
          onPositionChange={(id, meter) => setTrial(current => {
            if (current.chosenPositions.get(id) === meter) return current;
            const chosenPositions = new Map(current.chosenPositions);
            if (meter === undefined) chosenPositions.delete(id);
            else chosenPositions.set(id, meter);
            return { ...current, chosenPositions };
          })} />
      )}

      <section className="competition-ranking" hidden={section !== 'ranking'} aria-label="大赛四跑法排行">
        <div className="panel competition-reference">
          <h2>排行参考配置</h2>
          <div className="competition-nav" role="group" aria-label="排行跑法">
            {COMPETITION_TACTICS.map(value => <button key={value} type="button" aria-pressed={tactic === value}
              onClick={() => setTactic(value)}>{TACTIC_LABEL[value]}</button>)}
          </div>
          <div className="competition-controls">
            {(Object.keys(STAT_LABELS) as (keyof Stats)[]).map(key => (
              <label key={key}>{STAT_LABELS[key]} <input type="number" min={1} max={2400} value={stats[key]}
                onChange={e => {
                  const value = Math.min(2400, Math.max(1, Number(e.target.value) || 1));
                  setStats(current => current[key] === value ? current : { ...current, [key]: value });
                }} /></label>
            ))}
            <label>距离适性 <select value={distanceAptitude} onChange={e => setDistanceAptitude(e.target.value as typeof distanceAptitude)}>
              {APTITUDES.map(value => <option key={value}>{value}</option>)}
            </select></label>
            <label>场地适性 <select value={surfaceAptitude} onChange={e => setSurfaceAptitude(e.target.value as typeof surfaceAptitude)}>
              {APTITUDES.map(value => <option key={value}>{value}</option>)}
            </select></label>
            <label>干劲 <select value={motivation} onChange={e => setMotivation(e.target.value as typeof motivation)}>
              {Object.entries(MOTIVATION_LABEL).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select></label>
          </div>
        </div>
        <SkillRanking course={course} runner={runners.get(tactic)!} selected={[]} hintLevels={hintLevels}
          onHintChange={(id, level) => {
            if (isHintLevel(level)) setHintLevels(current => ({ ...current, [id]: level }));
          }} />
      </section>

      <div hidden={section !== 'lineup'}>
        <CompetitionLineup competition={event} course={course} runners={runners} active={section === 'lineup'} onRank={next => { setTactic(next); setSection('ranking'); }} />
      </div>
    </>
  );
}

function CompetitionCourseTrial({
  course, runner, tactic, onTacticChange, environment, environmentSource, onEnvironmentChange,
  skillIds, chosenPositions, onSkillsChange, onPositionChange,
}: {
  course: Course;
  runner: RunnerConfig;
  tactic: CompetitionTactic;
  onTacticChange: (value: CompetitionTactic) => void;
  environment: CompetitionEnvironment;
  environmentSource: string;
  onEnvironmentChange?: (value: CompetitionEnvironment) => void;
  skillIds: readonly string[];
  chosenPositions: ReadonlyMap<string, number>;
  onSkillsChange: (ids: readonly string[]) => void;
  onPositionChange: (id: string, meter: number | undefined) => void;
}): JSX.Element {
  const [hoverMeter, setHoverMeter] = useState<number | null>(null);
  const { result, report, skillOrder, manualPositions, describePoint } = useSkillTrial(course, runner, skillIds, chosenPositions);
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
          <div className="competition-controls">
            <label>试算跑法 <select value={tactic} onChange={event => {
              const style = COMPETITION_TACTICS.find(value => value === event.target.value);
              if (style !== undefined) onTacticChange(style);
            }}>
              {COMPETITION_TACTICS.map(value => <option key={value} value={value}>{TACTIC_LABEL[value]}</option>)}
            </select></label>
          </div>
        </div>
        <TrackBar course={course} tall activations={result.activations} skillOrder={skillOrder}
          spurtStartMeter={result.spurtStartMeter} spurtStartSec={result.spurtStartSec} exhaustedAtMeter={result.exhaustedAtMeter}
          hoverMeter={hoverMeter} onHover={setHoverMeter} describePoint={describePoint} />
        <dl className="competition-metrics">
          <div><dt>中盘起点</dt><dd>{course.phaseBounds.midStart} 米</dd></div>
          <div><dt>终盘起点</dt><dd>{course.phaseBounds.lateStart} 米</dd></div>
          {lastCorner !== undefined && <div><dt>最终弯道</dt><dd>{lastCorner.start}–{lastCorner.end} 米</dd></div>}
          {lastStraight !== undefined && <div><dt>最终直线起点</dt><dd>{lastStraight[0]} 米</dd></div>}
        </dl>
        <p className="note competition-environment-source">默认环境参考<a href={environmentSource}
          target="_blank" rel="noopener noreferrer">日服同赛道往期公告</a>，简中服正式环境待确认。</p>
      </section>
      <section className="panel competition-skill-trial" aria-labelledby="competition-skill-trial-heading">
        <h2 id="competition-skill-trial-heading">技能试算</h2>
        <SkillPicker selected={skillIds} onChange={onSkillsChange} course={course} runner={runner} />
        {report === null ? <p className="note">尚未选择技能。搜索并添加后可查看发动位置和马身收益。</p> : (
          <>
            <h2>每技能马身收益</h2>
            <AblationTable report={report} course={course} manualPositions={manualPositions} onPositionChange={onPositionChange} />
          </>
        )}
      </section>
    </>
  );
}

export function CompetitionPreview(): JSX.Element {
  const [id, setId] = useState(COMPETITIONS[0]!.id);
  const event = COMPETITIONS.find(item => item.id === id) ?? COMPETITIONS[0]!;
  return (
    <div className="app competition-preview">
      {COMPETITIONS.length > 1 && <label className="competition-select">选择赛事
        <select value={event.id} onChange={e => setId(e.target.value)}>
          {COMPETITIONS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
      <CompetitionEvent key={event.id} event={event} />
    </div>
  );
}
