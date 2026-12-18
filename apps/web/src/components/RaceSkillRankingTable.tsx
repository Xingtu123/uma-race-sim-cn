import { useState } from 'react';
import type { RaceSkillGain } from '@uma-race-sim/engine';
import { skillsForIds, type SkillEntry } from '../lib/sim';
import { SkillBadge } from './SkillBadge';

const SORT_LABELS = { mean: '平均马身', median: '中位数', max: '最大马身' } as const;
type Sort = keyof typeof SORT_LABELS;

function formatBodies(value: number | null): string {
  if (value === null) return '—';
  return (Math.abs(value) < 0.005 ? 0 : value).toFixed(2);
}

function ActivationProbability({ counts, trials, repeatable }: {
  counts: RaceSkillGain['activationCounts'];
  trials: number;
  repeatable: boolean;
}): JSX.Element {
  if (counts === null) return <span title="未建模">—</span>;
  const percent = (count: number): string => `${(count / trials * 100).toFixed(1)}%`;
  const hasBreakdown = repeatable || counts.length > 2;
  const breakdownSize = Math.max(counts.length, 3);
  return <>
    <strong>{percent(trials - (counts[0] ?? 0))}</strong>
    {hasBreakdown && <span className="batch-race-trigger-breakdown">
      {Array.from({ length: breakdownSize }, (_, count) => (
        <span key={count}>{count} 次 {percent(counts[count] ?? 0)}</span>
      ))}
    </span>}
  </>;
}

export function RaceSkillRankingTable({ gains, skillIds, trials }: {
  gains: readonly RaceSkillGain[];
  skillIds: readonly string[];
  trials: number;
}): JSX.Element {
  const [sort, setSort] = useState<Sort>('mean');
  const variants = new Map<string, SkillEntry[]>();
  for (const skill of skillsForIds(skillIds)) {
    const base = skill.id;
    const group = variants.get(base) ?? [];
    group.push(skill);
    variants.set(base, group);
  }
  const sorted = [...gains].sort((a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity));
  return <>
    <label className="batch-race-rank-sort">按 <select value={sort} onChange={event => setSort(event.target.value as Sort)}>
      {Object.entries(SORT_LABELS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select> 排序</label>
    <div className="table-scroll"><table className="ablation batch-race-rank-table" aria-label="技能马身排行">
      <thead><tr><th>排名</th><th className="left">技能</th>
        <th>触发概率</th><th>最大马身</th><th>平均马身</th><th>中位数</th><th>有效样本</th></tr></thead>
      <tbody>{sorted.map((row, index) => {
        const group = variants.get(row.skillId);
        const skill = group?.[0];
        return <tr key={row.skillId}>
          <td>{row.samples > 0 ? index + 1 : '—'}</td>
          <td className="left">{skill === undefined ? row.skillId : (
            <SkillBadge skill={skill} variants={group} name={skill.name} />
          )}</td>
          <td className="batch-race-trigger-probability">
            <ActivationProbability counts={row.activationCounts} trials={trials}
              repeatable={group?.some(variant => variant.cooldownSec != null && variant.condition.kind !== 'raceStart') ?? false} />
          </td>
          <td>{formatBodies(row.max)}</td><td>{formatBodies(row.mean)}</td>
          <td>{formatBodies(row.median)}</td><td>{row.samples}</td>
        </tr>;
      })}</tbody>
    </table></div>
  </>;
}
