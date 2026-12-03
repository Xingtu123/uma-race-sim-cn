import { useEffect, useMemo, useRef, useState } from 'react';
import type { Activation, Course } from '@uma-race-sim/engine';
import { realStraights } from '@uma-race-sim/engine';

interface Props {
  course: Course;
  activations: readonly Activation[];
  exhaustedAtMeter: number | null;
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

const H = 96;
const LABEL_HEIGHT = 22;
const LABEL_FONT = '600 11px system-ui';

function layoutSkillMarkers(activations: readonly Activation[], skillOrder: readonly string[], distance: number, width: number) {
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
    return { activation, label, x, left, width: labelWidth, top: H + row * LABEL_HEIGHT };
  });
  return { markers, height: H + rows.length * LABEL_HEIGHT };
}

/** 赛道条:弯道/坡度/阶段分界/技能发动点/体力归零点。
 *  画布用 margin/width 精确锚定到曲线图绘图区(.u-under)的实时 DOM 几何——
 *  浏览器缩放/窗口变化下两图逐像素对齐;悬停经 App 中转实现两图联动。 */
export function TrackBar({ course, activations, exhaustedAtMeter, skillOrder, hoverMeter, onHover, align, describePoint }: Props): JSX.Element {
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
  const { markers, height } = useMemo(
    () => layoutSkillMarkers(activations, skillOrder, course.distance, trackW),
    [activations, skillOrder, course.distance, trackW],
  );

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
    const plotEl = wrap.parentElement?.parentElement?.querySelector<HTMLDivElement>('.chart-wrap .u-under') ?? null;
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
  }, [width, activations, course, exhaustedAtMeter, align]);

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
    ctx.strokeStyle = '#3a465e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px(0), 44);
    ctx.lineTo(px(D), 44);
    ctx.stroke();

    // 真实直线段(解包 straights;既非直线也非弯道的过渡区保持裸轨道)
    for (const s of realStraights(course)) {
      ctx.fillStyle = 'rgba(127, 179, 227, 0.55)';
      ctx.fillRect(px(s[0]), 37, Math.max(px(s[1]) - px(s[0]), 2), 14);
    }

    // 过渡区(既非直线也非弯道,如 有馬記念 起跑后 100m):琥珀色斜纹,与直线明显区分
    const covered = [
      ...course.corners.map(c => [c.start, c.end] as [number, number]),
      ...realStraights(course).map(r => [r[0], r[1]] as [number, number]),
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
          for (const [s, e] of orphans) ctx.fillRect(px(s), 37, Math.max(px(e) - px(s), 2), 14);
        }
      }
    }

    // 坡道带(上坡红/下坡蓝)
    for (const s of course.slopes) {
      ctx.fillStyle = s.gradient > 0 ? '#d6454522' : '#3d8bfd22';
      ctx.fillRect(px(s.start), 54, px(s.end) - px(s.start), 10);
      ctx.fillStyle = s.gradient > 0 ? '#d6454599' : '#3d8bfd99';
      ctx.fillText(`${s.gradient > 0 ? '上' : '下'}${Math.abs(s.gradient)}%`, px(s.start) + 2, 72);
    }

    // 弯道
    ctx.fillStyle = '#52607d';
    for (const c of course.corners) {
      ctx.fillRect(px(c.start), 37, Math.max(px(c.end) - px(c.start), 2), 14);
      ctx.fillStyle = '#8794ab';
      ctx.fillText(`${c.n}`, (px(c.start) + px(c.end)) / 2 - 3, 34);
      ctx.fillStyle = '#52607d';
    }

    // 阶段分界
    const b = course.phaseBounds;
    const phases: Array<[number, number, string]> = [
      [0, b.midStart, '序盘'],
      [b.midStart, b.lateStart, '中盘'],
      [b.lateStart, b.finalStart, '终盘'],
      [b.finalStart, D, '末脚'],
    ];
    ctx.strokeStyle = '#2a3448';
    ctx.setLineDash([3, 3]);
    for (const [s, e] of phases) {
      if (s > 0) {
        ctx.beginPath();
        ctx.moveTo(px(s), 8);
        ctx.lineTo(px(s), 78);
        ctx.stroke();
      }
      ctx.fillStyle = '#8794ab';
      const label = phases.find(p => p[0] === s)?.[2];
      if (label !== undefined) ctx.fillText(label, (px(s) + px(e)) / 2 - 8, 12);
    }
    ctx.setLineDash([]);

    // 体力归零点
    if (exhaustedAtMeter !== null) {
      ctx.strokeStyle = '#dc2626';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(px(exhaustedAtMeter), 16);
      ctx.lineTo(px(exhaustedAtMeter), 80);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#dc2626';
      ctx.fillText('体力归零', px(exhaustedAtMeter) - 18, 88);
    }

    // 虚线锚定实际发动米数，重叠的名称分行摆放。
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    for (const { activation, x, top } of markers) {
      ctx.strokeStyle = activation.precision === 'approx' ? '#b45309' : '#2563eb';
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
      ctx.lineTo(x, 80);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 悬停提示:任意来源的悬停距离(本图鼠标 / 曲线图联动)都在赛道条上显示同一份数据
    const straights = realStraights(course);
    const showTip = (m: number): void => {
      const corner = course.corners.find(c => m >= c.start && m <= c.end);
      const slope = course.slopes.find(s => m >= s.start && m <= s.end);
      const onStraight = !corner && straights.some(s => m >= s[0] && m <= s[1]);
      const phase = m >= b.finalStart ? '末脚' : m >= b.lateStart ? '终盘' : m >= b.midStart ? '中盘' : '序盘';
      const parts = [`${Math.round(m)}m · ${phase}`];
      if (corner !== undefined) parts.push(`弯道${corner.n}`);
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
  }, [width, trackW, padL, height, markers, course, activations, exhaustedAtMeter, hoverMeter]);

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
      <div className="legend">
        <span><i className="k" style={{ background: '#52607d' }} />弯道</span>
        <span><i className="k" style={{ background: 'rgba(127,179,227,0.8)' }} />直线</span>
        <span><i className="k" style={{ background: 'repeating-linear-gradient(45deg, rgba(200,100,30,0.9) 0 2px, rgba(224,134,60,0.45) 2px 6px)' }} />过渡区</span>
        <span><i className="k" style={{ background: '#d6454566' }} />上坡</span>
        <span><i className="k" style={{ background: '#3d8bfd66' }} />下坡</span>
        {markers.length > 0 && <span><i className="k track-skill-key" />技能发动</span>}
        {markers.some(marker => marker.activation.precision === 'approx') && (
          <span><i className="k track-skill-key track-skill-key--approx" />近似规则发动</span>
        )}
        <span><i className="k" style={{ background: '#dc2626' }} />体力归零</span>
      </div>
    </div>
  );
}
