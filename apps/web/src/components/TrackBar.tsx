import { useDarkTheme } from '../lib/theme';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Activation, Course } from '@uma-race-sim/engine';
import { activationRegions, courseCornerNumber, realStraights } from '@uma-race-sim/engine';
import { StaminaLegend, staminaMarkers, type StaminaEvents } from './StaminaLegend';

interface Props extends StaminaEvents {
  course: Course;
  tall?: boolean;
  activations: readonly Activation[];
  spurtStartMeter: number | null;
  spurtStartSec: number | null;
  /** 技能编号基准(= 消融表的行序,即 runner.skills 顺序):标记序号按技能而非按发动次数 */
  skillOrder: readonly string[];
  /** 两图联动悬停:App 持有的全局悬停距离(null = 无);onHover 上报本图鼠标位置 */
  hoverMeter: number | null;
  onHover: (m: number | null) => void;
  /** 曲线图上报的 bbox——仅作几何重测量的触发器(图表挂载/重建时变),定位以实测为准 */
  align?: { left: number; width: number };
  /** 悬停位置的数据快照(速度/体力),由 App 注入;用于赛道条 tooltip */
  describePoint?: (m: number) => string;
}

const H = 106;
const TRACK_TOP = 37;
const TRACK_HEIGHT = 23;
const TRACK_LINE_Y = 54;
const LABEL_HEIGHT = 22;
const LABEL_FONT = '600 11px system-ui';
const TRACK_BACKGROUNDS = { straight: '#bcebdc', corner: '#d8c9f4' } as const;
const TRACK_LINE_COLOR = '#243b67';
const FINAL_TRACK_LINE_COLOR = '#d21132';

const DISTANCE_FORMAT = new Intl.NumberFormat('zh-CN', { useGrouping: false, maximumFractionDigits: 1 });
const DISTANCE_ROW_HEIGHT = 28;

function drawTrackSegment(
  ctx: CanvasRenderingContext2D,
  left: number,
  right: number,
  kind: keyof typeof TRACK_BACKGROUNDS,
  final: boolean,
  trackExtension: number,
): void {
  const end = Math.max(left + 2, right);
  const lineY = TRACK_LINE_Y + trackExtension * 0.75;
  ctx.fillStyle = TRACK_BACKGROUNDS[kind];
  ctx.fillRect(left, TRACK_TOP, end - left, TRACK_HEIGHT + trackExtension);
  ctx.strokeStyle = final ? FINAL_TRACK_LINE_COLOR : TRACK_LINE_COLOR;
  ctx.lineWidth = final ? 3 : 2;
  ctx.beginPath();
  ctx.moveTo(left, lineY);
  if (kind === 'corner') {
    const rise = Math.min(30 + trackExtension * 1.4, (end - left) * 0.8);
    ctx.quadraticCurveTo((left + end) / 2, lineY - rise, end, lineY);
  } else {
    ctx.lineTo(end, lineY);
  }
  ctx.stroke();
}

function layoutSkillMarkers(activations: readonly Activation[], skillOrder: readonly string[], distance: number, width: number, trackHeight: number) {
  const measure = document.createElement('canvas').getContext('2d');
  if (measure) measure.font = LABEL_FONT;
  const rows: Array<Array<{ left: number; right: number }>> = [];
  const fired = new Map<string, number>();
  const markers = activations.map((activation, index) => {
    const occurrence = (fired.get(activation.skillId) ?? 0) + 1;
    fired.set(activation.skillId, occurrence);
    const skillNumber = skillOrder.indexOf(activation.skillId) + 1 || index + 1;
    const label = `${skillNumber} · ${activation.name}${occurrence > 1 ? `（第 ${occurrence} 次）` : ''}`;
    const labelWidth = Math.min(width, Math.ceil(measure?.measureText(label).width ?? label.length * 11) + 16);
    const x = Math.max(0.5, Math.min(width - 0.5, (activation.atMeter / distance) * width));
    const left = Math.max(0, Math.min(width - labelWidth, x - labelWidth / 2));
    const right = left + labelWidth;
    let row = rows.findIndex(items => items.every(item => right + 5 <= item.left || item.right + 5 <= left));
    if (row < 0) row = rows.push([]) - 1;
    rows[row]!.push({ left, right });
    return { activation, label, x, left, width: labelWidth, top: trackHeight + row * LABEL_HEIGHT };
  });
  return { markers, height: trackHeight + rows.length * LABEL_HEIGHT };
}

function layoutDistanceTicks(course: Course, width: number) {
  const locations = new Map<number, Array<{ full: string; short: string }>>();
  const add = (meter: number, full: string, short = full): void => {
    const labels = locations.get(meter) ?? [];
    labels.push({ full, short });
    locations.set(meter, labels);
  };
  add(0, '起点');
  add(course.phaseBounds.midStart, '中盘起点', '中盘起');
  add(course.phaseBounds.lateStart, '终盘起点', '终盘起');
  const finalCorner = course.corners.at(-1);
  for (const [index, corner] of course.corners.entries()) {
    const number = courseCornerNumber(index, course.corners.length);
    const name = corner === finalCorner ? '最终弯道' : `${number}号弯道`;
    const short = corner === finalCorner ? '末弯' : `${number}弯`;
    add(corner.start, `${name}起点`, `${short}入`);
    add(corner.end, `${name}终点`, `${short}出`);
  }
  const [finalStraight] = activationRegions({ kind: 'finalStraight' }, course);
  if (finalStraight !== undefined) add(finalStraight[0], '最终直线起点', '末直入');
  add(course.distance, '终点');

  const measure = document.createElement('canvas').getContext('2d');
  if (measure !== null) measure.font = LABEL_FONT;
  const rows: Array<Array<{ left: number; right: number }>> = [];
  const ticks = [...locations.entries()].sort(([a], [b]) => a - b).map(([meter, labels]) => {
    const label = labels.map(entry => entry.short).join(' · ');
    const title = labels.map(entry => entry.full).join(' / ');
    const distanceText = `${DISTANCE_FORMAT.format(meter)}米`;
    const textWidth = Math.max(...[distanceText, label].map(text => measure?.measureText(text).width ?? text.length * 11));
    const labelWidth = Math.min(width, Math.ceil(textWidth) + 6);
    const x = (meter / course.distance) * width;
    const left = Math.max(0, Math.min(width - labelWidth, x - labelWidth / 2));
    const right = left + labelWidth;
    let row = rows.findIndex(items => items.every(item => right + 4 <= item.left || item.right + 4 <= left));
    if (row < 0) row = rows.push([]) - 1;
    rows[row]!.push({ left, right });
    return { meter, label, title, distanceText, x, left, width: labelWidth, top: 8 + row * DISTANCE_ROW_HEIGHT };
  });
  return { ticks, height: 8 + rows.length * DISTANCE_ROW_HEIGHT };
}

/** 赛道条:弯道/坡度/阶段分界/技能发动点/体力归零点。
 *  画布用 margin/width 精确锚定到曲线图绘图区(.u-under)的实时 DOM 几何——
 *  浏览器缩放/窗口变化下两图逐像素对齐;悬停经 App 中转实现两图联动。 */
export function TrackBar({ course, tall = false, activations, spurtStartMeter, spurtStartSec, exhaustedAtMeter, staminaConservationAtMeter, skillOrder, hoverMeter, onHover, align, describePoint }: Props): JSX.Element {
  const dark = useDarkTheme();
  const spurtColor = dark ? '#e879f9' : '#a21caf';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const hoverCb = useRef(onHover);
  hoverCb.current = onHover;
  const pointCb = useRef(describePoint);
  pointCb.current = describePoint;
  /** 绘制 effect 注册的 tooltip 渲染器(依赖最新 course/activations 闭包) */
  const tipFn = useRef<((m: number) => void) | null>(null);
  const [width, setWidth] = useState(900);
  /** 曲线图绘图区相对本容器几何(left/width,CSS px);null = 图表未挂载 */
  const [plot, setPlot] = useState<{ left: number; width: number } | null>(null);
  const trackW = Math.max(1, plot?.width ?? width - 28);
  const padL = plot?.left ?? 14;
  const trackExtension = tall ? 28 : 0;
  const { midStart, lateStart } = course.phaseBounds;
  const phases = [
    { label: '序盘', start: 0, end: midStart },
    { label: '中盘', start: midStart, end: lateStart },
    { label: '终盘', start: lateStart, end: course.distance },
  ];
  const staminaEvents = staminaMarkers({ exhaustedAtMeter, staminaConservationAtMeter });
  const staminaLabels = staminaEvents.map(({ kind, meter }) => {
    const x = meter / course.distance * trackW;
    const left = Math.max(0, Math.min(trackW - 72, x - 36));
    return { kind, x, left };
  });
  const stacked = staminaLabels.length === 2 && Math.abs(staminaLabels[0]!.left - staminaLabels[1]!.left) < 78;
  const labelSpace = staminaLabels.length ? (stacked ? 2 : 1) * LABEL_HEIGHT : 0;
  const { markers, height } = useMemo(
    () => layoutSkillMarkers(activations, skillOrder, course.distance, trackW, H + trackExtension + labelSpace),
    [activations, skillOrder, course.distance, trackW, trackExtension, labelSpace],
  );
  const scale = useMemo(() => layoutDistanceTicks(course, trackW), [course, trackW]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // 追踪曲线图绘图区几何:图表挂载/重建(align 变化)或宽度变化后重新发现并挂 ResizeObserver。
  // align 的值不用于定位,仅作触发器;定位一律以实时测量为准。
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const plotEl = wrap.parentElement?.querySelector<HTMLDivElement>('.chart-wrap .u-under')
      ?? wrap.parentElement?.parentElement?.querySelector<HTMLDivElement>('.chart-wrap .u-under') ?? null;
    if (plotEl === null) {
      setPlot(null);
      return;
    }
    const update = (): void => {
      const pr = plotEl.getBoundingClientRect();
      const wr = wrap.getBoundingClientRect();
      if (pr.width <= 50) return;
      const left = pr.left - wr.left;
      setPlot(prev =>
        prev !== null && Math.abs(prev.left - left) < 0.5 && Math.abs(prev.width - pr.width) < 0.5
          ? prev
          : { left, width: pr.width },
      );
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(plotEl);
    return () => ro.disconnect();
  }, [width, activations, course, align]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const dpr = window.devicePixelRatio || 1;
    // 画布精确覆盖曲线图绘图区:margin-left 定位,宽度一致 → 缩放下逐像素对齐
    canvas.width = Math.round(trackW * dpr);
    canvas.height = Math.ceil(height * dpr);
    canvas.style.marginLeft = `${padL}px`;
    canvas.style.width = `${trackW}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const D = course.distance;
    const px = (m: number): number => (m / D) * trackW;
    const meterAt = (mx: number): number => (mx / trackW) * D;

    ctx.clearRect(0, 0, trackW, height);
    ctx.font = '10px system-ui';

    // 主轨道
    ctx.strokeStyle = dark ? '#c6d5e4' : '#3a465e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px(0), TRACK_LINE_Y + trackExtension * 0.75);
    ctx.lineTo(px(D), TRACK_LINE_Y + trackExtension * 0.75);
    ctx.stroke();

    const straights = realStraights(course);
    const finalCorner = course.corners.at(-1);
    const [finalStraight] = activationRegions({ kind: 'finalStraight' }, course);

    // 真实直线段(解包 straights;既非直线也非弯道的过渡区保持裸轨道)
    for (const s of straights) {
      if (s[0] === finalStraight?.[0] && s[1] === finalStraight[1]) continue;
      drawTrackSegment(ctx, px(s[0]), px(s[1]), 'straight', false, trackExtension);
    }

    // 过渡区(既非直线也非弯道,如 有馬記念 起跑后 100m):琥珀色斜纹,与直线明显区分
    const covered = [
      ...course.corners.map(c => [c.start, c.end] as [number, number]),
      ...straights,
    ].sort((a, b) => a[0] - b[0]);
    const orphans: Array<[number, number]> = [];
    let cursorM = 0;
    for (const [s, e] of covered) {
      if (s > cursorM + 1) orphans.push([cursorM, Math.min(s, D)]);
      cursorM = Math.max(cursorM, e);
    }
    if (D > cursorM + 1) orphans.push([cursorM, D]);
    if (orphans.length > 0) {
      const pat = document.createElement('canvas');
      pat.width = 8;
      pat.height = 8;
      const pc = pat.getContext('2d');
      if (pc !== null) {
        pc.fillStyle = 'rgba(224, 134, 60, 0.30)';
        pc.fillRect(0, 0, 8, 8);
        pc.strokeStyle = 'rgba(200, 100, 30, 0.95)';
        pc.lineWidth = 2;
        pc.beginPath();
        pc.moveTo(-2, 10);
        pc.lineTo(10, -2);
        pc.moveTo(-4, 4);
        pc.lineTo(4, -4);
        pc.moveTo(4, 12);
        pc.lineTo(12, 4);
        pc.stroke();
        const pattern = ctx.createPattern(pat, 'repeat');
        if (pattern !== null) {
          ctx.fillStyle = pattern;
          for (const [s, e] of orphans) ctx.fillRect(px(s), TRACK_TOP, Math.max(px(e) - px(s), 2), TRACK_HEIGHT + trackExtension);
        }
      }
    }

    if (finalStraight !== undefined) {
      const [start, end] = finalStraight;
      drawTrackSegment(ctx, px(start), px(end), 'straight', true, trackExtension);
    }

    // 坡道带(上坡红/下坡蓝)
    for (const s of course.slopes) {
      ctx.fillStyle = s.gradient > 0 ? '#d6454522' : '#3d8bfd22';
      ctx.fillRect(px(s.start), 63 + trackExtension, px(s.end) - px(s.start), 10);
      ctx.fillStyle = s.gradient > 0 ? (dark ? '#ff9999' : '#d6454599') : (dark ? '#8dc4ff' : '#3d8bfd99');
      ctx.fillText(`${s.gradient > 0 ? '上' : '下'}${Math.abs(s.gradient)}%`, px(s.start) + 2, 81 + trackExtension);
    }

    // 弯道
    for (const [index, c] of course.corners.entries()) {
      drawTrackSegment(ctx, px(c.start), px(c.end), 'corner', c === finalCorner, trackExtension);
      ctx.fillStyle = dark ? '#c6d5e4' : '#8794ab';
      ctx.fillText(`${courseCornerNumber(index, course.corners.length)}`, (px(c.start) + px(c.end)) / 2 - 3, 34);
    }

    // 阶段分界
    ctx.strokeStyle = dark ? '#c6d5e4' : '#2a3448';
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    for (const meter of [midStart, lateStart]) {
      ctx.beginPath();
      ctx.moveTo(px(meter), 19);
      ctx.lineTo(px(meter), 87 + trackExtension);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    if (spurtStartMeter !== null) {
      const x = px(spurtStartMeter);
      ctx.strokeStyle = spurtColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 3]);
      ctx.beginPath();
      ctx.moveTo(x, 24);
      ctx.lineTo(x, 89 + trackExtension);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = spurtColor;
      ctx.beginPath();
      ctx.moveTo(x - 5, 17);
      ctx.lineTo(x + 5, 17);
      ctx.lineTo(x, 24);
      ctx.fill();
    }

    // 虚线锚定实际发动米数，重叠的名称分行摆放。
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    for (const { activation, x, top } of markers) {
      ctx.strokeStyle = activation.precision === 'approx' ? (dark ? '#ffbf74' : '#b45309') : (dark ? '#80b6ff' : '#2563eb');
      ctx.beginPath();
      ctx.moveTo(x, 18);
      ctx.lineTo(x, top);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 两图联动悬停线(来自任一图的悬停位置)
    if (hoverMeter !== null) {
      const x = px(Math.max(0, Math.min(D, hoverMeter)));
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(x, 8);
      ctx.lineTo(x, 89 + trackExtension);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 悬停提示:任意来源的悬停距离(本图鼠标 / 曲线图联动)都在赛道条上显示同一份数据
    const showTip = (m: number): void => {
      const cornerIndex = course.corners.findIndex(c => m >= c.start && m < c.end);
      const corner = cornerIndex < 0 ? undefined : course.corners[cornerIndex];
      const slope = course.slopes.find(s => m >= s.start && m <= s.end);
      const onStraight = !corner && straights.some(s => m >= s[0] && m <= s[1]);
      const phase = m >= lateStart ? '终盘' : m >= midStart ? '中盘' : '序盘';
      const parts = [`${Math.round(m)}m · ${phase}`];
      if (spurtStartMeter !== null) {
        if (Math.abs(m - spurtStartMeter) < D / 200) parts.push(`末脚起点 ${spurtStartMeter.toFixed(1)} m`);
        else if (m >= spurtStartMeter) parts.push('末脚中');
      }
      if (corner !== undefined) {
        const name = `${courseCornerNumber(cornerIndex, course.corners.length)}号弯道`;
        parts.push(corner === finalCorner ? `最终弯道（${name}）` : name);
      }
      else if (finalStraight !== undefined && m >= finalStraight[0] && m <= finalStraight[1]) parts.push('最终直线');
      else if (onStraight) parts.push('直线');
      else parts.push('过渡区(非直线非弯道)');
      if (slope !== undefined) parts.push(`${slope.gradient > 0 ? '上' : '下'}坡 ${slope.gradient}%`);
      const point = pointCb.current?.(m);
      if (point !== undefined) parts.push(point);
      const nearby = activations.filter(a => Math.abs(a.atMeter - m) < D / 200);
      if (nearby.length > 0) parts.push(`技能发动：${nearby.map(a => a.name).join('、')}`);
      const tip = tipRef.current;
      if (tip !== null) {
        tip.style.display = 'block';
        tip.textContent = parts.join(' · ');
        tip.style.left = `${Math.max(0, Math.min(px(m) + padL + 12, width - tip.offsetWidth))}px`;
        tip.style.top = '6px';
      }
    };
    tipFn.current = showTip;
    const onMove = (ev: MouseEvent): void => {
      const rect = canvas.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const m = Math.max(0, Math.min(D, meterAt(mx)));
      hoverCb.current(m);
      showTip(m);
    };
    const onLeave = (): void => {
      hoverCb.current(null);
      if (tipRef.current !== null) tipRef.current.style.display = 'none';
    };
    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('mouseleave', onLeave);
    return () => {
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('mouseleave', onLeave);
    };
  }, [dark, spurtColor, width, trackW, padL, height, trackExtension, markers, course, activations, spurtStartMeter, hoverMeter, midStart, lateStart]);

  // 两图联动:曲线图悬停 → 赛道条同样显示该距离的提示(本图鼠标悬停已在 onMove 内处理)
  useEffect(() => {
    if (hoverMeter === null) {
      if (tipRef.current !== null) tipRef.current.style.display = 'none';
      return;
    }
    tipFn.current?.(hoverMeter);
  }, [hoverMeter]);

  return (
    <div className="track-wrap" ref={wrapRef}>
      <canvas ref={canvasRef} style={{ display: 'block' }} />
      <div className="track-phases" role="list" aria-label="比赛阶段" style={{ left: padL, width: trackW }}>
        {phases.map(({ label, start, end }) => (
          <div key={label} className="track-phase" role="listitem"
            aria-label={`${label} ${DISTANCE_FORMAT.format(start)} 至 ${DISTANCE_FORMAT.format(end)} 米`}
            style={{ width: `${(end - start) / course.distance * 100}%` }}>
            <i aria-hidden="true" /><span>{label}</span><i aria-hidden="true" />
          </div>
        ))}
      </div>
      {staminaLabels.map(({ kind, x, left }, index) => (
        <div key={kind} className="stamina-marker" data-stamina-event={kind} aria-hidden="true"
          style={{ left: padL + x, top: 16, height: 77 + trackExtension + (stacked ? index * LABEL_HEIGHT : 0) }}>
          <span className="stamina-event-label" style={{ left: left - x - 1, width: 72, top: '100%' }}>
            {kind === 'conservation' ? '耐力温存' : '耐力耗尽'}
          </span>
        </div>
      ))}
      {markers.length > 0 && (
        <div className="track-skill-markers" role="list" aria-label="技能发动位置">
          {markers.map(({ activation, label, width, left, top }, i) => (
            <span
              key={`${activation.skillId}-${i}`}
              className={`track-skill-name${activation.precision === 'approx' ? ' track-skill-name--approx' : ''}`}
              role="listitem"
              aria-label={`${label}，${Math.round(activation.atMeter)} 米发动`}
              style={{ width, left: padL + left, top, font: LABEL_FONT }}
            >{label}</span>
          ))}
        </div>
      )}
      <div className="track-tooltip" ref={tipRef} />
      <div className="track-scale" role="list" aria-label="赛道距离刻度" translate="no"
        style={{ marginLeft: padL, width: trackW, height: scale.height }}>
        {scale.ticks.map(({ meter, label, title, distanceText, x, left, width, top }) => (
          <div className="track-scale-point" role="listitem" aria-label={`${distanceText} · ${title}`} key={meter}>
            <i className="track-scale-tick" aria-hidden="true" style={{ left: x }} />
            <span className="track-scale-label" title={`${distanceText} · ${title}`} style={{ left, width, top }}>
              <b>{distanceText}</b>
              <span>{label}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="legend">
        {([
          ['corner', false, '弯道'],
          ['corner', true, '最终弯道'],
          ['straight', false, '直线'],
          ['straight', true, '最终直线'],
        ] as const).map(([kind, final, label]) => (
          <span key={label}>
            <i className={`k track-shape-key track-shape-key--${kind}`}
              style={{ background: TRACK_BACKGROUNDS[kind], color: final ? FINAL_TRACK_LINE_COLOR : TRACK_LINE_COLOR }} />
            {label}
          </span>
        ))}
        <span><i className="k" style={{ background: 'repeating-linear-gradient(45deg, rgba(200,100,30,0.9) 0 2px, rgba(224,134,60,0.45) 2px 6px)' }} />过渡区</span>
        <span><i className="k" style={{ background: '#d6454566' }} />上坡</span>
        <span><i className="k" style={{ background: '#3d8bfd66' }} />下坡</span>
        {spurtStartMeter === null ? <span>本次模拟未进入末脚</span> : (
          <span>
            <i className="k track-skill-key" style={{ borderLeftColor: spurtColor }} />
            末脚起点 {spurtStartMeter.toFixed(1)} m{spurtStartSec !== null ? ` · ${spurtStartSec.toFixed(2)} s` : ''}
          </span>
        )}
        {markers.length > 0 && <span><i className="k track-skill-key" />技能发动</span>}
        {markers.some(marker => marker.activation.precision === 'approx') && (
          <span><i className="k track-skill-key track-skill-key--approx" />近似规则发动</span>
        )}
        <StaminaLegend markers={staminaEvents} />
      </div>
    </div>
  );
}
