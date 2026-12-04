import { useState } from 'react';
import { CHARACTERS, findCharacter, type CharacterCard } from '../lib/characters';

const avatars = import.meta.glob('../assets/character-avatars/*.png', {
  eager: true, query: '?inline', import: 'default',
}) as Record<string, string>;

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function fuzzyMatch(text: string, query: string): boolean {
  const letters = [...query];
  let index = 0;
  for (const char of text) {
    if (char === letters[index]) index++;
    if (index === letters.length) return true;
  }
  return letters.length === 0;
}

export function CharacterPicker({ selectedId, onSelect, portrait }: {
  selectedId: string | undefined;
  onSelect: (id: string | undefined) => boolean;
  portrait?: { label: string; wikiUrl?: string; imageFor: (id: string) => string | undefined };
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [capacityError, setCapacityError] = useState(false);
  const selected = findCharacter(selectedId);
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  const matches = CHARACTERS.filter(card => terms.every(term =>
    [card.name, ...card.aliases, card.id].some(name => fuzzyMatch(normalize(name), term))));
  const groups = new Map<string, CharacterCard[]>();
  for (const card of matches) {
    const cards = groups.get(card.characterKey) ?? [];
    cards.push(card);
    groups.set(card.characterKey, cards);
  }
  function select(id: string | undefined): void {
    if (!onSelect(id)) {
      setCapacityError(true);
      return;
    }
    setOpen(false);
    setQuery('');
    setCapacityError(false);
  }

  const imageFor = (id: string): string | undefined =>
    portrait?.imageFor(id) ?? avatars[`../assets/character-avatars/${id}.png`];

  return (
    <section aria-label={portrait?.label}>
      {portrait === undefined ? (
        <>
          <h2>赛马娘 <span className="meta">选填</span></h2>
          <div className="character-controls">
            <button type="button" className="character-choice" aria-expanded={open} onClick={() => setOpen(!open)}>
              {selected === undefined ? '选择赛马娘' : (
                <>
                  <img src={imageFor(selected.id)} alt="" width={36} height={36} />
                  <span>{selected.name}</span>
                </>
              )}
            </button>
            {selected !== undefined && <button type="button" className="skill-action" onClick={() => select(undefined)}>取消选择</button>}
          </div>
        </>
      ) : (
        <div className="competition-portrait">
          {selected === undefined ? (
            <button type="button" className="competition-slot-add" aria-label={`选择${portrait.label}赛马娘`}
              aria-expanded={open} title="选择赛马娘" onClick={() => setOpen(!open)}>+</button>
          ) : (
            <>
              <a className="competition-wiki-link" href={portrait.wikiUrl} target="_blank" rel="noopener noreferrer"
                aria-label={`在 BWIKI 查看 ${selected.name}`} title={selected.name}>
                <img src={imageFor(selected.id)} alt="" />
              </a>
              <button type="button" className="competition-card-edit" aria-expanded={open} aria-label="更换马娘"
                title="更换马娘" onClick={() => setOpen(!open)}>↻</button>
              <button type="button" className="competition-card-remove" aria-label="移除马娘"
                title="移除马娘" onClick={() => select(undefined)}>×</button>
            </>
          )}
        </div>
      )}
      {open && (
        <div className="character-picker">
          <input type="text" value={query} placeholder="搜索角色名或卡面名" aria-label="搜索赛马娘"
            onChange={event => { setQuery(event.target.value); setCapacityError(false); }} />
          {capacityError && <p className="note" role="status">技能栏空间不足，请先移除部分技能。</p>}
          {matches.length === 0 ? <p className="note">没有匹配的赛马娘。</p> : (
            <div className="character-groups" aria-label="赛马娘卡面">
              {[...groups].map(([key, cards]) => (
                <section key={key} className="character-group" aria-label={cards[0]!.characterName}>
                  <h3>{cards[0]!.characterName}</h3>
                  <div className="character-grid">
                    {cards.map(card => (
                      <button key={card.id} type="button" aria-pressed={card.id === selectedId} aria-label={card.name}
                        className="character-card" onClick={() => select(card.id)}>
                        <img src={imageFor(card.id)} alt="" loading="lazy" width={48} height={48} />
                        <span>{card.name.endsWith(card.characterName)
                          ? card.name.slice(0, -card.characterName.length).trim() || card.name : card.name}</span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
