import { useMemo, useState } from 'react';
import { BODY_LENGTH_METERS, simulate, type Stats } from '@uma-race-sim/engine';
import { CharacterPicker } from './components/CharacterPicker';
import { SkillPicker } from './components/SkillPicker';
import { availableTactic, findCharacter, skillBranches } from './lib/characters';
import { readSavedConfig } from './lib/savedConfig';
import {
  APTITUDES, COURSES, DEFAULT_CONFIG, GROUND_LABEL, MAX_SELECTED_SKILLS, MOTIVATION_LABEL, SEASON_LABEL, TACTIC_LABEL,
  WEATHER_LABEL, buildRunner, findCourse, type UiConfig,
} from './lib/sim';

type Entry = Pick<UiConfig, 'stats' | 'tactic' | 'distanceAptitude' | 'surfaceAptitude' | 'motivation' | 'skillIds' | 'characterId' | 'characterAddedSkillIds'>;
const STAT_LABELS: Record<keyof Stats, string> = { speed: '速度', stamina: '耐力', power: '力量', guts: '根性', wisdom: '智力' };
const MAX_ENTRIES = 9;

function entryFrom(config: UiConfig): Entry {
  const { stats, tactic, distanceAptitude, surfaceAptitude, motivation, skillIds, characterId, characterAddedSkillIds } = config;
  return { stats, tactic, distanceAptitude, surfaceAptitude, motivation, skillIds, characterId, characterAddedSkillIds };
}

export function BatchRace(): JSX.Element {
  const [environment, setEnvironment] = useState(() => {
    const { courseId, groundCondition, weather, season } = readSavedConfig().config;
    return { courseId, groundCondition, weather, season };
  });
  const [entries, setEntries] = useState(() => [entryFrom(readSavedConfig().config), entryFrom(DEFAULT_CONFIG)]);
  const [active, setActive] = useState(0);
  const [results, setResults] = useState<ReturnType<typeof simulate>[]>([]);
  const [hasRun, setHasRun] = useState(false);
  const course = findCourse(environment.courseId);
  const entry = entries[active]!;
  const runner = useMemo(() => buildRunner({ ...environment, ...entry }), [environment, entry]);
  const best = Math.min(...results.map(result => result.finishTimeSec));

  function edit(patch: Partial<Entry>): void {
    setEntries(current => current.map((item, index) => index === active ? { ...item, ...patch } : item));
    setHasRun(false);
  }

  function selectCharacter(id: string | undefined): boolean {
    const character = findCharacter(id);
    const auto = character ? [...character.unique, ...character.gold.map(skill => skill.id)].flatMap(skillBranches) : [];
    const manual = entry.skillIds.filter(skill => !entry.characterAddedSkillIds?.includes(skill));
    const characterAddedSkillIds = [...new Set(auto.filter(skill => !manual.includes(skill)))];
    const skillIds = [...manual, ...characterAddedSkillIds];
    if (skillIds.length > MAX_SELECTED_SKILLS) return false;
    edit({ characterId: id, characterAddedSkillIds, skillIds, tactic: availableTactic(entry.tactic, id) });
    return true;
  }

  return <div className="app competition-preview">
    <h1>批量多位马娘比赛模拟</h1>
    <p className="note">在相同赛道和环境下独立模拟每套配置，比较完赛用时和体力。结果不包含马群交互。</p>
    <section className="panel competition-reference" aria-label="共同比赛环境">
      <div className="competition-controls">
        <label>赛道 <select value={course.id} onChange={event => {
          setEnvironment({ ...environment, courseId: event.target.value }); setHasRun(false);
        }}>{COURSES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {([['groundCondition', '场地状态', GROUND_LABEL], ['weather', '天气', WEATHER_LABEL],
          ['season', '季节', SEASON_LABEL]] as const).map(([key, label, options]) => (
          <label key={key}>{label} <select value={environment[key]} onChange={event => {
            setEnvironment({ ...environment, [key]: Number(event.target.value) }); setHasRun(false);
          }}>{Object.entries(options).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
        ))}
      </div>
    </section>
    <section className="panel competition-reference" aria-label="参赛配置">
      <div className="competition-nav">
        {entries.map((_, index) => <button key={index} type="button" aria-pressed={active === index}
          onClick={() => setActive(index)}>配置 {index + 1}</button>)}
        <button type="button" disabled={entries.length >= MAX_ENTRIES} onClick={() => {
          setEntries([...entries, entryFrom(DEFAULT_CONFIG)]); setActive(entries.length); setHasRun(false);
        }}>新增配置</button>
        <button type="button" disabled={entries.length <= 2} onClick={() => {
          setEntries(entries.filter((_, index) => index !== active));
          setActive(Math.min(active, entries.length - 2)); setHasRun(false);
        }}>移除当前配置</button>
        <button type="button" onClick={() => edit(entryFrom(readSavedConfig().config))}>载入模拟器配置</button>
      </div>
      <CharacterPicker key={active} selectedId={entry.characterId} onSelect={selectCharacter} />
      <div className="competition-controls">
        <label>跑法 <select value={entry.tactic} onChange={event => edit({ tactic: event.target.value as Entry['tactic'] })}>
          {Object.entries(TACTIC_LABEL).filter(([value]) =>
            availableTactic(value as Entry['tactic'], entry.characterId) === value)
            .map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select></label>
        {(['distanceAptitude', 'surfaceAptitude'] as const).map((key, index) => <label key={key}>
          {index === 0 ? '距离适性' : '场地适性'} <select value={entry[key]}
            onChange={event => edit({ [key]: event.target.value as Entry[typeof key] })}>
            {APTITUDES.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>)}
        <label>干劲 <select value={entry.motivation} onChange={event => edit({ motivation: event.target.value as Entry['motivation'] })}>
          {Object.entries(MOTIVATION_LABEL).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select></label>
        {Object.entries(STAT_LABELS).map(([name, label]) => {
          const stat = name as keyof Stats;
          return <label key={name}>{label} <input type="number" min={1} max={2400} value={entry.stats[stat]}
            onChange={event => edit({ stats: { ...entry.stats, [stat]: Math.min(2400, Math.max(1, Number(event.target.value) || 1)) } })} /></label>;
        })}
      </div>
      <SkillPicker key={active} selected={entry.skillIds} onChange={skillIds => edit({
        skillIds, characterAddedSkillIds: entry.characterAddedSkillIds?.filter(id => skillIds.includes(id)),
      })} course={course} runner={runner} />
    </section>
    <section className="panel competition-reference" aria-label="批量对照结果">
      <button type="button" onClick={() => {
        setResults(entries.map(item => simulate(course, buildRunner({ ...environment, ...item }))));
        setHasRun(true);
      }}>计算全部配置</button>
      {hasRun && <div className="table-scroll"><table className="ablation">
        <thead><tr><th>配置</th><th>跑法</th><th>完赛用时（秒）</th><th>落后最快（马身）</th><th>末脚起点（米）</th><th>终点体力</th></tr></thead>
        <tbody>{results.map((result, index) => <tr key={index}>
          <td>配置 {index + 1} {findCharacter(entries[index]!.characterId)?.name}</td>
          <td>{TACTIC_LABEL[entries[index]!.tactic]}</td>
          <td>{result.finishTimeSec.toFixed(3)}</td>
          <td>{((result.finishTimeSec - best) * result.spurtTargetSpeed / BODY_LENGTH_METERS).toFixed(2)}</td>
          <td>{result.spurtStartMeter?.toFixed(1) ?? '—'}</td>
          <td>{((result.hp.at(-1) ?? 0) / result.maxHp * 100).toFixed(1)}%</td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </div>;
}
