import { TacticOptions, tacticHint } from './components/TacticOptions';
import { BatchTabs } from './components/BatchTabs';
import { CourseInfo } from './components/CourseInfo';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createRaceBatch, createRaceSkillRanking, splitRaceBatch, type RaceBatchProgress, type RaceBatchRequest, type RaceSkillRankingProgress, type Stats,
} from '@uma-race-sim/engine';
import { CharacterPicker } from './components/CharacterPicker';
import { BatchLibrary } from './components/BatchLibrary';
import { RaceSkillRankingTable } from './components/RaceSkillRankingTable';
import { SkillPicker } from './components/SkillPicker';
import { mergeRaces, mergeRankings } from './lib/raceParallel';
import BatchRaceWorker from './lib/batchRace.worker?worker&inline';
import type { RaceWorkerRequest } from './lib/batchRace.worker';
import { availableTactic, characterSkillSelection, findCharacter, replaceCharacterSkill } from './lib/characters';
import { NPC_PROFILE_LABEL, npcConfig, type NpcProfile } from './lib/raceNpc';
import {
  BATCH_FIELD_SIZES, BATCH_MAX_SEED, BATCH_TRIAL_COUNTS, batchEntryFrom, readSavedBatchRace,
  writeSavedBatchRace, type BatchRaceEntry,
} from './lib/savedConfig';
import {
  APTITUDES, COURSES, DEFAULT_CONFIG, GROUND_LABEL, MOTIVATION_LABEL, RACE_RULES, SEASON_LABEL, TACTIC_LABEL,
  WEATHER_LABEL, buildRunner, findCourse, skillsForIds,
} from './lib/sim';
import './batch-race.css';

const STAT_LABELS: Record<keyof Stats, string> = { speed: '速度', stamina: '耐力', power: '力量', guts: '根性', wisdom: '智力' };

export function BatchRace({ visible = true, onStarted }: { visible?: boolean; onStarted?: () => void } = {}): JSX.Element | null {
  const [saved] = useState(readSavedBatchRace);
  const [environment, setEnvironment] = useState(saved.environment);
  const [entries, setEntries] = useState(saved.entries);
  const [active, setActive] = useState(saved.active);
  const [library, setLibrary] = useState<'save' | 'load'>();
  const [fieldSize, setFieldSize] = useState(saved.fieldSize);
  const [npcTactics, setNpcTactics] = useState(saved.npcTactics);
  const [npcProfile, setNpcProfile] = useState(saved.npcProfile);
  const [trials, setTrials] = useState(saved.trials);
  const [fixedSeed, setFixedSeed] = useState(saved.fixedSeed);
  const [positionPct, setPositionPct] = useState(saved.positionPct);
  const [progress, setProgress] = useState<RaceBatchProgress>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [rankings, setRankings] = useState<Partial<Record<number, RaceSkillRankingProgress>>>({});
  const [rankingIndex, setRankingIndex] = useState<number>();
  const [rankingError, setRankingError] = useState<number>();
  const stopRef = useRef<(() => void) | undefined>();
  useEffect(() => () => stopRef.current?.(), []);
  useEffect(() => {
    writeSavedBatchRace({ environment, entries, active, fieldSize, npcProfile, npcTactics, trials, fixedSeed, positionPct });
  }, [environment, entries, active, fieldSize, npcProfile, npcTactics, trials, fixedSeed, positionPct]);
  const course = findCourse(environment.courseId);
  const entry = entries[active];
  const character = findCharacter(entry?.characterId);
  const runner = useMemo(() => entry === undefined ? undefined : buildRunner({ ...environment, ...entry }), [environment, entry]);
  const npcs = Array.from({ length: fieldSize - entries.length }, (_, index) => ({
    ...npcConfig(index, course, npcProfile, npcTactics[index]), tacticAptitude: 'A', distanceAptitude: 'A', surfaceAptitude: 'A', motivation: 'normal',
  } as const));
  const [batch, setBatch] = useState<{
    input: RaceBatchRequest;
    entries: readonly BatchRaceEntry[];
    names: string[];
    environment: typeof environment;
    npcTactics: typeof npcTactics;
    npcProfile: NpcProfile;
    fixedSeed?: number;
    positionPct?: number;
  }>();
  const changed = batch && (batch.entries !== entries || batch.environment !== environment ||
    batch.npcTactics !== npcTactics || batch.npcProfile !== npcProfile ||
    batch.input.runners.length !== fieldSize || batch.input.trials !== trials ||
    batch.fixedSeed !== fixedSeed || batch.positionPct !== positionPct);

  function stop() {
    stopRef.current?.();
    stopRef.current = undefined;
    setRunning(false);
    setRankingIndex(undefined);
  }

  function edit(patch: Partial<BatchRaceEntry>): void {
    setEntries(current => current.map((item, index) => index === active ? { ...item, ...patch } : item));
  }

  function addEntry(config: BatchRaceEntry): void {
    setEntries([...entries, batchEntryFrom(config)]);
    setActive(entries.length);
  }

  function removeEntry(): void {
    setEntries(entries.filter((_, index) => index !== active));
    setActive(Math.max(0, Math.min(active, entries.length - 2)));
  }

  function runJob<T extends { completed: number }, Part extends { completed: number }>(
    input: RaceWorkerRequest, create: () => { run: (count: number) => T },
    onProgress: (result: T) => void, onError: () => void, merge: (parts: Part[], trials: number) => T,
  ): void {
    function report(result: T) {
      onProgress(result);
      if (result.completed >= input.trials) stop();
    }
    function runLocally() {
      let batch: ReturnType<typeof create>;
      try {
        batch = create();
      } catch {
        stop();
        onError();
        return;
      }
      let timer: number;
      let lastReport = -Infinity;
      const chunk = () => {
        try {
          const result = batch.run(1);
          const now = performance.now();
          if (result.completed >= input.trials || now - lastReport >= 140) {
            // Local batches reuse accumulators. Copy the displayed data before the next chunk mutates it.
            report(structuredClone(result));
            lastReport = now;
          }
          if (result.completed < input.trials) timer = window.setTimeout(chunk, 0);
        } catch {
          stop();
          onError();
        }
      };
      stopRef.current = () => window.clearTimeout(timer);
      timer = window.setTimeout(chunk, 0);
    }
    // 留出界面和其他程序的计算资源。按分片编号收集结果，不依赖消息到达顺序。
    const count = Math.min(6, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
    const workers: Worker[] = [];
    const results: Part[] = [];
    const terminate = () => workers.forEach(worker => worker.terminate());
    stopRef.current = terminate;
    function fallback() {
      if (stopRef.current !== terminate) return;
      terminate();
      runLocally();
    }
    try {
      const parts = splitRaceBatch(input, count);
      let lastReport = -Infinity;
      parts.forEach((part, index) => {
        const worker = new BatchRaceWorker();
        workers.push(worker);
        worker.onmessage = (event: MessageEvent<Part>) => {
          if (stopRef.current !== terminate) return;
          results[index] = event.data;
          const now = performance.now();
          const done = parts.every((p, i) => results[i]?.completed === p.trials);
          if (done || now - lastReport >= 140) {
            lastReport = now;
            report(merge(results.filter(Boolean), input.trials));
          }
        };
        worker.onerror = fallback;
        worker.onmessageerror = fallback;
        worker.postMessage(part);
      });
    } catch {
      fallback();
    }
  }

  function start() {
    let seed = fixedSeed;
    if (seed === undefined) {
      const sample = crypto.getRandomValues(new Uint32Array(1))[0]!;
      seed = sample === batch?.input.seed ? (sample + 1) >>> 0 : sample;
    }

    stop();
    setProgress(undefined);
    setError('');
    setRankings({});
    setRankingError(undefined);
    onStarted?.();
    setRunning(true);
    const input: RaceBatchRequest = {
      course, rules: RACE_RULES, seed, trials,
      positionChance: positionPct === undefined ? undefined : positionPct / 100,
      runners: [
        ...entries.map(item => buildRunner({ ...environment, ...item })),
        ...npcs.map(npc => buildRunner({ ...environment, ...npc })),
      ],
    };
    // 编辑器以不可变方式更新，结果始终使用点击开始时的参赛者和条件。
    const names = [
      ...entries.map((item, index) => ('配置 ' + (index + 1) + ' ' + (findCharacter(item.characterId)?.characterName ?? '')).trim()),
      ...npcs.map((_, index) => 'NPC ' + (index + 1)),
    ];
    setBatch({ input, entries, names, environment, npcTactics, npcProfile, fixedSeed, positionPct });
    runJob(input, () => createRaceBatch(input), setProgress, () => setError('模拟未完成，请重新计算。'), mergeRaces);
  }

  function startRanking(index: number): void {
    const input = batch?.input;
    if (input === undefined || progress?.completed !== input.trials || rankingIndex !== undefined) return;
    setRankingIndex(index);
    setRankingError(undefined);
    setRankings(current => ({ ...current, [index]: { completed: 0 } }));
    runJob({ ...input, skillRankingRunner: index }, () => createRaceSkillRanking(input, index),
      result => setRankings(current => ({ ...current, [index]: result })), () => setRankingError(index), mergeRankings);
  }

  function selectCharacter(id: string | undefined): boolean {
    if (entry === undefined) return false;
    if (id === entry.characterId) return true;
    const card = findCharacter(id);
    const selection = characterSkillSelection(card, entry);
    if (selection === undefined) return false;
    edit({ ...selection, characterId: card?.id, tactic: availableTactic(entry.tactic, card?.id) });
    return true;
  }

  function selectEvolution(goldId: string, nextBaseId: string): boolean {
    if (entry === undefined) return false;
    const gold = character?.gold.find(group => group.id === goldId);
    const selection = replaceCharacterSkill(gold, nextBaseId, entry);
    if (selection === undefined) return false;
    edit(selection);
    return true;
  }

  // 离开工具时仅卸载界面，正在运行的任务和结果留在当前标签页。
  if (!visible) return null;
  return <div className="app batch-race">
    <h1>比赛模拟</h1>
    <section className="panel" aria-label="共同比赛环境">
      <div className="batch-race-heading">
        <h2>比赛环境</h2>
        <span>{entries.length} 匹自选马 · {npcs.length} 匹 NPC</span>
      </div>
      <div className="batch-race-fields batch-race-environment">
        <label className="batch-race-course">赛道 <select value={course.id} onChange={event => {
          setEnvironment({ ...environment, courseId: event.target.value });
        }}>{COURSES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>比赛人数 <select value={fieldSize} onChange={event => {
          setFieldSize(Number(event.target.value));
        }}>{BATCH_FIELD_SIZES
          .filter(value => value >= entries.length).map(value => <option key={value} value={value}>{value} 人</option>)}</select></label>
        <label>NPC 模板 <select value={npcProfile} disabled={!npcs.length} onChange={event => {
          setNpcProfile(event.target.value as NpcProfile);
        }}>{Object.entries(NPC_PROFILE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {([['groundCondition', '场地状态', GROUND_LABEL], ['weather', '天气', WEATHER_LABEL],
          ['season', '季节', SEASON_LABEL]] as const).map(([key, label, options]) => (
          <label key={key}>{label} <select value={environment[key]} onChange={event => {
            setEnvironment({ ...environment, [key]: Number(event.target.value) });
          }}>{Object.entries(options).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
        ))}
      </div>
      <CourseInfo course={course} environment={environment} />
      {npcs.length > 0 && <details className="batch-race-details">
        <summary>查看 NPC 属性与技能</summary>
        <p className="note">可逐匹调整跑法。参考模板的跑法技能会同步更新。NPC 距离和场地适性为 A，干劲普通。</p>
        <div className="table-scroll"><table className="ablation">
          <thead><tr><th>参赛者</th><th>跑法</th>{Object.values(STAT_LABELS).map(label => <th key={label}>{label}</th>)}<th>技能</th></tr></thead>
          <tbody>{npcs.map((npc, index) => <tr key={index}>
            <td>NPC {index + 1}</td><td><select className="local-npc" aria-label={'NPC ' + (index + 1) + ' 跑法'} value={npc.tactic} onChange={event => {
              setNpcTactics(npcTactics.map((old, i) => i === index ? event.target.value as typeof npc.tactic : old));
            }}>{Object.entries(TACTIC_LABEL).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></td>
            {Object.keys(STAT_LABELS).map(key => <td key={key}>{npc.stats[key as keyof Stats]}</td>)}
            <td>{skillsForIds(npc.skillIds).map(skill => skill.name).join('、') || '—'}</td>
          </tr>)}</tbody>
        </table></div>
      </details>}
    </section>
    <section className="panel" aria-label="参赛配置">
      <div className="batch-race-heading">
        <h2>参赛配置</h2>
        <div className="batch-race-actions">
          <button className="batch-race-button" type="button" disabled={entries.length >= fieldSize}
            onClick={() => addEntry(DEFAULT_CONFIG)}>新增配置</button>
          <button className="batch-race-button batch-race-copy" type="button" onClick={() => setLibrary('load')}>配置库</button>
        </div>
      </div>
      {library && <BatchLibrary mode={library} current={entry} slot={active + 1} canAdd={entries.length < fieldSize}
        onClose={() => setLibrary(undefined)} onLoad={(preset, append) => {
          if (append || !entry) addEntry(preset);
          else edit(batchEntryFrom(preset));
          setLibrary(undefined);
        }} />}
      {entry !== undefined && <div className="batch-race-config-bar">
        <BatchTabs count={entries.length} active={active} onSelect={setActive}
          onMove={(from, to) => {
            const next = entries.slice();
            next.splice(to, 0, ...next.splice(from, 1));
            setActive(next.indexOf(entries[active]!));
            setEntries(next);
          }} />
        <div className="batch-race-actions" role="group" aria-label="当前配置操作">
          {active > 0 && <button type="button" className="batch-race-button batch-race-copy"
            title={`将配置 ${active} 复制到配置 ${active + 1}`}
            onClick={() => edit(batchEntryFrom(entries[active - 1]!))}>复制上一配置</button>}
          <button type="button" className="batch-race-button" onClick={removeEntry}>移除当前配置</button>
          <button type="button" className="batch-race-button batch-race-copy" onClick={() => setLibrary('save')}>保存配置</button>
        </div>
      </div>}
      {entry === undefined && <p className="note">暂无自选马。点击「新增配置」即可加入参赛。</p>}
      {entry !== undefined && runner !== undefined && <div className="batch-race-editor">
        <div className="batch-race-runner">
          <CharacterPicker key={`character-${active}`} avatarOnly selectedId={entry.characterId} onSelect={selectCharacter} />
          <section className="batch-race-attributes" aria-label="属性与跑法">
            <h3>属性与跑法</h3>
            <div className="batch-race-fields batch-race-identity">
              <label>训练员 <input placeholder="选填" value={entry.trainer ?? ''}
                onChange={event => edit({ trainer: event.target.value })} /></label>
              <label>评分 <input type="text" placeholder="选填，如 UE、UF" spellCheck={false}
                value={entry.rating ?? ''} onChange={event => {
                  const rating = event.target.value.trim().toUpperCase();
                  if (/^(?:[A-Z]+[0-9+]?|)$/.test(rating)) edit({ rating: rating || undefined });
                }} /></label>
            </div>
            <div className="batch-race-fields batch-race-aptitudes">
              <label>跑法 <select value={entry.tactic} onChange={event => edit({ tactic: event.target.value as BatchRaceEntry['tactic'] })}>
                {Object.entries(TACTIC_LABEL).filter(([value]) =>
                  availableTactic(value as BatchRaceEntry['tactic'], entry.characterId) === value)
                  .map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select></label>
              {(['distanceAptitude', 'surfaceAptitude', 'tacticAptitude'] as const).map((key, index) => <label key={key}>
                {['距离适性', '场地适性', '跑法适性'][index]} <select title={key === "tacticAptitude" ? tacticHint : undefined} value={entry[key]}
                  onChange={event => edit({ [key]: event.target.value as BatchRaceEntry[typeof key] })}>
                  {key === "tacticAptitude" ? <TacticOptions /> : APTITUDES.map(value => <option key={value}>{value}</option>)}
                </select>
              </label>)}
              <label>干劲 <select value={entry.motivation} onChange={event => edit({ motivation: event.target.value as BatchRaceEntry['motivation'] })}>
                {Object.entries(MOTIVATION_LABEL).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select></label>
            </div>
            <div className="batch-race-fields batch-race-stats">
              {Object.entries(STAT_LABELS).map(([name, label]) => {
                const stat = name as keyof Stats;
                return <label key={name}>{label} <input type="number" min={1} max={2400} value={entry.stats[stat]}
                  onChange={event => edit({ stats: { ...entry.stats, [stat]: Math.min(2400, Math.max(1, Number(event.target.value) || 1)) } })} /></label>;
              })}
            </div>
          </section>
        </div>
        <section className="batch-race-skills" aria-label="参赛技能">
          <h3>技能</h3>
          <SkillPicker characterId={entry.characterId} sameField key={`skills-${active}-${entry.characterId ?? ''}`} selected={entry.skillIds} onChange={skillIds => edit({
            skillIds, characterAddedSkillIds: entry.characterAddedSkillIds?.filter(id => skillIds.includes(id)),
          })} course={course} runner={runner}
            evolution={character === undefined ? undefined : { gold: character.gold, onSelect: selectEvolution }} />
        </section>
      </div>}
    </section>
    <section className="panel" aria-label="批量比赛结果">
      <div className="batch-race-heading"><h2>批量比赛结果</h2></div>
      <div className="batch-race-fields batch-race-sampling">
        <label>模拟场次 <select value={trials} onChange={event => { setTrials(Number(event.target.value)); }}>
          {BATCH_TRIAL_COUNTS.map(count => <option key={count} value={count}>{count} 场</option>)}
        </select></label>
        <label>随机种子 <input type="number" min={0} max={BATCH_MAX_SEED} step={1} placeholder="留空则自动" value={fixedSeed ?? ''}
          title="留空时每次重新抽样。填入相同种子可复现同一配置的结果。"
          onChange={event => {
            const { valueAsNumber } = event.currentTarget;
            setFixedSeed(Number.isFinite(valueAsNumber) ? Math.min(BATCH_MAX_SEED, Math.max(0, Math.trunc(valueAsNumber))) : undefined);
          }} /></label>
        <label>位置调整假设概率 (%) <input type="number" min={0} max={100} step="any" placeholder="不计入"
          value={positionPct ?? ''} onChange={event => {
            const value = event.currentTarget.valueAsNumber;
            setPositionPct(Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : undefined);
          }} /></label>
        {running && <button className="batch-race-button" type="button" onClick={stop}>停止模拟</button>}
        <button className="batch-race-button batch-race-start" type="button" onClick={start}>
          {running ? '重新开始模拟' : '开始批量模拟'}
        </button>
        {batch && <span role="status">{running ? '已模拟' : error ? '未完成' : progress?.completed === batch.input.trials ? '已完成' : '已停止'} {progress?.completed ?? 0} / {batch.input.trials} 场 · 种子 {batch.input.seed}</span>}
      </div>
      {batch && <p className="note">本轮 · {batch.input.course.name} · {batch.input.runners.length} 人 · {GROUND_LABEL[batch.environment.groundCondition]} · {WEATHER_LABEL[batch.environment.weather]} · {SEASON_LABEL[batch.environment.season]}
        {changed && <strong>　配置已修改，下次开始模拟时生效。</strong>}
      </p>}
      {running && batch && <progress aria-label="模拟进度" max={batch.input.trials} value={progress?.completed ?? 0} />}
      {error && <p role="alert">{error}</p>}
      {batch && progress && progress.completed > 0 && <>
        <div className="table-scroll"><table className="ablation batch-race-results">
          <thead><tr><th>参赛者</th><th>训练员</th><th>评分</th><th>跑法</th><th>距离适性</th><th>场地适性</th><th>跑法适性</th>
            <th>夺冠</th><th>胜率</th><th>平均名次</th><th>完赛均时（秒）</th><th>出迟率</th></tr></thead>
          <tbody>{progress.rows.map((result, index) => <tr key={index}>
            <td>{batch.names[index]}</td>
            <td className="batch-race-trainer" title={batch.entries[index]?.trainer}>{batch.entries[index]?.trainer?.trim() || '—'}</td>
            <td>{batch.entries[index]?.rating ?? '—'}</td><td>{TACTIC_LABEL[batch.input.runners[index]!.tactic]}</td>
            <td>{batch.input.runners[index]!.distanceAptitude}</td><td>{batch.input.runners[index]!.surfaceAptitude}</td><td>{batch.entries[index] ? (batch.input.runners[index]!.tacticAptitude ?? 'A') : '—'}</td>
            <td>{result.wins} / {progress.completed}</td><td>{(result.wins / progress.completed * 100).toFixed(1)}%</td>
            <td>{(result.placeSum / progress.completed).toFixed(2)}</td>
            <td>{result.finishes ? (result.finishSeconds / result.finishes).toFixed(3) : '—'}</td>
            <td>{(result.lateStarts / progress.completed * 100).toFixed(1)}%</td>
          </tr>)}</tbody>
        </table></div>
        {progress.rows.slice(0, batch.entries.length).map((result, index) => {
          if (!batch.entries[index]!.skillIds.length) return null;
          return <details className="batch-race-details" key={index}><summary>{batch.names[index]} · 技能发动</summary>
            {result.limitedSkills.length > 0 && <p className="note">部分规则或效果未覆盖 · {result.limitedSkills.join('、')}</p>}
            {result.skills.length > 0 ? <ul>{result.skills.map(skill => <li key={skill.id}>
              {skill.name} · {skill.races} / {progress.completed} 场{skill.races > 0 &&
                ` · ${skill.minMeter.toFixed(1)}–${skill.maxMeter.toFixed(1)} 米`}
              {skill.branchActivations && Object.values(skill.branchActivations).map((count, i) => ` · 判定 ${i + 1} 发动 ${count} 次`)}
            </li>)}</ul> : <p className="note">目前样本中暂无技能发动记录。</p>}
          </details>;
        })}
      </>}
      {batch && progress?.completed === batch.input.trials && batch.entries.length > 0 && (
        <section className="batch-race-skill-rankings" aria-label="每匹马娘的技能马身排行">
          <h3>技能马身排行</h3>
          <p className="note">触发概率按本批全部场次统计，主数值是至少触发一次的概率，各次数为恰好触发该次数的占比。</p>
          <p className="note">固定每场的马群修正及技能发动时刻，逐项关闭技能效果，统计边际马身。未发动计 0，保留正向回复，两次均完赛才计入马身样本。</p>
          {batch.entries.map(({ skillIds }, index) => {
            const ranking = rankings[index];
            const calculating = rankingIndex === index;
            return <details className="batch-race-details batch-race-skill-rank" key={index}>
              <summary>{batch.names[index]}</summary>
              {ranking?.gains !== undefined ? <RaceSkillRankingTable gains={ranking.gains} skillIds={skillIds} trials={ranking.completed} />
                : skillIds.length === 0 ? <p className="note">未配置技能。</p>
                : <div className="batch-race-rank-controls">
                  {calculating ? <>
                    <button type="button" className="batch-race-button" onClick={stop}>停止计算排行</button>
                    <span role="status">已对照 {ranking?.completed ?? 0} / {batch.input.trials} 场</span>
                  </> : <button type="button" className="batch-race-button" disabled={rankingIndex !== undefined}
                    onClick={() => startRanking(index)}>计算技能马身排行</button>}
                  {rankingError === index && <p className="note" role="alert">排行未算完，可以重新计算。</p>}
                </div>}
            </details>;
          })}
        </section>
      )}
      <p className="note">位置调整的实际概率尚未确认。留空时不计这项提速和额外耗体，填写后按每次满足条件时的假设概率试算。确保领先另算。走位、弯道距离和体力温存仍为近似值。
        <a href="https://umamusu.wiki/Game%3AMechanics" target="_blank" rel="noreferrer">查看机制资料</a></p>
    </section>
  </div>;
}
