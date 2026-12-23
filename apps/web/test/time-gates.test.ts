import { expect, test } from 'vitest';
import { createRaceBatch, minimumStartSeconds, simulate, dynamicSatisfied } from '@uma-race-sim/engine';
import { samplingSpans } from '@uma-race-sim/analysis';
import { buildRunner, DEFAULT_CONFIG, findCourse, RACE_RULES, SKILLS, describeCondition } from '../src/lib/sim';

const course = findCourse('c10202'); // 函馆 1200，0～755 米上坡
const runner = (id: string) => buildRunner({ ...DEFAULT_CONFIG, tactic: 'nige', skillIds: [id] });

test('每个含开赛时间门槛的原始分支，单马条件与完整规则相符', () => {
  const branches = SKILLS.flatMap(s => s.alternatives ?? [s]);
  const timed = branches.filter(s => RACE_RULES[s.id]?.when?.includes('accumulatetime'));
  expect(timed.length).toBeGreaterThanOrEqual(105);
  for (const s of timed) {
    const t = Number(RACE_RULES[s.id]!.when!.match(/accumulatetime>=(\d+)/)![1]);
    expect(minimumStartSeconds(s.condition), s.id).toBe(t);
    expect(dynamicSatisfied(s.condition, { t: t - .001, x: 0, phase: 0, isSpurt: false }), s.id).toBe(false);
    expect(describeCondition(s.condition)).toContain('开赛' + t + 's');
  }
});

test('开局上坡不绕过 10 秒；过早结束的坡道等下一段', () => {
  const r = runner('201282');
  expect(simulate(course, r).activations[0]!.atSec).toBeGreaterThanOrEqual(10);
  const short = { ...course, slopes: [{ start: 0, end: 60, gradient: 1 }] };
  expect(simulate(short, r).activations).toHaveLength(0);
  const next = { ...short, slopes: [...short.slopes, { start: 400, end: 500, gradient: 1 }] };
  expect(simulate(next, r).activations[0]!.atMeter).toBeGreaterThanOrEqual(400);
  const batch = createRaceBatch({ course, runners: [r, runner('201281')], rules: RACE_RULES, seed: 2026, trials: 10 }).run(10);
  for (const row of batch.rows) {
    expect(row.skills[0]!.races).toBeGreaterThan(0);
    expect(row.skills[0]!.minMeter).toBeGreaterThan(100);
  }
});

test.each([['201662', 10], ['201271', 5], ['103801211', 5], ['101021-b1', 10], ['201282', 10]] as const)(
  '%s 自动、手动、采样与强制位置都不提前发动', (id, seconds) => {
    const r = runner(id);
    const reference = simulate(course, r);
    const early = new Map([[id, 10]]);
    expect(simulate(course, r, { manualPositions: early }).activations).toHaveLength(0);
    expect(simulate(course, r, { positionOverrides: early }).activations).toHaveLength(0);
    const sampled = simulate(course, r, { sampledPositions: early });
    for (const event of [...reference.activations, ...sampled.activations]) expect(event.atSec).toBeGreaterThanOrEqual(seconds);
    const first = reference.x[reference.t.findIndex(t => t >= seconds)]!;
    for (const [start] of samplingSpans(r.skills[0]!, course, reference)) expect(start).toBeGreaterThanOrEqual(first);
    expect(simulate(course, r, { manualPositions: new Map([[id, first]]) }).activations[0]?.atSec).toBeGreaterThanOrEqual(seconds);
  });
