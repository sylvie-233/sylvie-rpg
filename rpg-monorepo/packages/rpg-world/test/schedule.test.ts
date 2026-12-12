import { describe, expect, it } from 'vitest';

import { describeNpcSchedule, isNpcVisible, parseNpcSchedule } from '../src/schedule';

describe('NPC 日程', () => {
  it('解析 always / day / night 与自定义阶段', () => {
    expect(parseNpcSchedule(undefined)).toBeNull();
    expect(parseNpcSchedule('always')).toBeNull();
    expect(parseNpcSchedule('day')).toEqual(['dawn', 'day', 'dusk']);
    expect(parseNpcSchedule('night')).toEqual(['night']);
    expect(parseNpcSchedule('dawn, night, night')).toEqual(['dawn', 'night']);
    expect(parseNpcSchedule('unknown')).toBeNull();
  });

  it('按当前昼夜阶段判断可见性', () => {
    const day = parseNpcSchedule('day');
    expect(isNpcVisible(day, 'day')).toBe(true);
    expect(isNpcVisible(day, 'dusk')).toBe(true);
    expect(isNpcVisible(day, 'night')).toBe(false);
    expect(isNpcVisible(null, 'night')).toBe(true);
    expect(isNpcVisible([], 'night')).toBe(true);
  });

  it('生成可读说明', () => {
    expect(describeNpcSchedule(null)).toBe('始终出现');
    expect(describeNpcSchedule(['night'])).toBe('夜间出现');
    expect(describeNpcSchedule(['dawn', 'day', 'dusk'])).toBe('白天出现');
    expect(describeNpcSchedule(['dawn', 'night'])).toBe('黎明、夜晚');
  });
});
