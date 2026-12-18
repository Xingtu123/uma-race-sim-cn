import { expect, test } from 'vitest';
import { nearRank, canChase, raceDynamics } from '../src/raceDynamics';
import { createPosition } from '../src/racePosition';
import { TOKYO_TURF_2400 as course } from './fixtures';

test('紧邻判定只取前后一个名次，纵向和横向都使用严格上界', () => {
  expect(nearRank(-1,2.49,.624)).toBe(true);
  expect(nearRank(1,-2.49,-.624)).toBe(true);
  expect(nearRank(-2,1,0)).toBe(false);
  expect(nearRank(-1,2.5,0)).toBe(false);
  expect(nearRank(1,-1,.625)).toBe(false);
});

test('追赶同时检查视野、追上时间和目标速度，阻挡时允许比较实际速度', () => {
  expect(canChase(10,1,22,21,23,22,false)).toBe(true);
  expect(canChase(10,3,22,21,23,22,false)).toBe(false);
  expect(canChase(15,0,22,21,23,22,false)).toBe(false);
  expect(canChase(10,1,22,21,23,24,false)).toBe(false);
  expect(canChase(10,1,22,21,23,24,true)).toBe(true);
});

test('每段只抽一次，独立的下坡判定按秒进入、退出并在坡尾清除', () => {
  let draws = 0;
  const rolls = [.39,.2,.19,.39];
  const sample = raceDynamics(course,1000,()=>draws++ / 2,()=>rolls.shift()!);
  expect(sample(0,0).section).toBeCloseTo(19.6 * (1000/5500*2) / 100);
  sample(99,4);
  expect(draws).toBe(1);
  expect(sample(100,5).section).toBeCloseTo(19.6 * (1000/5500*2-.325) / 100);
  expect(sample(1250,61).downhill).toBeCloseTo(.45);
  expect(sample(1260,61.5).downhill).toBeCloseTo(.45);
  expect(sample(1270,62).downhill).toBeCloseTo(.45);
  expect(sample(1290,63).downhill).toBe(0);
  expect(sample(1310,64).downhill).toBeCloseTo(.45);
  expect(sample(1500,72).downhill).toBe(0);
  expect(rolls).toHaveLength(0);
});

test('位置调整未指定概率时不产生无依据的收益和额外耗体', () => {
  const p = createPosition('senko',1200,1200,1200,1200,true,()=>0,()=>0);
  const result = p.mid(25,500,15,3,false,false,{remainingHp:200, requiredHp:()=>100});
  expect(result).toEqual({bonus:0,hpCost:0,conserving:false});
});
