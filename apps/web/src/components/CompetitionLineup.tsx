import { useEffect, useMemo, useRef, useState } from 'react';
import { simulate, type Course, type RunnerConfig } from '@uma-race-sim/engine';
import { CharacterPicker } from './CharacterPicker';
import { CompetitionInheritance } from './CompetitionInheritance';
import { CompetitionPedigree } from './CompetitionPedigree';
import { SkillBadge } from './SkillBadge';
import { findCharacter, findInheritedUnique, skillBranches } from '../lib/characters';
import {
  COMPETITION_TACTICS, SUPPORT_BY_ID, SUPPORT_CARDS, SUPPORT_TYPES, SUPPORT_TYPE_ORDER, competitionCharacterLink,
  deckGoldSkillIds, firstAvailableSupport, removeMainSupport, scenarioGoldSkillIds, selectMainSupport, supportConflict,
  validSupportDeck, validSupportAlternatives, validInheritanceSlots, inheritanceSlotsForPedigree,
  readCompetitionLineup, supportWikiLink, writeCompetitionLineup, type Competition, type CompetitionEntrant,
  type CompetitionTactic, type SupportCard, type SupportType,
} from '../lib/competition';
import { assessCompetitionSkill, findCompetitionAccelerationPartner } from '../lib/competitionSkillAssessment';
import { MAX_SELECTED_SKILLS, skillsForIds, TACTIC_LABEL } from '../lib/sim';

const ASSESSMENT_LABELS = {
  available: '当前参考条件下可发动',
  blocked: '当前跑法或赛道环境无法发动',
  ineffective: '可发动，当前参考模拟中速度轨迹和完赛时间均无变化',
  uncertain: '发动或效果取决于临场条件，暂无法判定',
} as const;

const cardImages = import.meta.glob('../assets/support-cards/*.jpg', {
  eager: true, query: '?inline', import: 'default',
}) as Record<string, string>;

const gachaAvatars = import.meta.glob('../assets/competition-avatars/*.webp', {
  eager: true, query: '?inline', import: 'default',
}) as Record<string, string>;

const badges = import.meta.glob('../assets/support-badges/*.png', {
  eager: true, query: '?inline', import: 'default',
}) as Record<string, string>;

function TypeBadge({ type }: { type: SupportType }): JSX.Element {
  const icon = type === 'intelligence' ? 'wisdom' : type;
  return <img src={badges[`../assets/support-badges/type-${icon}.png`]} alt="" className="competition-type-badge" />;
}

function SupportImage({ card }: { card: SupportCard }): JSX.Element {
  const artwork = cardImages[`../assets/support-cards/${card.id}.jpg`];
  const framedThumbnail = cardImages[`../assets/support-cards/${card.id}.framed.jpg`];
  const image = artwork ?? framedThumbnail;
  return (
    <span className="competition-support-art" data-rarity={card.rarity}
      data-native-frame={artwork === undefined && framedThumbnail !== undefined ? 'true' : undefined} aria-hidden="true">
      {image === undefined
        ? <span className="competition-card-placeholder" />
        : <span className="competition-support-crop">
          <img className="competition-support-image" src={image} alt="" loading="lazy" width={144} height={192} />
        </span>}
      {card.rarity === 'SSR'
        ? <img className="competition-rarity-badge" src={badges['../assets/support-badges/rarity-ssr.png']} alt="" />
        : <span className="competition-rarity-tag">{card.rarity}</span>}
      <TypeBadge type={card.type} />
    </span>
  );
}

function SupportWikiCard({ card, alternative = false }: { card: SupportCard; alternative?: boolean }): JSX.Element {
  return <a href={supportWikiLink(card)} target="_blank" rel="noopener noreferrer" className="competition-wiki-link"
    aria-label={`在 BWIKI 查看 ${alternative ? '备选卡 ' : ''}${card.name}`} title={card.name}>
    <SupportImage card={card} />
  </a>;
}

function SupportPicker({ entrant, position, mode, onClose, onPick }: {
  entrant: CompetitionEntrant;
  position: number;
  mode: 'main' | 'alternative';
  onClose: () => void;
  onPick: (id: string) => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState('SSR');
  const [type, setType] = useState<SupportType>();
  const alternative = mode === 'alternative';
  const words = query.normalize('NFKC').toLowerCase().trim().split(/\s+/);
  const matches = SUPPORT_CARDS.filter(card => (!rarity || card.rarity === rarity) && (!type || card.type === type) &&
    words.every(word => `${card.name} ${card.id}`.normalize('NFKC').toLowerCase().includes(word)));

  return (
    <section className="competition-support-picker" aria-label={`选择第 ${position + 1} 卡位的${alternative ? '备选卡' : '主卡'}`}>
      <div className="competition-controls competition-support-filters">
        <input type="search" value={query} placeholder="搜索协助卡" aria-label="搜索协助卡名、角色名或编号"
          onChange={e => setQuery(e.target.value)} />
        <div className="competition-type-filters" role="group" aria-label="协助卡类型">
          {SUPPORT_TYPE_ORDER.map(value => (
            <button type="button" key={value} aria-label={SUPPORT_TYPES[value]} title={SUPPORT_TYPES[value]}
              aria-pressed={type === value} onClick={() => setType(type === value ? undefined : value)}>
              <TypeBadge type={value} />
            </button>
          ))}
        </div>
        <select value={rarity} aria-label="协助卡稀有度" onChange={e => setRarity(e.target.value)}>
          <option value="">全部稀有度</option>
          {['SSR', 'SR', 'R'].map(value => <option key={value}>{value}</option>)}
        </select>
        <button type="button" className="competition-support-close" onClick={onClose}>收起</button>
      </div>
      {matches.length === 0 && <p className="note">没有匹配的协助卡。</p>}
      <div className="competition-card-browser">
        {SUPPORT_TYPE_ORDER.map(value => {
          const group = matches.filter(card => card.type === value);
          if (group.length === 0) return null;
          return (
            <div className="competition-card-grid" role="group" aria-label={SUPPORT_TYPES[value]} key={value}>
              {group.map(card => {
                const conflict = supportConflict(card, entrant, position);
                const currentMain = entrant.supportIds[position] === card.id;
                const duplicate = alternative && (currentMain || entrant.supportAlternatives[position]?.includes(card.id));
                const reason = conflict === 'character' ? '与出战马娘同角色' : conflict === 'deck' ? '已配同角色协助卡'
                  : duplicate ? '已在本卡位' : undefined;
                const label = reason === undefined ? card.name : `${card.name} · ${reason}`;
                return (
                  <button key={card.id} className="competition-card-option" type="button" disabled={reason !== undefined}
                    aria-label={label} title={label} aria-pressed={!alternative && currentMain}
                    onClick={() => onPick(card.id)}><SupportImage card={card} /></button>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function lineupSkills(competition: Competition, entrant: CompetitionEntrant) {
  const character = findCharacter(entrant.characterId);
  const scenario = scenarioGoldSkillIds(competition, entrant.supportIds, entrant.characterId);
  return {
    support: deckGoldSkillIds(entrant.supportIds),
    character: [...new Set([...(character?.unique ?? []), ...(character?.gold.map(skill => skill.id) ?? [])])],
    scenario: scenario.rewards,
    links: scenario.withChoices,
  };
}

export function CompetitionLineup({ competition, course, runners, active = true, onRank, onImportSkills }: {
  competition: Competition;
  course: Course;
  runners: ReadonlyMap<CompetitionTactic, RunnerConfig>;
  active?: boolean;
  onRank: (tactic: CompetitionTactic) => void;
  onImportSkills: (ids: readonly string[], tactic: CompetitionTactic) => boolean;
}): JSX.Element {
  const [lineup, setLineup] = useState(() => readCompetitionLineup(competition));
  const [editing, setEditing] = useState<{ entrant: number; slot: number; mode: 'main' | 'alternative' }>();
  const supportPickerTrigger = useRef<HTMLButtonElement | null>(null);
  const [deckNotice, setDeckNotice] = useState<{ entrant: number; removed: number }>();
  const [selectedLink, setSelectedLink] = useState<Record<number, string>>({});
  const [importError, setImportError] = useState<number>();
  useEffect(() => writeCompetitionLineup(competition, lineup), [competition, lineup]);

  const skillAssessments = useMemo(() => {
    const assessments = new Map<string, NonNullable<Parameters<typeof SkillBadge>[0]['assessment']>>();
    if (!active) return assessments;

    for (const [tactic, runner] of runners) {
      const entrants = lineup.filter(entrant => entrant.tactic === tactic);
      if (entrants.length === 0) continue;
      const baseline = simulate(course, runner);
      const ids = new Set(entrants.flatMap(entrant => {
        const { support, character, scenario, links } = lineupSkills(competition, entrant);
        return [...support, ...character, ...scenario, ...links];
      }));
      for (const id of ids) {
        const variants = skillsForIds(skillBranches(id));
        if (variants.length === 0) continue;
        const tone = assessCompetitionSkill(course, runner, baseline, variants);
        const partner = tone === 'ineffective' ? findCompetitionAccelerationPartner(course, runner, variants) : undefined;
        assessments.set(`${tactic}:${id}`, partner === undefined ? { tone, label: ASSESSMENT_LABELS[tone] } : {
          tone: 'synergy',
          label: `单放无收益，与「${partner.skill.name}」搭配时额外收益 +${partner.bodies.toFixed(2)} 马身`,
        });
      }
    }
    return assessments;
  }, [active, competition, course, lineup, runners]);

  function update(index: number, change: (entrant: CompetitionEntrant) => CompetitionEntrant): void {
    setLineup(rows => rows.map((entrant, at) => at === index ? change(entrant) : entrant));
  }

  return (
    <section className="competition-lineup" aria-labelledby="competition-lineup-heading">
      <h2 id="competition-lineup-heading">阵容配卡</h2>
      <p className="note">阵容按赛事自动保存。灰色表示当前条件无法发动，浅色表示能发动但参考模拟无收益。有加速搭配收益的技能保留原色，悬浮可看试算结果。</p>
      {lineup.map((entrant, index) => {
        const character = findCharacter(entrant.characterId);
        const skillGroups = lineupSkills(competition, entrant);
        const linkId = skillGroups.links.find(id => id === selectedLink[index]);
        const goldIds = [
          ...skillGroups.support, ...(character?.gold.map(skill => skill.id) ?? []), ...skillGroups.scenario,
          ...(linkId === undefined ? [] : [linkId]),
        ].flatMap(skillBranches);
        const inheritedIds = entrant.inheritanceIds.flatMap(id => findInheritedUnique(id)?.variants.map(skill => skill.id) ?? []);
        const importIds = [...new Set([...goldIds, ...inheritedIds])];
        function badges(ids: readonly string[]): JSX.Element {
          return (
            <div className="competition-gold-badges">
              {ids.length === 0 && <span className="note">暂无</span>}
              {ids.map(id => {
                const variants = skillsForIds(skillBranches(id));
                const skill = variants[0];
                const assessment = skillAssessments.get(`${entrant.tactic}:${id}`);
                return skill === undefined ? null : (
                  <SkillBadge key={id} skill={skill} variants={variants} name={skill.name.replace(/\([12]\)$/, '')}
                    assessment={assessment} />
                );
              })}
            </div>
          );
        }
        return (
          <article key={index} className="panel competition-entrant">
            <div className="competition-entrant-profile">
              <CharacterPicker selectedId={entrant.characterId} portrait={{
                label: `出战位 ${index + 1}`,
                wikiUrl: character === undefined ? undefined : competitionCharacterLink(character),
                imageFor: id => gachaAvatars[`../assets/competition-avatars/${id}.webp`],
              }} onSelect={characterId => {
                const supportIds = validSupportDeck(entrant.supportIds, characterId);
                const supportAlternatives = validSupportAlternatives(entrant.supportAlternatives, supportIds, characterId);
                const removed = entrant.supportIds.filter((id, slot) => id !== null && supportIds[slot] === null).length
                  + entrant.supportAlternatives.reduce((total, ids, slot) => total + ids.length - supportAlternatives[slot]!.length, 0);
                setDeckNotice(removed > 0 ? { entrant: index, removed } : undefined);
                update(index, current => ({ ...current, characterId, supportIds, supportAlternatives }));
                setEditing(current => current?.entrant === index ? undefined : current);
                return true;
              }} />
              {deckNotice?.entrant === index && <p className="note" role="status">已移除 {deckNotice.removed} 张同角色协助卡。</p>}
              <div className="competition-controls">
                <label>跑法 <select value={entrant.tactic} onChange={e => {
                  const tactic = COMPETITION_TACTICS.find(value => value === e.target.value);
                  if (tactic !== undefined) update(index, current => ({ ...current, tactic }));
                }}>
                  {COMPETITION_TACTICS.map(value => <option key={value} value={value}>{TACTIC_LABEL[value]}</option>)}
                </select></label>
                <button type="button" onClick={() => onRank(entrant.tactic)}>查看该跑法排行</button>
              </div>
            </div>
            <div className="competition-deck-column">
              <div className="competition-deck">
                {entrant.supportIds.map((id, slot) => {
                  const card = id === null ? undefined : SUPPORT_BY_ID.get(id);
                  const alternatives = entrant.supportAlternatives[slot] ?? [];
                  const next = firstAvailableSupport(entrant, slot);
                  const open = editing?.entrant === index && editing.slot === slot;
                  const mainOpen = open && editing.mode === 'main';
                  const alternativeOpen = open && editing.mode === 'alternative';
                  function openPicker(button: HTMLButtonElement, mode: 'main' | 'alternative') {
                    supportPickerTrigger.current = button;
                    setEditing(open && editing.mode === mode ? undefined : { entrant: index, slot, mode });
                  }
                  return (
                    <div key={slot} className="competition-deck-position">
                      {alternatives.length > 0 && (
                        <button type="button" className="competition-support-switch skill-action" disabled={next === undefined}
                          aria-label={`切换第 ${slot + 1} 卡位主卡`}
                          title={next === undefined ? '备选卡与当前阵容冲突' : `换为 ${next.name}`}
                          onClick={() => {
                            update(index, current => {
                              const candidate = firstAvailableSupport(current, slot);
                              return candidate === undefined ? current : selectMainSupport(current, slot, candidate.id);
                            });
                          }}>⇄ 切换</button>
                      )}
                      <div className="competition-deck-slot">
                        {card === undefined ? (
                          <button type="button" className="competition-slot-add" aria-expanded={mainOpen}
                            aria-label={`选择第 ${slot + 1} 张协助卡`} title="选择协助卡"
                            onClick={event => openPicker(event.currentTarget, 'main')}>+</button>
                        ) : (
                          <>
                            <SupportWikiCard card={card} />
                            <button type="button" className="competition-support-main-remove"
                              aria-label={`移除主卡 ${card.name}`} title="移除主卡"
                              onClick={() => {
                                update(index, current => removeMainSupport(current, slot));
                                if (open) setEditing(undefined);
                              }}>×</button>
                            <button type="button" className="competition-support-add-alternative skill-action" aria-expanded={alternativeOpen}
                              aria-label={`为第 ${slot + 1} 卡位添加备选卡`} title="添加备选卡"
                              onClick={event => openPicker(event.currentTarget, 'alternative')}>+</button>
                          </>
                        )}
                      </div>
                      {alternatives.length > 0 && (
                        <div className="competition-support-alternatives" role="group" aria-label={`第 ${slot + 1} 卡位的备选卡`}>
                          {alternatives.map(alternativeId => {
                            const alternative = SUPPORT_BY_ID.get(alternativeId)!;
                            return (
                              <div key={alternativeId} className="competition-support-alternative">
                                <SupportWikiCard card={alternative} alternative />
                                <button type="button" className="competition-support-alternative-remove"
                                  aria-label={`移除备选卡 ${alternative.name}`} title="移除备选卡"
                                  onClick={() => update(index, current => ({
                                    ...current, supportAlternatives: current.supportAlternatives.map((ids, at) =>
                                      at === slot ? ids.filter(value => value !== alternativeId) : ids),
                                  }))}>×</button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <CompetitionInheritance selected={entrant.inheritanceIds}
                pedigree={<CompetitionPedigree trainee={entrant.characterId} inherited={entrant.inheritanceIds}
                  choices={entrant.pedigree ?? {}}
                  portrait={id => gachaAvatars[`../assets/competition-avatars/${id}.webp`]}
                  onConfirm={(pedigree, cards) => update(index, current => ({
                    ...current, pedigree, inheritanceIds: inheritanceSlotsForPedigree(cards, current.inheritanceIds),
                  }))} />}
                deckReset={<button type="button" className="skill-action" disabled={entrant.supportIds.every(id => id === null)
                  && entrant.supportAlternatives.every(ids => ids.length === 0)}
                  onClick={() => {
                    update(index, current => ({
                      ...current, supportIds: validSupportDeck([]), supportAlternatives: current.supportAlternatives.map(() => []),
                    }));
                    setEditing(current => current?.entrant === index ? undefined : current);
                    setDeckNotice(current => current?.entrant === index ? undefined : current);
                  }}>重置配卡</button>}
                onReset={() => update(index, current => ({ ...current, inheritanceIds: validInheritanceSlots([]) }))}
                onChange={(slot, id) => {
                  update(index, current => ({
                    ...current,
                    inheritanceIds: validInheritanceSlots(current.inheritanceIds.map((selectedId, at) =>
                      at === slot ? id : selectedId)),
                  }));
                }} />
            </div>
            <section className="competition-gold-skills" aria-label="可获得的技能">
              <div className="competition-gold-actions">
                <button type="button" className="skill-action" disabled={importIds.length === 0} onClick={() => {
                  setImportError(onImportSkills(importIds, entrant.tactic) ? undefined : index);
                }}>一键导入技能试算</button>
                {importError === index && <span className="note" role="status">超过 {MAX_SELECTED_SKILLS} 项上限，请先移除部分试算技能。</span>}
              </div>
              <h3>支援卡金技能</h3>
              {badges(skillGroups.support)}
              <h3>角色固有及金技能</h3>
              {badges(skillGroups.character)}
              <h3>{competition.scenario === 'uaf' ? '剧本金技能（U.A.F. 参考）' : '剧本金技能'}</h3>
              {competition.scenario === undefined ? <span className="note">育成剧本待确认</span> : badges(skillGroups.scenario)}
              {skillGroups.links.length > 0 && (
                <>
                  <p className="note">剧本联动「With」候选，育成时可选其一</p>
                  {badges(skillGroups.links)}
                  <div className="competition-controls competition-gold-actions">
                    <label>导入联动金技能 <select value={linkId ?? ''} onChange={event => {
                      setSelectedLink(current => ({ ...current, [index]: event.target.value }));
                      setImportError(undefined);
                    }}>
                      <option value="">选填</option>
                      {skillGroups.links.map(id => {
                        const skill = skillsForIds(skillBranches(id))[0];
                        return skill === undefined ? null : <option key={id} value={id}>{skill.name.replace(/\([12]\)$/, '')}</option>;
                      })}
                    </select></label>
                  </div>
                </>
              )}
            </section>
            {editing?.entrant === index && <SupportPicker key={`${editing.slot}:${editing.mode}`} entrant={entrant}
              position={editing.slot} mode={editing.mode} onClose={() => {
              setEditing(undefined);
              supportPickerTrigger.current?.focus();
            }} onPick={id => {
              const slot = editing.slot;
              update(index, current => {
                if (editing.mode === 'main') return selectMainSupport(current, slot, id);
                const card = SUPPORT_BY_ID.get(id);
                if (card === undefined || current.supportIds[slot] == null || current.supportIds[slot] === card.id ||
                    supportConflict(card, current, slot) !== undefined) return current;
                return { ...current, supportAlternatives: current.supportAlternatives.map((ids, at) =>
                  at === slot && !ids.includes(card.id) ? [...ids, card.id] : ids) };
              });
              setEditing(undefined);
              supportPickerTrigger.current?.focus();
            }} />}
          </article>
        );
      })}
    </section>
  );
}
