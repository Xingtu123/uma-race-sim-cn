import { describe, expect, test } from 'vitest';
import { simulate } from '../src/simulate';
import { baseAccelOf, baseSpeedOf, lastSpurtSpeedOf, minSpeedOf, phaseTargetSpeed } from '../src/speed';
import { DT, GATE_SPEED } from '../src/constants';
import { freshRunner, makeRunner, speedSkill, TOKYO_TURF_2400 as C } from './fixtures';

describe('无技能帧积分(解包公式,占位赛道)', () => {
  const res = simulate(C, freshRunner());

  test('完成全程并给出合理完赛时间', () => {
    expect(res.finishTimeSec).toBeGreaterThan(100);
    expect(res.finishTimeSec).toBeLessThan(160);
    expect(res.activations).toHaveLength(0);
    expect(res.exhaustedAtMeter).toBeNull();
  });

  test('位置单调递增且冲线;速度处于合理区间', () => {
    for (let i = 1; i < res.x.length; i++) expect(res.x[i]!).toBeGreaterThan(res.x[i - 1]!);
    expect(res.x[res.x.length - 1]!).toBeGreaterThanOrEqual(C.distance);
    for (const v of res.v) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(30);
    }
  });

  test('出闸:24 m/s² 加速至基准 85%', () => {
    const runner = freshRunner();
    expect(res.v[1]).toBeCloseTo(GATE_SPEED + (24 + baseAccelOf(C, runner, 0, false)) * DT, 10);
    const threshold = 0.85 * baseSpeedOf(C);
    const exit = res.v.findIndex(speed => speed >= threshold);
    expect(res.v[exit]).toBeCloseTo(threshold, 10);
    expect(res.v[exit + 1]).toBeCloseTo(minSpeedOf(C, runner), 10);

    const skill = speedSkill('start-acceleration', 0, 3, {
      condition: { kind: 'raceStart' },
      effects: [{ type: 'acceleration', value: 0.2 }],
    });
    const boosted = simulate(C, freshRunner([skill]));
    expect(boosted.v[2]! - res.v[2]!).toBeCloseTo(0.2 * DT, 10);
  });

  test('末脚速度高于终盘目标,终盘目标高于中盘(先行)', () => {
    const r = freshRunner();
    expect(lastSpurtSpeedOf(C, r)).toBeGreaterThan(phaseTargetSpeed(C, r, 2));
    expect(phaseTargetSpeed(C, r, 2)).toBeGreaterThan(phaseTargetSpeed(C, r, 1));
  });

  test('体力全程递减', () => {
    for (let i = 1; i < res.hp.length; i++) expect(res.hp[i]!).toBeLessThan(res.hp[i - 1]!);
  });
});

describe('耐力温存估算与体力耗尽', () => {
  // 高速度(大消耗)+ 极低耐力,保证耗尽:hp = 0.8×0.89×200+2400 ≈ 2542 < 全程消耗
  const weak = makeRunner({ stats: { speed: 2400, stamina: 200, power: 1700, guts: 1200, wisdom: 1800 } });

  test('耐力温存候选点在中盘且早于体力归零', () => {
    const result = simulate(C, weak);
    expect(result.staminaConservationAtMeter).not.toBeNull();
    const meter = result.staminaConservationAtMeter!;
    expect(meter).toBeGreaterThanOrEqual(C.distance * 10 / 24);
    expect(meter).toBeLessThan(Math.min(C.distance * 15 / 24, C.phaseBounds.lateStart));
    expect(result.hp[result.x.indexOf(meter)]).toBeGreaterThan(0);
    expect(meter).toBeLessThan(result.exhaustedAtMeter!);
    expect(simulate(C, freshRunner()).staminaConservationAtMeter).toBeNull();
  });

  test('中盘判定前的回复可消除耐力温存标记', () => {
    const heal = {
      ...speedSkill('heal-before-conservation', 0, 0),
      effects: [{ type: 'heal' as const, value: 0.5 }],
      durationSec: null,
      condition: { kind: 'phase', phase: 1 } as const,
    };
    const runner = { ...weak, stats: { ...weak.stats, stamina: 650 } };
    expect(simulate(C, runner).staminaConservationAtMeter).not.toBeNull();
    const result = simulate(C, { ...runner, skills: [heal] });
    expect(result.activations[0]!.atMeter).toBeLessThan(C.distance * 10 / 24);
    expect(result.staminaConservationAtMeter).toBeNull();
  });

  test('记录体力归零点且完赛更慢，耗尽后速度受最低速度线约束', () => {
    const drained = simulate(C, weak);
    const rich = simulate(C, freshRunner());
    expect(drained.exhaustedAtMeter).not.toBeNull();
    expect(drained.finishTimeSec).toBeGreaterThan(rich.finishTimeSec);
    const minSpeed = minSpeedOf(C, weak);
    const idx = drained.x.findIndex(x => x >= (drained.exhaustedAtMeter ?? 0) + 100);
    expect(drained.v[idx]!).toBeLessThanOrEqual(minSpeed + 1.0);
  });
});

describe('技能发动', () => {
  test('终盘速度技能在阶段分界后发动,并加快完赛', () => {
    const skill = speedSkill('finale', 1.0, 10);
    const withSkill = simulate(C, freshRunner([skill]));
    const without = simulate(C, freshRunner());
    expect(withSkill.activations).toHaveLength(1);
    expect(withSkill.activations[0]!.atMeter).toBeGreaterThanOrEqual(C.phaseBounds.lateStart);
    expect(withSkill.finishTimeSec).toBeLessThan(without.finishTimeSec);
  });

  test('unsupported 精度层技能永不发动', () => {
    const skill = speedSkill('bad', 1.0, 10, { precision: 'unsupported' });
    const res = simulate(C, freshRunner([skill]));
    expect(res.activations).toHaveLength(0);
  });

  test('冷却技能(弧线大师型,基准30s)按 距离/1000 缩放冷却并逐弯道再发动;无冷却技能只发动一次', () => {
    const maestro = {
      ...speedSkill('maestro', 0.35, 2.4, { condition: { kind: 'cornerFastest' } as never }),
      cooldownSec: 30,
    };
    const once = speedSkill('once', 0.35, 2.4, { condition: { kind: 'cornerFastest' } as never });
    const res = simulate(C, freshRunner([maestro, once]));
    const maestroFires = res.activations.filter(a => a.skillId === 'maestro');
    const onceFires = res.activations.filter(a => a.skillId === 'once');
    // 东京2400 实际冷却 = 30×2.4 = 72s:首弯道(160m,t≈9s)发动,72s 后仅剩第4弯道(1760m)可再发动 → 恰好 2 次
    // (若漏乘距离系数,30s 冷却会在第3弯道额外发动 → 恰好可捕获该回归)
    expect(maestroFires.length).toBe(2);
    expect(onceFires).toHaveLength(1);
    for (const a of maestroFires) {
      expect(C.corners.some(c => a.atMeter >= c.start && a.atMeter <= c.end)).toBe(true);
    }
  });

  test('多效果槽技能(速度+加速度)同时生效', () => {
    const combo = {
      ...speedSkill('combo', 0, 3, { condition: { kind: 'phase', phase: 3 } as never }),
      effects: [
        { type: 'targetSpeed' as const, value: 0.3 },
        { type: 'acceleration' as const, value: 0.4 },
      ],
    };
    const res = simulate(C, freshRunner([combo]));
    expect(res.activations).toHaveLength(1);
    expect(res.finishTimeSec).toBeLessThan(simulate(C, freshRunner()).finishTimeSec);
  });

  test('回体技能可推迟体力归零点', () => {
    const healSkill = {
      ...speedSkill('heal', 0, 0),
      effects: [{ type: 'heal' as const, value: 0.3 }],
      durationSec: null,
      condition: { kind: 'phase', phase: 1 } as const,
    };
    const weak = { stats: { speed: 2400, stamina: 200, power: 1700, guts: 1200, wisdom: 1800 } };
    const noHeal = simulate(C, makeRunner({ ...weak, skills: [] }));
    const withHeal = simulate(C, makeRunner({ ...weak, skills: [healSkill] }));
    expect(withHeal.exhaustedAtMeter!).toBeGreaterThan(noHeal.exhaustedAtMeter!);
  });
});
