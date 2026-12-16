import { describe, expect, it } from 'vitest';

import {
  describeActiveHours,
  formatPatrolRoute,
  isActiveHoursOpen,
  isValidActiveHours,
  isValidPatrolRoute,
  isWithinActiveHours,
  parseActiveHours,
  parsePatrolRoute,
} from '../src/npc-behavior';
import { isNpcVisibleAtTime } from '../src/npc-behavior';

describe('NPC 营业/出现时间解析', () => {
  it('解析常规时段、多时段、跨午夜与全天', () => {
    const day = parseActiveHours('08:00-20:00');
    expect(day.valid).toBe(true);
    expect(day.ranges).toEqual([{ startMinute: 480, endMinute: 1200 }]);
    expect(isWithinActiveHours(day.ranges, 8 * 60)).toBe(true);
    expect(isWithinActiveHours(day.ranges, 19 * 60 + 59)).toBe(true);
    expect(isWithinActiveHours(day.ranges, 20 * 60)).toBe(false);

    const split = parseActiveHours('08:00-12:00, 13:00-18:00');
    expect(split.ranges).toHaveLength(2);
    expect(isWithinActiveHours(split.ranges, 12 * 60 + 30)).toBe(false);
    expect(isWithinActiveHours(split.ranges, 13 * 60)).toBe(true);

    const overnight = parseActiveHours('22:00-02:00');
    expect(overnight.valid).toBe(true);
    expect(isWithinActiveHours(overnight.ranges, 23 * 60)).toBe(true);
    expect(isWithinActiveHours(overnight.ranges, 60)).toBe(true);
    expect(isWithinActiveHours(overnight.ranges, 12 * 60)).toBe(false);

    expect(parseActiveHours('').always).toBe(true);
    expect(parseActiveHours('always').always).toBe(true);
    expect(parseActiveHours('00:00-24:00').ranges).toEqual([
      { startMinute: 0, endMinute: 1440 },
    ]);
  });

  it('拒绝非法格式并给出描述', () => {
    expect(isValidActiveHours('')).toBe(true);
    expect(isValidActiveHours('08:00-20:00')).toBe(true);
    expect(isValidActiveHours('25:00-20:00')).toBe(false);
    expect(isValidActiveHours('08:60-20:00')).toBe(false);
    expect(isValidActiveHours('08:00-08:00')).toBe(false);
    expect(isValidActiveHours('morning')).toBe(false);
    expect(parseActiveHours('bad').valid).toBe(false);
    expect(describeActiveHours('08:00-20:00')).toBe('08:00–20:00');
    expect(isActiveHoursOpen('bad', 500)).toBe(true);
    expect(isActiveHoursOpen('08:00-20:00', 400)).toBe(false);
  });

  it('合并昼夜阶段与营业时间判断可见性', () => {
    const ranges = parseActiveHours('08:00-20:00').ranges;
    expect(isNpcVisibleAtTime(['day'], ranges, 'day', 9 * 60)).toBe(true);
    expect(isNpcVisibleAtTime(['day'], ranges, 'day', 21 * 60)).toBe(false);
    expect(isNpcVisibleAtTime(['night'], ranges, 'day', 9 * 60)).toBe(false);
  });
});

describe('巡逻路线解析', () => {
  it('解析标准路线并忽略重复点与非法片段', () => {
    expect(parsePatrolRoute('10,12; 18,12; 18,18')).toEqual([
      { x: 10, y: 12 },
      { x: 18, y: 12 },
      { x: 18, y: 18 },
    ]);
    expect(parsePatrolRoute('1,2;1,2;bad;-1,4;3,4')).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ]);
    expect(parsePatrolRoute('')).toEqual([]);
    expect(formatPatrolRoute([{ x: 1, y: 2 }, { x: 3, y: 4 }])).toBe('1,2;3,4');
  });

  it('校验巡逻路线格式', () => {
    expect(isValidPatrolRoute('')).toBe(true);
    expect(isValidPatrolRoute('0,0;4,5')).toBe(true);
    expect(isValidPatrolRoute('1,2;bad')).toBe(false);
    expect(isValidPatrolRoute('-1,2')).toBe(false);
    expect(isValidPatrolRoute(';;;')).toBe(false);
  });
});
