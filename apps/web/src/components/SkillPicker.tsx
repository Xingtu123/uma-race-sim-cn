import { searchRows } from '../lib/search';
import { blockedSkills, compatibleSkills } from '../lib/characters';
import { useMemo, useState } from 'react';
import { raceRestriction, skillApplicable } from '@uma-race-sim/engine';
import type { Course, RunnerConfig } from '@uma-race-sim/engine';
import { baseSkillId, skillBranches, type CharacterGoldSkill } from '../lib/characters';
import { MAX_SELECTED_SKILLS, SKILLS, describePrereq, describeUndetermined, precisionDetail, precisionLabel, skillsForIds, undeterminedOf, type SkillEntry } from '../lib/sim';
import { SkillBadge } from './SkillBadge';

interface Props {
  characterId?: string;
  sameField?: boolean;
  selected: readonly string[];
  onChange: (ids: readonly string[]) => void;
  /** 当前赛道与环境(用于标注装配限制不满足的技能「不生效」) */
  course: Course;
  runner: RunnerConfig;
  evolution?: { gold: readonly CharacterGoldSkill[]; onSelect: (goldId: string, nextBaseId: string) => boolean };
}

/** 技能搜索点选:简中/繁中/日文三语匹配,显示发动条件与效果数值 */
export function SkillPicker({ characterId, selected, onChange, course, runner, evolution, sameField }: Props): JSX.Element {
  const [query, setQuery] = useState('');
  const [evolutionMenu, setEvolutionMenu] = useState<string>();
  const [evolutionError, setEvolutionError] = useState(false);
  /** 该技能在当前赛道/环境下是否满足装配限制 */
  const forMode = (s: SkillEntry) => sameField ? { ...s, restriction: raceRestriction(s) } : s;
  const activeRunaway = (s: SkillEntry) => s.id === '202051' && runner.tactic === 'oonige';
  const okOf = (s: SkillEntry): boolean => activeRunaway(s) || (s.alternatives ?? [s]).some(a => skillApplicable(forMode(a), course, runner));

  const blocked = blockedSkills(selected);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === '') return [];
    return searchRows(characterId ? SKILLS.filter(s => !s.rarity.startsWith('unique') || s.rarity === 'uniqueHeir') : SKILLS,
      q, s => [s.name, s.nameJa, s.nameTrad, s.id]).slice(0, 40);
  }, [query, characterId]);

  const selectedSkills = useMemo(() => skillsForIds(selected), [selected]);

  const evolutionGroup = (baseId: string): CharacterGoldSkill | undefined =>
    evolution?.gold.find(gold => gold.evolutions.length > 0 && (gold.id === baseId || gold.evolutions.includes(baseId)));

  const selectEvolution = (gold: CharacterGoldSkill, id: string): void => {
    const changed = evolution?.onSelect(gold.id, id) === true;
    setEvolutionError(!changed);
    if (changed) setEvolutionMenu(undefined);
  };

  const toggle = (id: string): void => {
    setEvolutionError(false);
    if (selected.includes(id)) {
      if (evolutionMenu === id) setEvolutionMenu(undefined);
      onChange(selected.filter(x => x !== id));
      return;
    }
    const baseId = baseSkillId(id);
    const gold = evolutionGroup(baseId);
    if (gold !== undefined && selected.some(skillId => {
      const otherBase = baseSkillId(skillId);
      return otherBase !== baseId && (otherBase === gold.id || gold.evolutions.includes(otherBase));
    })) {
      selectEvolution(gold, baseId);
      return;
    }
    if (blocked.has(baseId)) return;
    const next = compatibleSkills([...selected, id]);
    if (next.length <= MAX_SELECTED_SKILLS) onChange(next);
    else setEvolutionError(true);
  };

  return (
    <div className="skill-search">
      <input
        type="text"
        aria-label="搜索技能"
        placeholder={`搜索技能名 / 拼音 / 首字母，已选 ${selected.length}/${MAX_SELECTED_SKILLS}`}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      {matches.length > 0 && (
        <div className="skill-list">
          {matches.map(s => (
            <div
              key={s.id}
              className={`skill-item${selected.includes(s.id) ? ' selected' : ''}${(s.precision === 'unsupported' && !activeRunaway(s)) || !okOf(s) ? ' dim' : ''}`}
              aria-disabled={blocked.has(baseSkillId(s.id))} onClick={() => toggle(s.id)}
            >
              <div className="row1">
                <SkillBadge skill={s} onActivate={() => toggle(s.id)} />
                <span>
                  {blocked.has(baseSkillId(s.id)) && <span className="badge off">已学上位</span>}
                  {s.rarity === 'uniqueHeir' && <span className="badge cn" title="继承固有:数值/持续时间与本体(大招)不同,智力增幅系数恒 1.0">继承</span>}
                  {s.rarity === 'evolved' && <span className="badge cn" title="进化技能:本体技能进化后的强化版,数值与发动条件以进化后为准">进化</span>}
                  {s.cnReleased === true && <span className="badge cn">国服</span>}
                  {activeRunaway(s) ? <span className="badge precise" title="已按大逃跑法计算，不重复叠加">大逃已生效</span>
                : <span className={`badge ${s.precision}`} title={precisionDetail(s)}>{precisionLabel(s)}</span>}
                  {undeterminedOf(forMode(s)).length > 0 ? (
                    <span
                      className="badge cond"
                      title={`临场条件:${describeUndetermined(s)} —— 由开赛时的实际情况决定(闸位/人气/抽选/赛事等级),赛道与跑法都确定不了,不能保证 100% 发动 ⇒ 默认不计收益${okOf(s) ? '' : '(已按不生效处理)'}`}
                    >
                      临场条件
                    </span>
                  ) : (
                    !okOf(s) && <span className="badge off" title="当前赛道/环境不满足装配限制,选中也不生效">不生效</span>
                  )}
                  {s.prereq !== undefined && <span className="badge pre" title={`前提:${describePrereq(s)}`}>前提</span>}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      {evolutionError && <p className="note" role="status">请先腾出技能栏空间。</p>}
      {selectedSkills.length > 0 && (
        <div className="chips" role="region" aria-label="已选技能" tabIndex={0}>
          {selectedSkills.map((s, i) => {
            const baseId = baseSkillId(s.id);
            const gold = evolutionGroup(baseId);
            const open = gold !== undefined && evolutionMenu === s.id;
            const activate = (): void => {
              if (gold === undefined) {
                toggle(s.id);
                return;
              }
              setEvolutionError(false);
              setEvolutionMenu(open ? undefined : s.id);
            };
            return <span
              key={s.id}
              className="chip"
              onClick={activate}
            >
              <span className="idx">{i + 1}</span>
              <SkillBadge skill={s} onActivate={activate} expanded={gold === undefined ? undefined : open} />
              {gold !== undefined && <span className="badge cn">{baseId === gold.id ? '进化' : '改进化'}</span>}
              {activeRunaway(s) ? <span className="badge precise" title="已按大逃跑法计算，不重复叠加">大逃已生效</span>
                : <span className={`badge ${s.precision}`} title={precisionDetail(s)}>{precisionLabel(s)}</span>}
              {undeterminedOf(forMode(s)).length > 0
                ? <span className="badge cond" title={`临场条件:${describeUndetermined(s)}(默认不计收益)`}>临场</span>
                : !okOf(s) && <span className="badge off">不生效</span>}
              {s.prereq !== undefined && <span className="badge pre" title={`前提:${describePrereq(s)}`}>前提</span>}
              <button
                type="button"
                className="skill-action skill-action--remove"
                aria-label={`删除 ${s.name}`}
                onClick={event => { event.stopPropagation(); toggle(s.id); }}
              >删除</button>
              {open && (
                <span className="evolution-routes skill-picker-evolution-routes" role="group" aria-label={`${s.name}的进化路线`}>
                  {[gold.id, ...gold.evolutions].filter(id => id !== baseId).map(id => {
                    const variants = skillsForIds(skillBranches(id));
                    const route = variants[0];
                    if (route === undefined) return null;
                    const name = route.name.replace(/\(\d+\)$/, '');
                    return <SkillBadge key={id} skill={route} variants={variants}
                      name={id === gold.id ? `还原 ${name}` : name} onActivate={() => selectEvolution(gold, id)} />;
                  })}
                </span>
              )}
            </span>;
          })}
        </div>
      )}
    </div>
  );
}
