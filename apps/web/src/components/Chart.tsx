import { useDarkTheme } from '../lib/theme';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SimResult } from '@uma-race-sim/engine';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { StaminaLegend, staminaMarkers } from './StaminaLegend';

interface Props {
  distance: number;
  result: SimResult;
  /** 两图联动悬停:App 持有的全局悬停距离(null = 无);onHover 上报本图光标位置 */
  hoverMeter: number | null;
  onHover: (m: number | null) => void;
  /** 每次重建后上报绘图区 bbox——仅作赛道条重新测量的触发器,定位以赛道条实测为准 */
  onPlotArea?: (area: { left: number; width: number }) => void;
}

/** 按等时间间隔取刻度，再用逐帧轨迹换算为距离坐标。 */
function timeTicks(x: Float64Array, t: Float64Array, width: number): Map<number, string> {
  const duration = t[t.length - 1] ?? 0;
  if (t.length < 2 || duration <= 0) return new Map();
  const target = duration / Math.max(2, Math.floor((width - 100) / 75));
  const base = 10 ** Math.floor(Math.log10(target));
  const step = base * ([1, 2, 5, 10].find(multiplier => multiplier * base >= target) ?? 10);
  const ticks = new Map<number, string>();
  let index = 1;
  for (let tick = 0; tick <= Math.floor(duration / step); tick++) {
    const seconds = tick * step;
    while (index < t.length - 1 && t[index]! < seconds) index++;
    const before = index - 1;
    const ratio = (seconds - t[before]!) / (t[index]! - t[before]!);
    const meter = x[before]! + (x[index]! - x[before]!) * ratio;
    ticks.set(meter, String(Number(seconds.toFixed(2))));
  }
  return ticks;
}

/** 悬浮提示使用光标对应的模拟帧，并把位置上报给赛道条。 */
function makeTooltipPlugin(
  getEl: () => HTMLDivElement,
  hoverCb: () => (m: number | null) => void,
  t: Float64Array,
  speed: Float64Array,
): uPlot.Plugin {
  return {
    hooks: {
      init(u) {
        u.over.appendChild(getEl());
      },
      setCursor(u) {
        const el = getEl();
        const cursor = u.cursor as unknown as { idx: number | null; left: number; top: number };
        if (cursor.idx == null) {
          el.style.display = 'none';
          hoverCb()(null);
          return;
        }
        const idx = cursor.idx;
        const x = u.data[0]![idx] as number;
        const v = u.data[1]![idx] as number;
        const pct = u.data[2]![idx] as number;
        const frame = Math.max(1, idx);
        const dt = t[frame]! - t[frame - 1]!;
        const accel = dt > 0 ? `${((speed[frame]! - speed[frame - 1]!) / dt).toFixed(2)} m/s²` : '—';
        el.textContent = `${Math.round(x)}m · 时间 ${t[idx]!.toFixed(2)} s · 速度 ${v.toFixed(2)} m/s · 加速度 ${accel} · 体力 ${pct.toFixed(1)}%`;
        el.style.display = 'block';
        el.style.left = `${Math.max(4, Math.min(cursor.left + 14, u.over.clientWidth - el.offsetWidth - 4))}px`;
        el.style.top = `${Math.max(4, Math.min(cursor.top - el.offsetHeight - 8, u.over.clientHeight - el.offsetHeight - 4))}px`;
        hoverCb()(x);
      },
    },
  };
}

/** 速度 + 剩余体力 双轴曲线(横轴=距离),悬浮显示具体数值;悬停与赛道条双向联动 */
export function Chart({ distance, result, hoverMeter, onHover, onPlotArea }: Props): JSX.Element {
  const dark = useDarkTheme();
  const { x, t, v, hp, maxHp, exhaustedAtMeter, staminaConservationAtMeter } = result;
  const markers = useMemo(() => staminaMarkers({ exhaustedAtMeter, staminaConservationAtMeter }),
    [exhaustedAtMeter, staminaConservationAtMeter]);
  const hpPct = useMemo(() => hp.map(value => value / maxHp * 100), [hp, maxHp]);
  const elRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const uRef = useRef<uPlot | null>(null);
  const hoverCb = useRef(onHover);
  hoverCb.current = onHover;
  const areaCb = useRef(onPlotArea);
  areaCb.current = onPlotArea;
  const [width, setWidth] = useState(900);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = elRef.current;
    const tip = tipRef.current;
    if (!el || !tip || width < 100) return;
    const ticks = timeTicks(x, t, width);
    const opts: uPlot.Options = {
      width,
      height: 318,
      title: '速度 / 剩余体力',
      cursor: { drag: { x: false, y: false } },
      plugins: [makeTooltipPlugin(() => tip, () => hoverCb.current, t, v)],
      hooks: {
        ready: [u => {
          const width = Math.min(64, u.over.clientWidth);
          let previous: number | undefined;
          for (const { kind, meter } of markers) {
            const x = u.valToPos(meter, 'x');
            const left = Math.max(0, Math.min(u.over.clientWidth - width, x - width / 2));
            const caption = document.createElement('span');
            caption.className = 'stamina-event-label';
            caption.textContent = kind === 'conservation' ? '耐力温存' : '耐力耗尽';
            caption.style.width = width + 'px';
            caption.style.left = (left - x - 1) + 'px';
            caption.style.top = previous !== undefined && Math.abs(left - previous) < width + 6 ? '30px' : '6px';
            previous = left;
            const marker = document.createElement('div');
            marker.className = 'stamina-marker chart-stamina-marker';
            marker.dataset.staminaEvent = kind;
            marker.setAttribute('aria-hidden', 'true');
            marker.style.left = `${u.valToPos(meter, 'x')}px`;
            marker.appendChild(caption);
            u.over.appendChild(marker);
          }
        }],
      },
      series: [
        { label: '距离 m' },
        {
          label: '速度 m/s',
          scale: 'v',
          stroke: dark ? '#80b6ff' : '#2563eb',
          width: 2,
          value: (u, v) => (v == null ? '--' : `${v.toFixed(2)} m/s`),
        },
        {
          label: '剩余体力 %',
          scale: 'pct',
          stroke: dark ? '#ffc16b' : '#d97706',
          width: 1.5,
          dash: [5, 4],
          value: (u, v) => (v == null ? '--' : `${v.toFixed(1)} %`),
        },
      ],
      axes: [
        {
          label: 'm',
          stroke: dark ? '#becbd9' : '#6b7280',
          grid: { stroke: dark ? '#394b5c' : '#e5e7eb' },
          ticks: { stroke: dark ? '#394b5c' : '#e5e7eb' },
          values: (u, vals) => vals.map(v => String(Math.round(v))),
        },
        { scale: 'v', label: 'm/s', stroke: dark ? '#80b6ff' : '#2563eb', grid: { show: false }, ticks: { stroke: dark ? '#394b5c' : '#e5e7eb' } },
        { scale: 'pct', label: '%', side: 1, stroke: dark ? '#ffc16b' : '#d97706', grid: { show: false }, ticks: { stroke: dark ? '#394b5c' : '#e5e7eb' } },
        {
          scale: 'x',
          side: 0,
          size: 25,
          label: '时间（秒）',
          labelSize: 18,
          stroke: dark ? '#becbd9' : '#6b7280',
          grid: { show: false },
          ticks: { stroke: dark ? '#394b5c' : '#cbd5e1' },
          splits: (_u, _axis, min, max) => [...ticks.keys()].filter(meter => meter >= min && meter <= max),
          values: (_u, meters) => meters.map(meter => ticks.get(meter) ?? ''),
        },
      ],
      scales: {
        x: { min: 0, max: distance, time: false },
        v: { range: (u, min, max) => [Math.floor(min - 0.5), Math.ceil(max + 0.5)] as [number, number] },
        pct: { range: [0, 105] as [number, number] },
      },
    };
    const data = [Array.from(x), Array.from(v), Array.from(hpPct)] as unknown as uPlot.AlignedData;
    const u = new uPlot(opts, data, el);
    uRef.current = u;
    areaCb.current?.({ left: u.bbox.left, width: u.bbox.width });
    return () => {
      uRef.current = null;
      u.destroy();
      if (tip.parentElement === el) el.removeChild(tip);
    };
  }, [dark, width, distance, x, t, v, hpPct, markers]);

  // 两图联动:赛道条悬停 → 曲线图光标移到对应距离(setCursor 吸附最近数据点并触发 tooltip)
  useEffect(() => {
    const u = uRef.current;
    if (!u || hoverMeter === null) return;
    const left = u.valToPos(hoverMeter, 'x');
    u.setCursor({ left, top: u.over.clientHeight / 2 });
  }, [hoverMeter]);

  return (
    <div className="chart-wrap" role="region" aria-label="速度和剩余体力" ref={wrapRef}>
      <div ref={elRef} />
      <div className="chart-tooltip" ref={tipRef} />
      {markers.length > 0 && <div className="legend"><StaminaLegend markers={markers} /></div>}
    </div>
  );
}
