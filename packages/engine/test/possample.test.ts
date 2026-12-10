import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { ablate, samplePositions, samplingSpans } from '@uma-race-sim/analysis';
import { activationRegions, sampleableSpans, simulate } from '../src';
import type { Course, SkillConfig } from '../src/types';
import { makeRunner, speedSkill } from './fixtures';

const coursesUrl = new URL('../../../data/courses.json', import.meta.url);
const courses = JSON.parse(readFileSync(fileURLToPath(coursesUrl), 'utf8')) as Course[];
const nak = courses.find(c => c.id === 'c10506')!;
const skillsUrl = new URL('../../../data/skills.json', import.meta.url);
const skills = JSON.parse(readFileSync(fileURLToPath(skillsUrl), 'utf8')) as SkillConfig[];

describe('positionOverrides(消融位置采样地基)', () => {
  test('强制发动位置:技能在指定米数处发动,而非条件区段入口', () => {
    const arc = skills.find(s => s.name === '弧线大师')!;
    const runner = makeRunner({ stats: { speed: 2200, stamina: 1600, power: 1700, guts: 1200, wisdom: 1800 }, skills: [arc] });
    const forced = simulate(nak, runner, { positionOverrides: new Map([[arc.id, 1800]]) });
    const act = forced.activations.filter(a => a.skillId === arc.id);
    expect(act.length).toBeGreaterThanOrEqual(1);
    expect(act[0]!.atMeter).toBeGreaterThanOrEqual(1800);
    expect(act[0]!.atMeter).toBeLessThan(1810);
  });

  test('无 override 时技能在条件区段入口发动(回归)', () => {
    const arc = skills.find(s => s.name === '弧线大师')!;
    const runner = makeRunner({ stats: { speed: 2200, stamina: 1600, power: 1700, guts: 1200, wisdom: 1800 }, skills: [arc] });
    const res = simulate(nak, runner);
    const act = res.activations.filter(a => a.skillId === arc.id);
    const entry = res.x.findIndex(meter => meter >= 100); // 弯道1入口后的首个模拟帧
    expect(act[0]!.atMeter).toBe(res.x[entry]);
  });

  test('一次性技能同样可强制', () => {
    const s = speedSkill('once-skill', 0.3, 3);
    const runner = makeRunner({ stats: { speed: 2200, stamina: 5000, power: 1700, guts: 1200, wisdom: 1800 }, skills: [s] });
    const forced = simulate(nak, runner, { positionOverrides: new Map([['once-skill', 2000]]) });
    const act = forced.activations.filter(a => a.skillId === 'once-skill');
    expect(act.length).toBe(1);
    expect(act[0]!.atMeter).toBeGreaterThanOrEqual(2000);
  });
});

describe('sampleableSpans', () => {
  test('cornerFastest → 全部弯道段;lastSpurt → null(动态不可枚举)', () => {
    const spans = sampleableSpans({ kind: 'cornerFastest' }, nak)!;
    expect(spans.length).toBe(6);
    expect(spans[0]![0]).toBe(100);
    expect(sampleableSpans({ kind: 'lastSpurt' }, nak)).toBeNull();
    expect(sampleableSpans({ kind: 'raceStart' }, nak)).toBeNull();
  });
});

describe('ablate 位置采样', () => {
  test('领跑者可在开赛 5 秒后指定位置，纯计时技能仍按时间发动', () => {
    const skill = skills.find(s => s.id === '201271')!;
    const runner = makeRunner({ tactic: 'nige', skills: [skill] });
    const manual = (meter: number) => simulate(nak, runner, { manualPositions: new Map([[skill.id, meter]]) });
    const atSixHundred = manual(600).activations[0]!;
    expect(atSixHundred.atMeter).toBeGreaterThanOrEqual(600);
    expect(atSixHundred.atMeter).toBeLessThan(602);
    expect(atSixHundred.atSec).toBeGreaterThan(5);
    expect(manual(50).activations).toHaveLength(0);
    const fixed = { ...skill, conditionalPosition: false };
    const fixedRunner = { ...runner, skills: [fixed] };
    expect(simulate(nak, fixedRunner, { manualPositions: new Map([[fixed.id, 600]]) }).activations)
      .toEqual(simulate(nak, fixedRunner).activations);
  });

  test('永不言弃在阪神草1400的933米边界与手动指定使用同一模拟帧', () => {
    const course = courses.find(c => c.id === 'c10902')!;
    const skill = skills.find(s => s.id === '202721')!;
    const runner = makeRunner({
      stats: { speed: 2200, stamina: 1600, power: 1700, guts: 1200, wisdom: 1800 },
      distanceAptitude: 'S',
      skills: [skill],
    });
    const point = new Map([[skill.id, 933]]);
    const manual = simulate(course, runner, { manualPositions: point });
    const sampled = simulate(course, runner, { sampledPositions: point });
    expect(manual.activations[0]!.atMeter).toBeGreaterThan(933);
    expect(sampled.activations).toEqual(manual.activations);
    expect(sampled.finishTimeSec).toBe(manual.finishTimeSec);
    const baseline = simulate(course, { ...runner, skills: [] });
    expect(manual.finishTimeSec).toBeCloseTo(baseline.finishTimeSec, 8);
  });

  test('西野花固有和继承固有的候选区段包含末弯后的最终直线', () => {
    const course = courses.find(c => c.id === 'c10606')!;
    const corner = course.corners[course.corners.length - 1]!;
    for (const id of ['100511', '900511']) {
      const skill = skills.find(s => s.id === id)!;
      const start = Math.max(course.phaseBounds.lateStart, (corner.start + corner.end) / 2);
      expect(activationRegions(skill.condition, course)).toEqual([[start, course.distance]]);
    }
  });

  test('遍历技能库与赛道，采样点始终留在候选区段内', () => {
    const supported = skills.filter(skill => skill.precision !== 'unsupported');
    for (const course of courses) {
      const reference = simulate(course, makeRunner());
      for (const skill of supported) {
        const spans = samplingSpans(skill, course, reference);
        if (spans.length === 0) continue;
        const positions = samplePositions(spans, 7);
        if (positions.length !== 7 || positions.some(meter =>
          meter < 0 || meter >= course.distance || !spans.some(([start, end]) => start <= meter && meter <= end))) {
          throw new Error(`技能 ${skill.id} 在赛道 ${course.id} 的采样点越界`);
        }
      }
    }
  });

  test.each(['100201', '900201', '100101', '900101', '100511', '900511'])(
    '临场技能 %s 按规则位置计算单值', id => {
      const course = courses.find(c => c.id === 'c10606')!;
      const skill = skills.find(s => s.id === id)!;
      const runner = makeRunner({ skills: [skill], stats: { speed: 2200, stamina: 1600, power: 1700, guts: 1200, wisdom: 1800 } });
      const report = ablate(course, runner);
      const row = report.rows[0]!;
      expect(row.activatedAtMeter).toBe(simulate(course, runner).activations[0]!.atMeter);
      expect(report.mcDraws).toBeUndefined();
      expect(row.positionSamples).toBeUndefined();
      expect(row.expectedBody).toBeUndefined();
    },
  );

  test('回避失速优俊少女按实际末脚起点至终点取样', () => {
    const course = courses.find(c => c.id === 'c10606')!;
    const skill = skills.find(s => s.id === '200492')!;
    const runner = makeRunner({ skills: [skill], stats: { speed: 2200, stamina: 1600, power: 1700, guts: 1200, wisdom: 1800 } });
    const reference = simulate(course, runner);
    expect(reference.spurtStartMeter).not.toBeNull();
    expect(samplingSpans(skill, course, reference)).toEqual([[reference.spurtStartMeter, course.distance]]);
    const row = ablate(course, runner).rows[0]!;
    expect(row.positionSamples).toHaveLength(7);
    expect(row.expectedBody).toBeLessThan(row.deltaBody);
  });

  test('固定一个技能的位置时，其他技能继续采样并计算固定技能的联动平均', () => {
    const course = courses.find(c => c.id === 'c10606')!;
    const fixed = skills.find(s => s.id === '200492')!;
    const random = skills.find(s => s.id === '100502121')!;
    const meter = course.phaseBounds.lateStart + 50;
    const runner = makeRunner({ skills: [fixed, random], stats: { speed: 2200, stamina: 1600, power: 1700, guts: 1200, wisdom: 1800 } });
    const report = ablate(course, runner, new Map([[fixed.id, meter]]));
    expect(report.mcDraws).toBeGreaterThan(1);
    expect(report.rows[0]!.activatedAtMeter).toBeGreaterThanOrEqual(meter);
    expect(report.rows[0]!.activatedAtMeter).toBeLessThan(meter + 1);
    expect(report.rows[0]!.positionSamples).toBeUndefined();
    expect(report.rows[0]!.expectedBody).toBeDefined();
    expect(report.rows[1]!.positionSamples).toHaveLength(7);
  });

  test('弧线大师(中山2500):7 个采样点,期望在区间内,规则取位在区间内', () => {
    const arc = skills.find(s => s.name === '弧线大师')!;
    const runner = makeRunner({
      stats: { speed: 2200, stamina: 1600, power: 1700, guts: 1200, wisdom: 1800 },
      distanceAptitude: 'S',
      surfaceAptitude: 'A',
      tactic: 'senko',
      skills: [arc],
    });
    const rep = ablate(nak, runner);
    const row = rep.rows[0]!;
    expect(row.activationCount).toBe(2);
    expect(row.positionSamples).toBeDefined();
    expect(row.positionSamples!.length).toBe(7);
    const bodies = row.positionSamples!.map(s => s.deltaBody);
    // 采样点覆盖满足区段(首个在弯道1内 100~246m)
    expect(row.positionSamples![0]!.meter).toBeGreaterThanOrEqual(100);
    expect(row.positionSamples![0]!.meter).toBeLessThanOrEqual(246);
    // 不同位置收益确实不同(用户提出的问题前提)
    expect(new Set(bodies).size).toBeGreaterThan(1);
    // 单随机技能:联合 MC 期望 ≈ K 点均匀采样期望(两者估计同一期望)
    const kMean = bodies.reduce((a, b) => a + b, 0) / bodies.length;
    expect(Math.abs(row.expectedBody! - kMean)).toBeLessThan(0.3);
  });

  test('联合蒙特卡洛:单随机技能时 Σ期望=总收益期望=行期望,且报抽样组数', () => {
    const arc = skills.find(s => s.name === '弧线大师')!;
    const runner = makeRunner({
      stats: { speed: 2200, stamina: 1600, power: 1700, guts: 1200, wisdom: 1800 },
      distanceAptitude: 'S',
      surfaceAptitude: 'A',
      tactic: 'senko',
      skills: [arc],
    });
    const rep = ablate(nak, runner);
    expect(rep.mcDraws).toBeDefined();
    expect(rep.totalExpectedSec).toBeDefined();
    expect(rep.sumExpectedSec).toBeDefined();
    // 单技能:总收益期望与行期望是同一量的两种换算
    const bodyFromTotal = (rep.totalExpectedSec! * (simulate(nak, runner).spurtTargetSpeed)) / 2.5;
    expect(bodyFromTotal).toBeCloseTo(rep.rows[0]!.expectedBody!, 6);
    expect(rep.sumExpectedSec! * (simulate(nak, runner).spurtTargetSpeed) / 2.5).toBeCloseTo(rep.rows[0]!.expectedBody!, 6);
  });

  test('非随机位置技能不采样(precise/无 randomPosition)', () => {
    const s = speedSkill('plain-skill', 0.3, 3);
    const runner = makeRunner({ stats: { speed: 2200, stamina: 5000, power: 1700, guts: 1200, wisdom: 1800 }, skills: [s] });
    const rep = ablate(nak, runner);
    expect(rep.rows[0]!.positionSamples).toBeUndefined();
    expect(rep.mcDraws).toBeUndefined();
  });
});
