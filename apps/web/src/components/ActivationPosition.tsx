import { useState } from 'react';
import { minimumStartSeconds, activationRegions, inRegion, manualActivationRegions } from '@uma-race-sim/engine';
import type { Course, Region, SimResult, SkillConfig } from '@uma-race-sim/engine';

interface Props {
  course: Course;
  skill: SkillConfig;
  trajectory: Pick<SimResult, 'x' | 't'>;
  meter: number | undefined;
  onChange: (meter: number | undefined) => void;
}

const meters = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3, useGrouping: false });

export function ActivationPosition({ course, skill, trajectory, meter, onChange }: Props): JSX.Element {
  const [invalidDraft, setInvalidDraft] = useState<string>();
  const { condition } = skill;
  const geometry = manualActivationRegions(skill, course);
  if (condition.kind === 'elapsedSec' && geometry.length === 0) return <div className="meta">按比赛时间发动</div>;
  const seconds = minimumStartSeconds(condition);
  let spans = geometry;
  if (seconds > 0) {
    const first = trajectory.t.findIndex(time => time >= seconds);
    const earliest = trajectory.x[first] ?? course.distance;
    spans = geometry.flatMap(([start, end]): Region[] => {
      const past = trajectory.x.findIndex(position => position >= end);
      const last = trajectory.x[(past < 0 ? trajectory.x.length : past) - 1] ?? end;
      const low = Math.max(start, earliest);
      return low < last ? [[low, last]] : [];
    });
  }
  const regions = spans.length > 0 ? spans : activationRegions(condition, course)
    .filter(([start, end]) => start === end && start >= 0 && start < course.distance);
  if (regions.length === 0) return (
    <div className="meta">
      当前参考轨迹无可选区间
      {meter !== undefined && <button type="button" className="skill-action" onClick={() => onChange(undefined)}>恢复自动</button>}
    </div>
  );
  const dynamic = condition.kind === 'lastSpurt' || ('spurt' in condition && condition.spurt === true);
  const choices = new Set(spans.flatMap(([start, end]) => [start, (start + end) / 2, end])
    .filter(value => value < course.distance));
  const label = regions.map(([start, end]) =>
    start === end ? `${meters.format(start)}` : `${meters.format(start)}～${meters.format(end)}`).join(' / ');

  function change(raw: string): void {
    const value = raw === '' ? undefined : Number(raw);
    if (value !== undefined && (value >= course.distance || !spans.some(span => inRegion(span, value)))) {
      setInvalidDraft(raw);
      return;
    }
    setInvalidDraft(undefined);
    onChange(value);
  }

  return (
    <div className="activation-position">
      <div className="meta">{spans.length > 0 ? '可选区间' : '固定位置'} {label} m</div>
      {seconds > 0 && <div className="meta">至少开赛 {seconds} 秒，按当前参考轨迹换算</div>}
      {dynamic && <div className="meta">须已进入末脚</div>}
      {spans.length > 0 && (
        <div className="activation-position-controls">
          <input
            type="number"
            step="any"
            placeholder="自动"
            aria-label={`${skill.name} 手动发动米数`}
            aria-invalid={invalidDraft !== undefined}
            value={invalidDraft ?? meter ?? ''}
            onChange={event => change(event.currentTarget.value)}
          />
          <select
            aria-label={`${skill.name} 选择发动位置`}
            value={meter === undefined ? '' : choices.has(meter) ? String(meter) : 'custom'}
            onChange={event => change(event.currentTarget.value)}
          >
            <option value="">自动</option>
            {meter !== undefined && !choices.has(meter) && <option value="custom" disabled>自定义</option>}
            {[...choices].map(value => <option key={value} value={value}>{meters.format(value)} m</option>)}
          </select>
          {invalidDraft !== undefined && <div className="neg activation-position-error" role="status">请输入区间内的米数，当前沿用上次设置。</div>}
        </div>
      )}
    </div>
  );
}
