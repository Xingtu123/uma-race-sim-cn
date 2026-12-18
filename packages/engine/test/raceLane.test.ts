import { expect, test } from 'vitest';
import { CW, HL, gateLane, newLaneSpace, considerLaneSpace, createLaneMotion, nextRaceLane, laneLimit, duelCheck } from '../src/raceLane';
import { DT } from '../src/constants';
import { TOKYO_TURF_2400 as course } from './fixtures';

const horse = { meter: 500, lane: 2, speed: 20 };

test('横向距离采用固定赛道宽度单位，闸位间隔不随参赛人数改变', () => {
  expect(CW).toBe(11.25);
  expect(HL).toBe(.625);
  expect(gateLane(1, course)).toBe(0);
  expect(gateLane(9, course)).toBe(5);
  expect(gateLane(10, course)).toBe(6.225);
  expect(gateLane(10, { ...course, venue: '大井' })).toBe(5.625);
});

test('前方阻挡宽度随距离缩小，选最近对手，按实际纵向间距限速', () => {
  const space = newLaneSpace();
  considerLaneSpace(space,horse,{...horse, meter: 502});
  considerLaneSpace(space,horse,{...horse, meter: 501.9, lane: 2.31});
  expect(space.blocker).toBeUndefined();
  considerLaneSpace(space,horse,{...horse, meter: 501.8});
  considerLaneSpace(space,horse,{...horse, meter: 501, lane: 2.31});
  expect(space.blocker?.meter).toBe(501);
  expect(laneLimit(500,space.blocker)).toBeCloseTo(.994 * 20, 10);
  expect(laneLimit(500)).toBe(Infinity);
});

test('向内横移快于向外，力量影响横移速度，侧面阻挡时不能穿越', () => {
  const move = (power: number, target: number, space = newLaneSpace()) => {
    const motion = createLaneMotion(power,.5);
    let lane = horse.lane;
    for (let i = 0; i < 60; i++)
      lane = nextRaceLane({...horse,lane},space,course,4,motion,{speed:0,target},false);
    return Math.abs(lane - horse.lane);
  };
  expect(move(1200,0)).toBeGreaterThan(move(1200,.5));
  expect(move(1200,.5)).toBeGreaterThan(move(600,.5));
  const space = newLaneSpace();
  considerLaneSpace(space,horse,{...horse, lane:2.45});
  expect(move(1200,.5,space)).toBe(0);
});

test('追比独立计算接近时间，判定时再检查对手名次、速度差和体力', () => {
  const times = new Float64Array(2);
  const check = (index: number, rank: number, speed: number, lateral = 2.7, hp = .5) =>
    duelCheck(times,index,1,lateral,speed,rank,9,hp,.5);
  for (let i = 0; i < 2 / DT; i++) expect(check(0,6,1)).toBe(false);
  expect(check(1,5,0)).toBe(false);
  expect(check(0,6,0)).toBe(false);
  expect(check(0,5,.6)).toBe(false);
  expect(check(0,5,0,2.7,.14)).toBe(false);
  expect(check(0,5,0)).toBe(true);
  expect(check(0,5,0,2.82)).toBe(false);
  expect(check(0,5,0)).toBe(false);
});
