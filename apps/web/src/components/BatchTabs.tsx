import { useEffect, useRef, useState, type PointerEvent } from 'react';

type Drag = { from: number; target: number; after: boolean; x: number; y: number };

function locate(button: HTMLElement, from: number, x: number, y: number): Drag {
  const tabs = Array.from(button.parentElement!.children);
  const target = tabs.findIndex(tab => {
    const r = tab.getBoundingClientRect();
    return x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 6 && y <= r.bottom + 6;
  });
  const rect = tabs[target]?.getBoundingClientRect();
  return { from, target, after: !!rect && x > rect.left + rect.width / 2, x, y };
}

export function BatchTabs({ count, active, onSelect, onMove }: {
  count: number; active: number; onSelect: (index: number) => void;
  onMove: (from: number, to: number) => void;
}) {
  const [drag, setDrag] = useState<Drag>();
  const press = useRef<{ id: number; timer: number; ready: boolean }>();
  const suppressClick = useRef(false);
  function cancel() {
    window.clearTimeout(press.current?.timer);
    press.current = undefined;
    setDrag(undefined);
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', escape);
    return () => {
      window.clearTimeout(press.current?.timer);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', escape);
    };
  }, []);

  function start(e: PointerEvent<HTMLButtonElement>, from: number) {
    if (!e.isPrimary || e.button !== 0) return;
    suppressClick.current = false;
    if (count < 2) return;
    const { currentTarget, pointerId, clientX, clientY } = e;
    currentTarget.setPointerCapture(pointerId);
    const timer = window.setTimeout(() => {
      if (press.current?.id !== pointerId) return;
      press.current.ready = true;
      suppressClick.current = true;
      setDrag(locate(currentTarget, from, clientX, clientY));
    }, 260);
    press.current = { id: pointerId, timer, ready: false };
  }

  function finish(e: PointerEvent<HTMLButtonElement>, from: number) {
    if (press.current?.id !== e.pointerId) return;
    const ready = press.current.ready;
    cancel();
    if (!ready) return;
    const { target, after } = locate(e.currentTarget, from, e.clientX, e.clientY);
    if (target < 0) return;
    const gap = target + Number(after);
    const to = gap > from ? gap - 1 : gap;
    if (to !== from) {
      onMove(from, to);
      e.currentTarget.parentElement!.querySelectorAll('button')[to]?.focus({ preventScroll: true });
    }
  }

  return <>
    <div className="batch-race-actions batch-tabs" role="group" aria-label="选择参赛配置">
      {Array.from({ length: count }, (_, index) => <button key={index} className="batch-race-button"
        type="button" aria-pressed={active === index} title="长按拖动排序，也可按 Alt + 左右方向键移动"
        data-moving={drag?.from === index || undefined}
        data-insert={drag?.target === index && drag.from !== index ? (drag.after ? 'after' : 'before') : undefined}
        onContextMenu={e => e.preventDefault()}
        onPointerDown={e => start(e, index)}
        onPointerMove={e => {
          if (press.current?.id === e.pointerId && press.current.ready)
            setDrag(locate(e.currentTarget, index, e.clientX, e.clientY));
        }}
        onPointerUp={e => finish(e, index)}
        onLostPointerCapture={e => { if (press.current?.id === e.pointerId) cancel(); }}
        onPointerCancel={cancel}
        onKeyDown={e => {
          if (!e.altKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
          e.preventDefault();
          const to = index + (e.key === 'ArrowLeft' ? -1 : 1);
          if (to < 0 || to >= count) return;
          onMove(index, to);
          e.currentTarget.parentElement!.querySelectorAll('button')[to]?.focus();
        }}
        onClick={e => { if (!e.detail || !suppressClick.current) onSelect(index); }}>配置 {index + 1}</button>)}
    </div>
    {drag && <span aria-hidden="true" className="batch-tab-preview"
      style={{ left: drag.x, top: drag.y }}>配置 {drag.from + 1}</span>}
  </>;
}
