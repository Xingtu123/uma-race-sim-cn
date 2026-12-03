import { samplePositions, samplingSpans } from '@uma-race-sim/analysis';
import { BODY_LENGTH_METERS, simulate, skillApplicable } from '@uma-race-sim/engine';
import type { Course, Region, RunnerConfig, SkillEffect } from '@uma-race-sim/engine';
import { SKILLS, type SkillEntry } from './sim';

const cnSkills = new Map<string, SkillEntry[]>();
export const RANKING_POSITION_STEP_M = 5;
const MIN_POSITION_SAMPLES = 31;
for (const skill of SKILLS) {
  const id = skill.id.replace(/-b\d+$/, '');
  const group = cnSkills.get(id) ?? [];
  group.push(skill);
  cnSkills.set(id, group);
}

export interface RankedSkill {
  id: string;
  name: string;
  variants: readonly SkillEntry[];
  effectTypes: ReadonlySet<SkillEffect['type']>;
  ruleBodies: number;
  meanBodies: number;
  medianBodies: number;
  minBodies: number;
  maxBodies: number;
  meanSeconds: number;
  sampleCount: number;
  boundaryCount: number;
  conditional: boolean;
  approximate: boolean;
}

interface PositionRange {
  id: string;
  spans: readonly Region[];
  length: number;
}

interface RankingSample {
  positions: ReadonlyMap<string, number>;
  weight: number;
}

function* rankingSamples(ranges: readonly PositionRange[]): Generator<RankingSample> {
  if (ranges.length === 1) {
    const { id, spans, length } = ranges[0]!;
    const step = Math.min(RANKING_POSITION_STEP_M, length / MIN_POSITION_SAMPLES);
    for (const [start, end] of spans) {
      const count = Math.ceil((end - start) / step);
      const width = (end - start) / count;
      for (let i = 0; i < count; i++) {
        yield { positions: new Map([[id, start + (i + 0.5) * width]]), weight: width };
      }
    }
    return;
  }

  // 等概率分层。样本数取 2 的幂，奇数步长可完整遍历每个分支的分位。
  const longest = Math.max(...ranges.map(range => range.length));
  const count = 2 ** Math.ceil(Math.log2(Math.max(MIN_POSITION_SAMPLES, longest / RANKING_POSITION_STEP_M)));
  const positions = ranges.map(({ id, spans }) => ({ id, meters: samplePositions(spans, count) }));
  for (let i = 0; i < count; i++) {
    const sample = new Map(positions.map(({ id, meters }, branch) => [
      id, meters[(i * (1 + branch * 10) + branch * 3) % count]!,
    ]));
    yield { positions: sample, weight: 1 };
  }
}

function weightedMedian(samples: readonly { seconds: number; weight: number }[], totalWeight: number): number {
  const half = totalWeight / 2;
  let weight = 0;
  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i]!;
    weight += sample.weight;
    if (Math.abs(weight - half) <= totalWeight * 1e-12 && i + 1 < samples.length) {
      return (sample.seconds + samples[i + 1]!.seconds) / 2;
    }
    if (weight >= half) return sample.seconds;
  }
  return samples[samples.length - 1]!.seconds;
}

export function* rankSkills(course: Course, runner: RunnerConfig): Generator<RankedSkill | null, void> {
  const baseline = { ...runner, skills: runner.skills.filter(skill => skill.id.startsWith('plan-')) };
  const baselineTime = simulate(course, baseline, { recordTrajectory: false }).finishTimeSec;
  for (const [id, group] of cnSkills) {
    if (!group.some(skill => skill.cnReleased === true)) continue;
    const skills = group.filter(skill => skill.precision !== 'unsupported' && skillApplicable(skill, course, baseline));
    if (skills.length === 0) continue;

    const withSkill = { ...baseline, skills: [...baseline.skills, ...skills] };
    const nominal = simulate(course, withSkill);
    const skillIds = new Set(skills.map(skill => skill.id));
    const passive = skills.some(skill => skill.condition.kind === 'raceStart' && skill.prereq === undefined &&
      skill.effects.length > 0 && skill.effects.every(effect => effect.type === 'passive'));
    const randomPositions = skills.flatMap(skill => {
      const spans = samplingSpans(skill, course, nominal);
      return spans.length === 0 ? [] : [{
        id: skill.id,
        spans,
        length: spans.reduce((total, [start, end]) => total + end - start, 0),
      }];
    });
    let activated = passive || nominal.activations.some(activation => skillIds.has(activation.skillId));
    const samples: { seconds: number; weight: number }[] = [];
    if (randomPositions.length === 0) samples.push({ seconds: baselineTime - nominal.finishTimeSec, weight: 1 });
    else {
      for (const { positions, weight } of rankingSamples(randomPositions)) {
        const sample = simulate(course, withSkill, { sampledPositions: positions, recordTrajectory: false });
        samples.push({ seconds: baselineTime - sample.finishTimeSec, weight });
        activated ||= sample.activations.some(activation => skillIds.has(activation.skillId));
        yield null;
      }
    }
    if (!activated) {
      yield null;
      continue;
    }
    samples.sort((a, b) => a.seconds - b.seconds);
    const totalWeight = samples.reduce((sum, sample) => sum + sample.weight, 0);
    const medianSeconds = weightedMedian(samples, totalWeight);
    const meanSeconds = samples.reduce((sum, sample) => sum + sample.seconds * sample.weight, 0) / totalWeight;
    let minSeconds = samples[0]!.seconds;
    let maxSeconds = samples[samples.length - 1]!.seconds;
    let boundaryCount = 0;
    // 单个端点的长度权重为零，只用来检查最小值和最大值。
    const midpoints = new Map(randomPositions.map(({ id, spans }) => [id, samplePositions(spans, 1)[0]!]));
    const sampledPositions = new Map(midpoints);
    for (const { id, spans } of randomPositions) {
      const boundaries = new Set(spans.flat().filter(meter => meter < course.distance));
      for (const meter of boundaries) {
        sampledPositions.set(id, meter);
        const sample = simulate(course, withSkill, { sampledPositions, recordTrajectory: false });
        const delta = baselineTime - sample.finishTimeSec;
        minSeconds = Math.min(minSeconds, delta);
        maxSeconds = Math.max(maxSeconds, delta);
        boundaryCount++;
        yield null;
      }
      sampledPositions.set(id, midpoints.get(id)!);
    }
    const bodiesPerSecond = nominal.spurtTargetSpeed / BODY_LENGTH_METERS;
    yield {
      id,
      name: group[0]!.name.replace(/\([12]\)$/, ''),
      variants: group,
      effectTypes: new Set(skills.flatMap(skill => skill.effects.map(effect => effect.type))),
      ruleBodies: (baselineTime - nominal.finishTimeSec) * bodiesPerSecond,
      meanBodies: meanSeconds * bodiesPerSecond,
      medianBodies: medianSeconds * bodiesPerSecond,
      minBodies: minSeconds * bodiesPerSecond,
      maxBodies: maxSeconds * bodiesPerSecond,
      meanSeconds,
      sampleCount: samples.length,
      boundaryCount,
      conditional: skills.some(skill => skill.conditionalPosition),
      approximate: skills.some(skill => skill.precision === 'approx'),
    };
  }
}
