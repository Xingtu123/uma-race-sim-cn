import { useId, useMemo, useRef, useState } from 'react';
import { CHARACTERS, characterSearchNames, findCharacter, matchesCharacterSearch } from '../lib/characters';
import { baseAffinity, pedigreeConflict, pedigreeSlots, slotAffinity, type PedigreeChoices } from '../lib/pedigree';

const LABELS = ['父辈 1', '父辈 2', '祖辈 1-1', '祖辈 1-2', '祖辈 2-1', '祖辈 2-2'] as const;
const nameOrder = new Intl.Collator('zh-Hans');

interface Props {
  trainee: string | undefined;
  inherited: readonly (string | null)[];
  choices: PedigreeChoices;
  portrait: (id: string) => string | undefined;
  onConfirm: (choices: PedigreeChoices, cards: readonly (string | null)[]) => void;
}

export function CompetitionPedigree({ trainee, inherited, choices, portrait, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [opened, setOpened] = useState(false);
  const [active, setActive] = useState<number>();
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<PedigreeChoices>({});
  const slots = useMemo(() => pedigreeSlots(trainee, inherited, draft), [trainee, inherited, draft]);
  const scores = slots.map((card, slot) => slotAffinity(trainee, slots, slot, card));
  const candidates = useMemo(() => {
    if (active === undefined) return [];
    return CHARACTERS.filter(card => !pedigreeConflict(trainee, slots, active, card.id) &&
      matchesCharacterSearch(query, characterSearchNames(card)))
      .map(card => ({ card, score: slotAffinity(trainee, slots, active, card.id) }))
      .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity) || nameOrder.compare(a.card.name, b.card.name));
  }, [trainee, slots, active, query]);

  function choose(slot: number, card: string | null | undefined) {
    if (card != null && pedigreeConflict(trainee, slots, slot, card)) return;
    const next = { ...draft };
    if (card === undefined) delete next[slot];
    else next[slot] = card;
    setDraft(next);
    setActive(undefined);
  }

  function avatar(id: string | null | undefined, alt = '') {
    const src = id ? portrait(id) : undefined;
    return src ? <img className="pedigree-avatar" alt={alt} src={src} /> :
      <span aria-hidden="true" className="pedigree-avatar pedigree-placeholder">{findCharacter(id ?? undefined)?.characterName.slice(0, 1) ?? '＋'}</span>;
  }

  function node(slot: number) {
    const card = findCharacter(slots[slot] ?? undefined);
    return <div key={slot} className={`pedigree-node pedigree-node-${slot}`}>
      <span className="pedigree-score">{LABELS[slot]} · {slot === 1 ? '计入合计' : '相性'} {scores[slot] ?? '—'}</span>
      {slot === 1 && <small>{secondParentBreakdown(card?.id)}</small>}
      <button type="button" className="pedigree-selection" aria-label={`选择${LABELS[slot]}`}
        aria-expanded={active === slot} onClick={() => { setQuery(''); setActive(active === slot ? undefined : slot); }}>
        {avatar(card?.id)}<span>{card?.name ?? '选择种马'} <span aria-hidden="true">▾</span></span>
      </button>
      {card && slot < 2 && draft[slot] === undefined && <small>来自主要继承固有</small>}
    </div>;
  }

  function secondParentBreakdown(id: string | undefined) {
    if (id === undefined || trainee === undefined || !slots[0]) return undefined;
    const direct = baseAffinity(trainee, id);
    const pairing = baseAffinity(slots[0], id);
    return direct === undefined || pairing === undefined ? undefined : `与育成马 ${direct} ＋ 双亲 ${pairing}`;
  }

  return <>
    <button type="button" className="skill-action competition-pedigree-trigger" aria-haspopup="dialog"
      onClick={() => { setDraft(choices); dialog.current?.showModal(); setOpened(true); }}>种马选择</button>
    <dialog className="competition-pedigree-dialog" ref={dialog} aria-labelledby={title}
      onClose={() => { setActive(undefined); setOpened(false); }}>
      <header className="pedigree-header">
        <h2 id={title}>种马选择</h2>
        <div className="pedigree-header-actions">
          <button type="button" className="skill-action" onClick={() => {
            setDraft(Object.fromEntries(LABELS.map((_, slot) => [slot, null])));
            setActive(undefined);
          }}>重置</button>
          <button type="button" aria-label="关闭种马选择" className="skill-action" onClick={() => dialog.current?.close()}>关闭</button>
          <button type="button" className="skill-action pedigree-confirm" onClick={() => {
            onConfirm(draft, slots);
            dialog.current?.close();
          }}>确定</button>
        </div>
      </header>
      {opened && <><p className="pedigree-summary">基础相性合计 <strong>{trainee ? scores.reduce<number>((sum, score) => sum + (score ?? 0), 0) : '—'}</strong>
        {' · '}日服解包参考，未计共同胜鞍。{!trainee && '先选定出战马娘即可查看相性。'}</p>
      <div className="pedigree-scroll">
        <div className="pedigree-tree">
          <span className="pedigree-column-label">育成马娘</span><span className="pedigree-column-label">父辈</span><span className="pedigree-column-label">祖辈</span>
          <div className="pedigree-node pedigree-trainee">
            {trainee ? avatar(trainee, findCharacter(trainee)?.name) : <strong>尚未选择出战马娘</strong>}
          </div>
          {LABELS.map((_, slot) => node(slot))}
        </div>
      </div>
      {active !== undefined && <section className="pedigree-options" aria-label={`${LABELS[active]}种马列表`}>
        <label>{LABELS[active]}<input key={active} autoFocus type="search" value={query} placeholder="搜索角色名或卡面" onChange={event => setQuery(event.currentTarget.value)} /></label>
        <div className="pedigree-options-actions">
          {active < 2 && <button type="button" className="skill-action" onClick={() => choose(active, undefined)}>随主要继承固有</button>}
          <button type="button" className="skill-action" onClick={() => choose(active, null)}>清空此位置</button>
        </div>
        <ul>{candidates.map(({ card, score }) => <li key={card.id}>
          <button type="button" onClick={() => choose(active, card.id)} aria-pressed={slots[active] === card.id}>
            {avatar(card.id)}<b className="pedigree-option-score">{score ?? '—'}</b>
            <span>{card.name}{active === 1 && <small className="pedigree-breakdown">{secondParentBreakdown(card.id)}</small>}</span>
          </button>
        </li>)}</ul>
        {candidates.length === 0 && <p>没有匹配的马娘。</p>}
      </section>}
      <footer>确定后，两栏继承固有按当前种马重新填入。双亲关系只计一次，列在父辈 2；祖辈按所在分支的三方共同关系计分。{' '}
        <a href="https://wiki.biligame.com/umamusume/相性计算器计算方法" target="_blank" rel="noreferrer">计分规则 ↗</a>{' · '}
        <a href="https://gametora.com/umamusume/compatibility" target="_blank" rel="noreferrer">数据来源 ↗</a>
      </footer></>}
    </dialog>
  </>;
}
