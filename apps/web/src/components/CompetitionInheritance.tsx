import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { findInheritedUnique, searchInheritedUniques } from '../lib/characters';
import { MAIN_INHERITANCE_COUNT } from '../lib/competition';
import { SkillBadge } from './SkillBadge';

export function CompetitionInheritance({ selected, onChange, onReset, deckReset, pedigree }: {
  selected: readonly (string | null)[];
  onChange: (slot: number, id: string | null) => void;
  onReset: () => void;
  deckReset: ReactNode;
  pedigree?: ReactNode;
}): JSX.Element {
  const [activeSlot, setActiveSlot] = useState<number>();
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => activeSlot === undefined ? [] : searchInheritedUniques(query), [activeSlot, query]);

  useEffect(() => {
    if (activeSlot !== undefined) searchRef.current?.focus();
  }, [activeSlot]);

  const groups = [
    { label: '主要继承固有', start: 0, ids: selected.slice(0, MAIN_INHERITANCE_COUNT) },
    { label: '非主要继承固有', start: MAIN_INHERITANCE_COUNT, ids: selected.slice(MAIN_INHERITANCE_COUNT) },
  ];
  const groupLabel = activeSlot === undefined || activeSlot < MAIN_INHERITANCE_COUNT ? '主要' : '非主要';
  const close = (): void => setActiveSlot(undefined);

  function toggleSlot(slot: number): void {
    setQuery('');
    setActiveSlot(current => current === slot ? undefined : slot);
  }

  return (
    <section className="competition-inheritance" aria-label="继承固有">
      <div className="competition-inheritance-heading">
        <h3>继承固有</h3>
        <div className="competition-deck-actions">
          {deckReset}
          <button type="button" className="skill-action" disabled={selected.every(id => id === null)}
            onClick={() => { onReset(); close(); }}>重置固有</button>
        </div>
      </div>
      {groups.map(({ label, start, ids }) => (
        <fieldset key={label}>
          <legend>{label}</legend>
          <div className="competition-inheritance-slots">
            {ids.map((id, index) => {
              const slot = start + index;
              const slotLabel = `${label} ${index + 1}`;
              const inherited = findInheritedUnique(id);
              return (
                <div className="competition-inheritance-slot" key={slot} role="group" aria-label={slotLabel}>
                  {inherited === undefined ? (
                    <button type="button" aria-label={`选择${slotLabel}`}
                      aria-expanded={activeSlot === slot} onClick={() => toggleSlot(slot)}>＋</button>
                  ) : (
                    <>
                      <SkillBadge skill={inherited.variants[0]} variants={inherited.variants} name={inherited.name}
                        onActivate={() => toggleSlot(slot)} />
                      <button type="button" className="skill-action" aria-label={`移除 ${inherited.name}`}
                        onClick={() => { onChange(slot, null); if (activeSlot === slot) close(); }}>×</button>
                    </>
                  )}
                </div>
              );
            })}
            {start === MAIN_INHERITANCE_COUNT && pedigree}
          </div>
        </fieldset>
      ))}
      {activeSlot !== undefined && (
        <div className="competition-inheritance-picker">
          <div className="skill-search competition-inheritance-search">
            <input ref={searchRef} type="text" value={query} aria-label={`搜索${groupLabel}继承固有`}
              placeholder="搜索马娘名、卡面名或技能名" onChange={event => setQuery(event.currentTarget.value)} />
            <button type="button" onClick={close}>收起</button>
          </div>
          {matches.length === 0 ? <p className="note">没有匹配的继承固有。</p> : (
            <div className="competition-inheritance-list">
              {matches.map(({ id, card, name, variants }) => {
                const used = selected.some((value, slot) => value === id && slot !== activeSlot);
                return (
                  <div key={id} className="competition-inheritance-option">
                    <SkillBadge skill={variants[0]} variants={variants} name={name}
                      onActivate={used ? undefined : () => { onChange(activeSlot, id); close(); }} />
                    <span className="meta">{card.name}{used && ' · 已选择'}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
