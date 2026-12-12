import type {
  DayPhase,
  GameClockView,
  GameTime,
  TimeOfDayConfig,
} from '@sylvie/types';

export const MINUTES_PER_DAY = 24 * 60;

export type NormalizedTimeOfDayConfig = Required<TimeOfDayConfig>;

export const DEFAULT_TIME_OF_DAY: NormalizedTimeOfDayConfig = {
  startDay: 1,
  startHour: 8,
  startMinute: 0,
  minutesPerStep: 1,
  dayStartHour: 6,
  nightStartHour: 18,
};

function clampInteger(value: unknown, fallback: number, min: number, max: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.floor(number)));
}

/** 归一化时间配置；可被内容包直接写进 rules.time。 */
export function normalizeTimeConfig(
  config: TimeOfDayConfig | undefined,
): NormalizedTimeOfDayConfig {
  return {
    startDay: clampInteger(config?.startDay, DEFAULT_TIME_OF_DAY.startDay, 1, 999999),
    startHour: clampInteger(config?.startHour, DEFAULT_TIME_OF_DAY.startHour, 0, 23),
    startMinute: clampInteger(config?.startMinute, DEFAULT_TIME_OF_DAY.startMinute, 0, 59),
    minutesPerStep: clampInteger(
      config?.minutesPerStep,
      DEFAULT_TIME_OF_DAY.minutesPerStep,
      0,
      240,
    ),
    dayStartHour: clampInteger(
      config?.dayStartHour,
      DEFAULT_TIME_OF_DAY.dayStartHour,
      0,
      23,
    ),
    nightStartHour: clampInteger(
      config?.nightStartHour,
      DEFAULT_TIME_OF_DAY.nightStartHour,
      0,
      23,
    ),
  };
}

export function createGameTime(config?: TimeOfDayConfig): GameTime {
  const normalized = normalizeTimeConfig(config);
  return {
    day: normalized.startDay,
    minuteOfDay: normalized.startHour * 60 + normalized.startMinute,
  };
}

/** 修正非法时间字段；旧存档没有 time 时回落到配置起始时间。 */
export function normalizeGameTime(
  input: unknown,
  config?: TimeOfDayConfig,
): GameTime {
  if (!input || typeof input !== 'object') {
    return createGameTime(config);
  }
  const value = input as Partial<GameTime>;
  const fallback = createGameTime(config);
  const day = clampInteger(value.day, fallback.day, 1, 999999);
  const minuteOfDay = clampInteger(
    value.minuteOfDay,
    fallback.minuteOfDay,
    0,
    MINUTES_PER_DAY - 1,
  );
  return { day, minuteOfDay };
}

/** 推进时间并处理跨天；负数会回退，但不会早于第 1 天 00:00。 */
export function advanceGameTime(time: GameTime, minutes: number): GameTime {
  const normalized = normalizeGameTime(time);
  const delta = Number.isFinite(minutes) ? Math.round(minutes) : 0;
  const total =
    (normalized.day - 1) * MINUTES_PER_DAY + normalized.minuteOfDay + delta;
  if (total <= 0) {
    return { day: 1, minuteOfDay: 0 };
  }
  return {
    day: Math.floor(total / MINUTES_PER_DAY) + 1,
    minuteOfDay: total % MINUTES_PER_DAY,
  };
}

export function formatGameTime(time: GameTime): string {
  const normalized = normalizeGameTime(time);
  const hour = Math.floor(normalized.minuteOfDay / 60);
  const minute = normalized.minuteOfDay % 60;
  return `第 ${normalized.day} 天 ${String(hour).padStart(2, '0')}:${String(minute).padStart(
    2,
    '0',
  )}`;
}

export function isNightTime(
  time: GameTime,
  config?: TimeOfDayConfig,
): boolean {
  const normalized = normalizeTimeConfig(config);
  const hour = Math.floor(normalizeGameTime(time, config).minuteOfDay / 60);
  return hour >= normalized.nightStartHour || hour < normalized.dayStartHour;
}

export function dayPhase(
  time: GameTime,
  config?: TimeOfDayConfig,
): DayPhase {
  const normalized = normalizeTimeConfig(config);
  const hour = Math.floor(normalizeGameTime(time, config).minuteOfDay / 60);
  const dawnEnd = (normalized.dayStartHour + 2) % 24;
  const duskStart = (normalized.nightStartHour - 1 + 24) % 24;

  if (normalized.dayStartHour <= hour && (hour < dawnEnd || dawnEnd <= normalized.dayStartHour)) {
    return 'dawn';
  }
  if (hour >= duskStart && hour < normalized.nightStartHour) {
    return 'dusk';
  }
  if (hour >= normalized.nightStartHour || hour < normalized.dayStartHour) {
    return 'night';
  }
  return 'day';
}

/** 生成 UI 使用的时钟快照。 */
export function clockView(
  time: GameTime,
  config?: TimeOfDayConfig,
): GameClockView {
  const normalizedTime = normalizeGameTime(time, config);
  const hour = Math.floor(normalizedTime.minuteOfDay / 60);
  const minute = normalizedTime.minuteOfDay % 60;
  return {
    ...normalizedTime,
    hour,
    minute,
    phase: dayPhase(normalizedTime, config),
    isNight: isNightTime(normalizedTime, config),
    label: formatGameTime(normalizedTime),
  };
}
