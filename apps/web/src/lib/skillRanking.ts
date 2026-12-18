import {
  conditionalActivationDraws, MIN_POSITION_SAMPLES, POSITION_STEP_M,
  samplePositions, samplesActivationPosition, samplingSpans, weightedPositionSamples, type ConditionalRates,
} from '@uma-race-sim/analysis';
import { selectAlternative, BODY_LENGTH_METERS, isFieldOnly, isPositiveRecovery, simulate, skillApplicable } from '@uma-race-sim/engine';
import type { Course, Region, RunnerConfig, SimOptions, SkillEffect } from '@uma-race-sim/engine';
import { SKILLS, type SkillEntry } from './sim';

const cnSkills = new Map<string, SkillEntry[]>();
export const RANKING_POSITION_STEP_M = POSITION_STEP_M;
export const ENDGAME_DELAYS = [0, 1, 3] as const;
export const EFFECTIVE_BODY_THRESHOLD = 1;
export type RankingView = 'all' | 'endgame';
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
  fastestReference?: boolean;
  endgame?: { bodies: readonly (number | null)[]; effective: readonly Region[] };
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
    const { id, spans } = ranges[0]!;
    for (const { meter, weight } of weightedPositionSamples(spans)) {
      yield { positions: new Map([[id, meter]]), weight };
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

export function* rankSkills(
  course: Course, runner: RunnerConfig, rates?: ConditionalRates, view: RankingView = 'all',
): Generator<RankedSkill | null, void> {
  const baseline = { ...runner, skills: runner.skills.filter(skill => skill.id.startsWith('plan-')) };
  const baselineResult = simulate(course, baseline);
  const baselineTime = baselineResult.finishTimeSec;
  const lateFrame = baselineResult.x.findIndex(meter => meter >= course.phaseBounds.lateStart);
  const checkpoints = ENDGAME_DELAYS.map(delay => {
    const time = (baselineResult.t[lateFrame] ?? Infinity) + delay;
    const frame = baselineResult.t.findIndex(value => value + 1e-9 >= time);
    return frame < 0 ? null : { meter: baselineResult.x[frame]!, time: baselineResult.t[frame]! };
  });
  for (const [id, group] of cnSkills) {
    if (!group.some(skill => skill.cnReleased === true)) continue;
    const skills = group.map(s => selectAlternative(s, course, baseline)).filter(skill => skill.precision !== 'unsupported' && !isFieldOnly(skill) && skillApplicable(skill, course, baseline));
    if (skills.length === 0) continue;
    const accelerators = skills.filter(skill => skill.effects.some(effect => effect.type === 'acceleration' && effect.value > 0));
    if (view === 'endgame' && accelerators.length === 0) continue;

    const withSkill = { ...baseline, skills: [...baseline.skills, ...skills] };
    const nominal = simulate(course, withSkill);
    const skillIds = new Set(skills.map(skill => skill.id));
    const effects = skills.flatMap(skill => skill.effects);
    const onlyRecovery = effects.length > 0 && effects.every(isPositiveRecovery);
    const recoveryComparison = effects.some(isPositiveRecovery)
      ? { inertSkills: skillIds, retainRecovery: true, recordTrajectory: false } : undefined;
    const comparisonTime = (finishTime: number, options?: SimOptions): number => {
      if (onlyRecovery) return finishTime;
      if (recoveryComparison === undefined) return baselineTime;
      return simulate(course, withSkill, { ...options, ...recoveryComparison }).finishTimeSec;
    };
    const ruleBaselineTime = comparisonTime(nominal.finishTimeSec);
    const bodiesPerSecond = nominal.spurtTargetSpeed / BODY_LENGTH_METERS;
    const ruleBodies = (ruleBaselineTime - nominal.finishTimeSec) * bodiesPerSecond;
    const summary = {
      id, name: group[0]!.name.replace(/\([12]\)$/, ''), variants: group,
      effectTypes: new Set(effects.map(effect => effect.type)),
      ruleBodies, conditional: skills.some(skill => skill.conditionalPosition),
      approximate: skills.some(skill => skill.precision === 'approx'),
    };
    const fastestReference = skills.some(skill => skill.conditionalPosition && !skill.randomPosition && samplesActivationPosition(skill));
    if (view === 'endgame') {
      // 每个分支在同一无该技能的轨迹取点，避免提前发动的分支改变比较时刻。
      const bodies: (number | null)[] = checkpoints.map(() => null);
      const effective: Region[] = [];
      let eligible = false;
      for (const skill of accelerators) {
        const single = { ...baseline, skills: [...baseline.skills, skill] };
        const reference = simulate(course, single);
        const activation = reference.activations.find(entry => entry.skillId === skill.id);
        const measure = (meter: number, time?: number): number | null => {
          const options = { sampledPositions: new Map([[skill.id, meter]]), recordTrajectory: false };
          const result = simulate(course, single, options);
          const fired = result.activations.find(entry => entry.skillId === skill.id);
          if (fired === undefined || (time !== undefined && Math.abs(fired.atSec - time) > 1e-6)) return null;
          const comparison = skill.effects.some(isPositiveRecovery)
            ? simulate(course, single, { ...options, inertSkills: new Set([skill.id]), retainRecovery: true }).finishTimeSec : baselineTime;
          return (comparison - result.finishTimeSec) * result.spurtTargetSpeed / BODY_LENGTH_METERS;
        };
        const spans = samplingSpans(skill, course, reference).flatMap(([start, end]): Region[] =>
          end > course.phaseBounds.lateStart ? [[Math.max(start, course.phaseBounds.lateStart), end]] : []);
        if (spans.length === 0) {
          if (activation === undefined || activation.atMeter < course.phaseBounds.lateStart) continue;
          eligible = true;
          const comparison = skill.effects.some(isPositiveRecovery)
            ? simulate(course, single, { recordTrajectory: false, inertSkills: new Set([skill.id]), retainRecovery: true }).finishTimeSec
            : baselineTime;
          const value = (comparison - reference.finishTimeSec) * reference.spurtTargetSpeed / BODY_LENGTH_METERS;
          if (value >= EFFECTIVE_BODY_THRESHOLD) effective.push([activation.atMeter, activation.atMeter]);
          checkpoints.forEach((point, index) => {
            if (point !== null && Math.abs(point.time - activation.atSec) < 1e-6) {
              bodies[index] = Math.max(value, bodies[index] ?? -Infinity);
            }
          });
          continue;
        }
        eligible = true;
        checkpoints.forEach((point, index) => {
          if (point === null || point.meter >= course.distance || !spans.some(([start, end]) => point.meter >= start && point.meter <= end)) return;
          const value = measure(point.meter, point.time);
          if (value !== null) bodies[index] = Math.max(value, bodies[index] ?? -Infinity);
        });
        for (const [start, end] of spans) {
          for (let left = start; left < end; left += POSITION_STEP_M) {
            const right = Math.min(left + POSITION_STEP_M, end);
            const middle = (left + right) / 2;
            const frame = baselineResult.x.findIndex(meter => meter >= middle);
            const value = frame < 0 ? null : measure(middle, baselineResult.t[frame]);
            if (value !== null && value >= EFFECTIVE_BODY_THRESHOLD) effective.push([left, right]);
            yield null;
          }
        }
      }
      if (!eligible) continue;
      const windows: [number, number][] = [];
      for (const [start, end] of effective.sort((a, b) => a[0] - b[0])) {
        const last = windows.at(-1);
        if (last !== undefined && start <= last[1] + 1e-7) last[1] = Math.max(last[1], end);
        else windows.push([start, end]);
      }
      yield { ...summary, fastestReference, endgame: { bodies, effective: windows },
        meanBodies: ruleBodies, medianBodies: ruleBodies, minBodies: ruleBodies, maxBodies: ruleBodies,
        meanSeconds: ruleBaselineTime - nominal.finishTimeSec, sampleCount: 1, boundaryCount: 0 };
      continue;
    }
    const conditionalIds = skills.filter(skill => skill.conditionalPosition).map(skill => skill.id);
    const passive = skills.some(skill => skill.condition.kind === 'raceStart' && skill.prereq === undefined &&
      skill.effects.length > 0 && skill.effects.every(effect => effect.type === 'passive'));
    if (fastestReference && !onlyRecovery) {
      if (nominal.activations.some(activation => skillIds.has(activation.skillId)) ||
          skills.some(skill => samplingSpans(skill, course, nominal).length > 0)) {
        yield { ...summary, fastestReference, meanBodies: ruleBodies, medianBodies: ruleBodies,
          minBodies: ruleBodies, maxBodies: ruleBodies, meanSeconds: ruleBaselineTime - nominal.finishTimeSec,
          sampleCount: 1, boundaryCount: 0 };
      }
      continue;
    }
    const randomPositions = skills.flatMap(skill => {
      const spans = samplingSpans(skill, course, nominal);
      return spans.length === 0 ? [] : [{
        id: skill.id,
        spans,
        length: spans.reduce((total, [start, end]) => total + end - start, 0),
      }];
    });
    let activated = passive || nominal.activations.some(activation => skillIds.has(activation.skillId));
    const locations: RankingSample[] = randomPositions.length > 0 ? [...rankingSamples(randomPositions)]
      : [{ positions: new Map(), weight: 1 }];
    const scope = rates !== undefined && conditionalIds.length > 0 ? rates : undefined;
    const jointCount = locations.length === 1 ? 48 : locations.length;
    const joint = scope !== undefined && conditionalIds.length > 1
      ? conditionalActivationDraws(skills, jointCount, scope) : undefined;
    const jointCases = new Map<string, { index: number; count: number }>();
    joint?.forEach((limits, index) => {
      const key = [...limits.values()].join(',');
      const entry = jointCases.get(key);
      if (entry === undefined) jointCases.set(key, { index, count: 1 });
      else entry.count++;
    });

    const outcomes = function* (positions: ReadonlyMap<string, number>, weight: number, index: number) {
      const measure = (conditionalActivationLimits?: ReadonlyMap<string, number>) => {
        const options = { sampledPositions: positions, conditionalActivationLimits, recordTrajectory: false };
        const isNominal = scope === undefined && positions.size === 0;
        const result = isNominal ? nominal : simulate(course, withSkill, options);
        activated ||= result.activations.some(activation => skillIds.has(activation.skillId));
        const referenceTime = isNominal ? ruleBaselineTime : comparisonTime(result.finishTimeSec, options);
        return { result, seconds: referenceTime - result.finishTimeSec };
      };
      if (scope === undefined || joint !== undefined) {
        yield { seconds: measure(joint?.[index]).seconds, weight };
        return;
      }

      // 单个临场分支直接枚举，不让罕见的二次发动被取样间隔舍入为零。
      const conditionalId = conditionalIds[0]!;
      const first = scope.first / 100;
      const repeat = scope.repeat / 100;
      if (first < 1) {
        const seconds = skills.length === 1 ? 0 : measure(new Map([[conditionalId, 0]])).seconds;
        yield { seconds, weight: weight * (1 - first) };
      }
      if (first === 0) return;
      const all = measure(new Map([[conditionalId, repeat === 0 ? 1 : Infinity]]));
      const count = all.result.activations.filter(activation => activation.skillId === conditionalId).length;
      let remaining = first;
      for (let limit = 1; limit < count && repeat < 1 && remaining > 0; limit++) {
        const capped = measure(new Map([[conditionalId, limit]]));
        yield { seconds: capped.seconds, weight: weight * remaining * (1 - repeat) };
        remaining *= repeat;
      }
      if (remaining > 0) yield { seconds: all.seconds, weight: weight * remaining };
    };
    const samples: { seconds: number; weight: number }[] = [];
    const draws = joint !== undefined && locations.length === 1
      ? [...jointCases.values()] : locations.map((_, index) => ({ index, count: 1 }));
    for (const { index, count } of draws) {
      const { positions, weight } = locations[index % locations.length]!;
      for (const outcome of outcomes(positions, weight * count, index)) {
        samples.push(outcome);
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
        const indices = joint === undefined ? [0] : [...jointCases.values()].map(entry => entry.index);
        for (const index of indices) {
          for (const { seconds } of outcomes(sampledPositions, 1, index)) {
            minSeconds = Math.min(minSeconds, seconds);
            maxSeconds = Math.max(maxSeconds, seconds);
            boundaryCount++;
            yield null;
          }
        }
      }
      sampledPositions.set(id, midpoints.get(id)!);
    }
    yield {
      ...summary,
      meanBodies: meanSeconds * bodiesPerSecond,
      medianBodies: medianSeconds * bodiesPerSecond,
      minBodies: minSeconds * bodiesPerSecond,
      maxBodies: maxSeconds * bodiesPerSecond,
      meanSeconds,
      sampleCount: samples.length,
      boundaryCount,
    };
  }
}
