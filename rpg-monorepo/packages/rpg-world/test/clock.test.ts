import { describe, expect, it } from 'vitest';

import {
  advanceGameTime,
  clockView,
  createGameTime,
  dayPhase,
  formatGameTime,
  isNightTime,
  normalizeGameTime,
  normalizeTimeConfig,
} from '../src/clock';

describe('游戏时间 / 昼夜', () => {
  it('按配置创建时间并格式化', () => {
    const time = createGameTime({ startDay: 2, startHour: 9, startMinute: 5 });
    expect(time).toEqual({ day: 2, minuteOfDay: 9 * 60 + 5 });
    expect(formatGameTime(time)).toBe('第 2 天 09:05');
    expect(clockView(time, { dayStartHour: 6, nightStartHour: 18 })).toMatchObject({
      hour: 9,
      minute: 5,
      phase: 'day',
      isNight: false,
    });
  });

  it('推进时间会自动跨天', () => {
    const time = createGameTime({ startHour: 23, startMinute: 30 });
    expect(advanceGameTime(time, 60)).toEqual({ day: 2, minuteOfDay: 30 });
    expect(advanceGameTime(time, 30 * 60)).toEqual({ day: 3, minuteOfDay: 5 * 60 + 30 });
  });

  it('旧存档/非法时间会回落到配置起始时间', () => {
    const fallback = createGameTime({ startDay: 3, startHour: 7, startMinute: 15 });
    expect(normalizeGameTime(undefined, { startDay: 3, startHour: 7, startMinute: 15 })).toEqual(
      fallback,
    );
    expect(normalizeGameTime({ day: -1, minuteOfDay: 99999 })).toEqual({
      day: 1,
      minuteOfDay: 1439,
    });
  });

  it('昼夜阶段与夜晚判断遵循配置', () => {
    const config = { dayStartHour: 6, nightStartHour: 18 };
    expect(dayPhase(createGameTime({ startHour: 6 }), config)).toBe('dawn');
    expect(dayPhase(createGameTime({ startHour: 12 }), config)).toBe('day');
    expect(dayPhase(createGameTime({ startHour: 17 }), config)).toBe('dusk');
    expect(dayPhase(createGameTime({ startHour: 20 }), config)).toBe('night');
    expect(isNightTime(createGameTime({ startHour: 5 }), config)).toBe(true);
    expect(isNightTime(createGameTime({ startHour: 12 }), config)).toBe(false);
  });

  it('配置数值会被限制在合法范围', () => {
    expect(normalizeTimeConfig({ startHour: 99, startMinute: -3, minutesPerStep: -1 })).toMatchObject({
      startHour: 23,
      startMinute: 0,
      minutesPerStep: 0,
    });
  });
});
