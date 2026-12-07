import { useEffect, useMemo, useRef, useState } from 'react';
import { simulate, type Course, type RunnerConfig } from '@uma-race-sim/engine';
import { CharacterPicker } from './CharacterPicker';
import { CompetitionInheritance } from './CompetitionInheritance';
import { SkillBadge } from './SkillBadge';
import { findCharacter, skillBranches } from '../lib/characters';
import {
  COMPETITION_TACTICS, SUPPORT_BY_ID, SUPPORT_CARDS, SUPPORT_TYPES, SUPPORT_TYPE_ORDER, competitionCharacterLink,
  deckGoldSkillIds, scenarioGoldSkillIds, supportConflict, validSupportDeck, validInheritanceSlots,
  readCompetitionLineup, supportWikiLink, writeCompetitionLineup, type Competition, type CompetitionEntrant,
  type CompetitionTactic, type SupportCard, type SupportType,
} from '../lib/competition';
import { assessCompetitionSkill, findCompetitionAccelerationPartner } from '../lib/competitionSkillAssessment';
import { skillsForIds, TACTIC_LABEL } from '../lib/sim';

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
        : <img className="competition-support-image" src={image} alt="" loading="lazy" width={144} height={192} />}
      {card.rarity === 'SSR'
        ? <img className="competition-rarity-badge" src={badges['../assets/support-badges/rarity-ssr.png']} alt="" />
        : <span className="competition-rarity-tag">{card.rarity}</span>}
      <TypeBadge type={card.type} />
    </span>
  );
}

function SupportPicker({ entrant, position, onClose, onPick }: {
  entrant: CompetitionEntrant;
  position: number;
  onClose: () => void;
  onPick: (id: string | null) => void;
}): JSX.Element {
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState('SSR');
  const [type, setType] = useState<SupportType>();
  const words = query.normalize('NFKC').toLowerCase().trim().split(/\s+/);
  const matches = SUPPORT_CARDS.filter(card => (!rarity || card.rarity === rarity) && (!type || card.type === type) &&
    words.every(word => `${card.name} ${card.id}`.normalize('NFKC').toLowerCase().includes(word)));

  return (
    <section className="competition-support-picker" aria-label={`选择第 ${position + 1} 张协助卡`}>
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
        {entrant.supportIds[position] !== null && <button type="button" onClick={() => onPick(null)}>移除此卡</button>}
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
                const reason = conflict === 'character' ? '与出战马娘同角色' : '已配同角色协助卡';
                const label = conflict === undefined ? card.name : `${card.name} · ${reason}`;
                return (
                  <button key={card.id} className="competition-card-option" type="button" disabled={conflict !== undefined}
                    aria-label={label} title={label} aria-pressed={entrant.supportIds[position] === card.id}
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

export function CompetitionLineup({ competition, course, runners, active = true, onRank }: {
  competition: Competition;
  course: Course;
  runners: ReadonlyMap<CompetitionTactic, RunnerConfig>;
  active?: boolean;
  onRank: (tactic: CompetitionTactic) => void;
}): JSX.Element {
  const [lineup, setLineup] = useState(() => readCompetitionLineup(competition));
  const [editing, setEditing] = useState<{ entrant: number; slot: number }>();
  const supportPickerTrigger = useRef<HTMLButtonElement | null>(null);
  const [deckNotice, setDeckNotice] = useState<{ entrant: number; removed: number }>();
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
                const removed = entrant.supportIds.filter((id, slot) => id !== null && supportIds[slot] === null).length;
                setDeckNotice(removed > 0 ? { entrant: index, removed } : undefined);
                update(index, current => ({ ...current, characterId, supportIds: validSupportDeck(current.supportIds, characterId) }));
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
                  const open = editing?.entrant === index && editing.slot === slot;
                  return (
                    <div key={slot} className="competition-deck-slot">
                      {card !== undefined && <a href={supportWikiLink(card)} target="_blank" rel="noopener noreferrer"
                        className="competition-wiki-link" aria-label={`在 BWIKI 查看 ${card.name}`} title={card.name}>
                        <SupportImage card={card} />
                      </a>}
                      <button type="button" className={card === undefined ? 'competition-slot-add' : 'competition-card-edit'}
                        aria-expanded={open} aria-label={`${card === undefined ? '选择' : '更换'}第 ${slot + 1} 张协助卡`}
                        title={card === undefined ? '选择协助卡' : '更换协助卡'}
                        onClick={event => {
                          supportPickerTrigger.current = event.currentTarget;
                          setEditing(open ? undefined : { entrant: index, slot });
                        }}>
                        {card === undefined ? '+' : '↻'}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="competition-deck-actions">
                <button type="button" className="skill-action" disabled={entrant.supportIds.every(id => id === null)}
                  onClick={() => {
                    update(index, current => ({ ...current, supportIds: validSupportDeck([]) }));
                    setEditing(current => current?.entrant === index ? undefined : current);
                    setDeckNotice(current => current?.entrant === index ? undefined : current);
                  }}>重置配卡</button>
              </div>
              <CompetitionInheritance selected={entrant.inheritanceIds}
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
              <h3>支援卡金技能</h3>
              {badges(skillGroups.support)}
              <h3>角色固有及金技能</h3>
              {badges(skillGroups.character)}
              <h3>{competition.scenario === 'uaf' ? '剧本金技能（U.A.F. 参考）' : '剧本金技能'}</h3>
              {badges(skillGroups.scenario)}
              {skillGroups.links.length > 0 && (
                <>
                  <p className="note">剧本联动「With」候选，育成时可选其一</p>
                  {badges(skillGroups.links)}
                </>
              )}
            </section>
            {editing?.entrant === index && <SupportPicker key={editing.slot} entrant={entrant} position={editing.slot} onClose={() => {
              setEditing(undefined);
              supportPickerTrigger.current?.focus();
            }} onPick={id => {
              const slot = editing.slot;
              update(index, current => {
                const card = id === null ? undefined : SUPPORT_BY_ID.get(id);
                if (card !== undefined && supportConflict(card, current, slot) !== undefined) return current;
                return { ...current, supportIds: current.supportIds.map((value, i) => i === slot ? id : value) };
              });
              setEditing(undefined);
            }} />}
          </article>
        );
      })}
    </section>
  );
}
