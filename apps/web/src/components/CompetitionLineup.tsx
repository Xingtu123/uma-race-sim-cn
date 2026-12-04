import { useEffect, useState } from 'react';
import { CharacterPicker } from './CharacterPicker';
import { SkillBadge } from './SkillBadge';
import { findCharacter, skillBranches } from '../lib/characters';
import {
  COMPETITION_TACTICS, SUPPORT_BY_ID, SUPPORT_CARDS, SUPPORT_TYPES, SUPPORT_TYPE_ORDER, competitionCharacterLink,
  deckGoldSkillIds,
  readCompetitionLineup, supportWikiLink, writeCompetitionLineup, type Competition, type CompetitionEntrant,
  type CompetitionTactic, type SupportCard, type SupportType,
} from '../lib/competition';
import { skillsForIds, TACTIC_LABEL } from '../lib/sim';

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

function SupportPicker({ entrant, position, onPick }: {
  entrant: CompetitionEntrant;
  position: number;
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
      </div>
      {matches.length === 0 && <p className="note">没有匹配的协助卡。</p>}
      <div className="competition-card-browser">
        {SUPPORT_TYPE_ORDER.map(value => {
          const group = matches.filter(card => card.type === value);
          if (group.length === 0) return null;
          return (
            <div className="competition-card-grid" role="group" aria-label={SUPPORT_TYPES[value]} key={value}>
              {group.map(card => {
                const usedInAnotherSlot = entrant.supportIds.some((id, i) => id === card.id && i !== position);
                const label = usedInAnotherSlot ? `${card.name} · 已配卡` : card.name;
                return (
                  <button key={card.id} className="competition-card-option" type="button" disabled={usedInAnotherSlot}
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

export function CompetitionLineup({ competition, onRank }: {
  competition: Competition;
  onRank: (tactic: CompetitionTactic) => void;
}): JSX.Element {
  const [lineup, setLineup] = useState(() => readCompetitionLineup(competition));
  const [editing, setEditing] = useState<{ entrant: number; slot: number }>();
  useEffect(() => writeCompetitionLineup(competition, lineup), [competition, lineup]);

  function update(index: number, change: (entrant: CompetitionEntrant) => CompetitionEntrant): void {
    setLineup(rows => rows.map((entrant, at) => at === index ? change(entrant) : entrant));
  }

  return (
    <section className="competition-lineup" aria-labelledby="competition-lineup-heading">
      <h2 id="competition-lineup-heading">阵容配卡</h2>
      <p className="note">阵容按赛事自动保存。头像和卡图可查看 BWIKI，配卡仅用于记录育成方案。</p>
      {lineup.map((entrant, index) => {
        const character = findCharacter(entrant.characterId);
        const goldSkills = deckGoldSkillIds(entrant.supportIds).map(id => skillsForIds(skillBranches(id)));
        return (
          <article key={index} className="panel competition-entrant">
            <div className="competition-entrant-profile">
              <CharacterPicker selectedId={entrant.characterId} portrait={{
                label: `出战位 ${index + 1}`,
                wikiUrl: character === undefined ? undefined : competitionCharacterLink(character),
                imageFor: id => gachaAvatars[`../assets/competition-avatars/${id}.webp`],
              }} onSelect={characterId => { update(index, current => ({ ...current, characterId })); return true; }} />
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
                      onClick={() => setEditing(open ? undefined : { entrant: index, slot })}>
                      {card === undefined ? '+' : '↻'}
                    </button>
                  </div>
                );
              })}
            </div>
            {goldSkills.length > 0 && (
              <section className="competition-gold-skills" aria-label="协助卡可获得的金技能">
                <h3>可获得的金技能</h3>
                <div className="competition-gold-icons">
                  {goldSkills.map(variants => {
                    const skill = variants[0];
                    return skill === undefined ? null : <SkillBadge key={skill.id} skill={skill} variants={variants} iconOnly />;
                  })}
                </div>
              </section>
            )}
            {editing?.entrant === index && <SupportPicker key={editing.slot} entrant={entrant} position={editing.slot} onPick={id => {
              const slot = editing.slot;
              update(index, current => ({
                ...current, supportIds: current.supportIds.map((value, i) => i === slot ? id : value),
              }));
              setEditing(undefined);
            }} />}
          </article>
        );
      })}
    </section>
  );
}
