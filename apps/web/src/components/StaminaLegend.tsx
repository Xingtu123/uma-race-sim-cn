import type { SimResult } from '@uma-race-sim/engine';

export type StaminaEvents = Pick<SimResult, 'staminaConservationAtMeter' | 'exhaustedAtMeter'>;

export function staminaMarkers({ staminaConservationAtMeter, exhaustedAtMeter }: StaminaEvents) {
  const markers: { kind: 'conservation' | 'exhaustion'; meter: number; label: string; detail?: string }[] = [];
  if (staminaConservationAtMeter !== null) {
    markers.push({ kind: 'conservation', meter: staminaConservationAtMeter, label: '预计耐力温存',
      detail: '按中盘剩余体力估算首次满足温存条件的位置，实际触发受智力随机判定影响。' });
  }
  if (exhaustedAtMeter !== null) {
    markers.push({ kind: 'exhaustion', meter: exhaustedAtMeter, label: '体力耗尽' });
  }
  return markers;
}

export function StaminaLegend({ markers }: { markers: ReturnType<typeof staminaMarkers> }): JSX.Element {
  return <>{markers.map(({ kind, meter, label, detail }) => (
    <span key={kind} title={detail}>
      <i className="k stamina-marker-key" data-stamina-event={kind} aria-hidden="true" />
      {label} {meter.toFixed(1)} 米
    </span>
  ))}</>;
}
