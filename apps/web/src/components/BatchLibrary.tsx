import { useEffect, useRef, useState } from 'react';
import { findCharacter } from '../lib/characters';
import { gachaAvatarFor } from '../lib/characterMedia';
import { batchEntryFrom, readBatchLibrary, writeBatchLibrary, type BatchPreset, type BatchRaceEntry } from '../lib/savedConfig';
import { TACTIC_LABEL } from '../lib/sim';

function summary(entry: BatchRaceEntry) {
  return [findCharacter(entry.characterId)?.characterName, entry.trainer, entry.rating, TACTIC_LABEL[entry.tactic]]
    .filter(Boolean).join(' · ');
}

export function BatchLibrary({ mode, current, slot, canAdd, onClose, onLoad }: {
  mode: 'load' | 'save';
  current?: BatchRaceEntry;
  slot: number;
  canAdd: boolean;
  onClose: () => void;
  onLoad: (entry: BatchRaceEntry, append: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<BatchPreset[]>();
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [name, setName] = useState(current ? [findCharacter(current.characterId)?.characterName ?? '配置 ' + slot,
    current.trainer, current.rating].filter(Boolean).join(' · ') : '');
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector('input')?.select();
    try { setItems(readBatchLibrary()); }
    catch { setError('无法读取配置库，请检查浏览器的本地存储设置。'); }
    return () => el.close();
  }, []);

  function persist(next: BatchPreset[]) {
    try {
      writeBatchLibrary(next);
      setItems(next);
      setError('');
      return true;
    } catch {
      setError('写入失败，请检查浏览器存储权限和剩余空间。');
      return false;
    }
  }

  const matches = items?.filter(item => [item.name, summary(item.entry), findCharacter(item.entry.characterId)?.name]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <dialog ref={dialog} className="batch-library" aria-labelledby="library-title" onCancel={onClose}>
    <div className="batch-race-heading">
      <h2 id="library-title">{mode === 'save' ? '保存配置' : '配置库'}</h2>
      <button type="button" className="batch-race-button" onClick={onClose}>关闭</button>
    </div>
    {mode === 'save' && current ? <form onSubmit={event => {
      event.preventDefault();
      const key = name.trim();
      if (!items || !key) return;
      if (items.some(item => item.name === key) && !window.confirm('覆盖配置库中的「' + key + '」？')) return;
      if (persist([{ name: key, entry: batchEntryFrom(current) }, ...items.filter(item => item.name !== key)])) onClose();
    }}>
      <label>配置名称<input value={name} onChange={event => setName(event.target.value)} required /></label>
      <p className="note">{summary(current)} · {current.skillIds.length} 个技能</p>
      <p className="note">保存在当前浏览器，包含角色、属性、适性、跑法、干劲、训练员、评分和技能。比赛环境单独保留。</p>
      <button type="submit" className="batch-race-button batch-race-copy" disabled={!items || !name.trim()}>保存</button>
    </form> : <>
      <input aria-label="搜索配置" placeholder="搜索配置名、赛马娘、训练员或评分" value={query} onChange={e => setQuery(e.target.value)} />
      <p className="note">{current ? '载入会替换当前配置 ' + slot + '，其他配置和比赛环境保持不变。' : '选择一条配置加入比赛。'}</p>
      {matches?.length === 0 && <p className="note">{items?.length ? '没有匹配的配置。' : '配置库为空。在参赛配置中点击「保存配置」即可收藏。'}</p>}
      {matches?.map(item => {
        const { entry } = item;
        const avatar = entry.characterId && gachaAvatarFor(entry.characterId);
        const { speed, stamina, power, guts, wisdom } = entry.stats;
        return <article key={item.name}>
          {avatar && <img src={avatar} width="60" height="60" alt={findCharacter(entry.characterId)?.name} />}
          <div className="batch-library-info">
            <strong>{item.name}</strong>
            <span>{summary(entry)} · 距离 {entry.distanceAptitude} / 场地 {entry.surfaceAptitude} · {entry.skillIds.length} 技能</span>
            <span>速 {speed}　耐 {stamina}　力 {power}　根 {guts}　智 {wisdom}</span>
          </div>
          <div className="batch-race-actions">
            {current && <button type="button" className="batch-race-button batch-race-copy" onClick={() => onLoad(entry, false)}>载入配置 {slot}</button>}
            {canAdd && <button type="button" className="batch-race-button" onClick={() => onLoad(entry, true)}>新增为配置</button>}
            <button type="button" className="batch-race-button" onClick={() => {
              if (items && window.confirm('从配置库删除「' + item.name + '」？')) persist(items.filter(x => x !== item));
            }}>删除</button>
          </div>
        </article>;
      })}
    </>}
    {error && <p role="alert">{error}</p>}
  </dialog>;
}
