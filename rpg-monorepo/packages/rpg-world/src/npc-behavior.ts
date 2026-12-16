import type { DayPhase } from '@sylvie/types';

import { isNpcVisible } from './schedule';
import type { GridPoint } from './pathfinding';

export interface ActiveHoursRange {
  /** 当天起始分钟（0–1439） */
  startMinute: number;
  /** 结束分钟（1–1440）；小于起始分钟表示跨午夜 */
  endMinute: number;
}

export interface ParsedActiveHours {
  valid: boolean;
  /** 空值或 always 表示全天有效 */
  always: boolean;
  ranges: ActiveHoursRange[];
}

function parseClockToken(hoursText: string, minutesText: string): number | null {
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (minutes < 0 || minutes > 59) return null;
  if (hours < 0 || hours > 24) return null;
  if (hours === 24 && minutes !== 0) return null;
  return hours * 60 + minutes;
}

/**
 * 解析营业/出现时间，例如 "08:00-20:00" 或 "08:00-12:00,13:00-18:00"。
 * 支持跨午夜（22:00-02:00）与 `always` / 空字符串（全天）。
 */
export function parseActiveHours(value: string | null | undefined): ParsedActiveHours {
  const normalized = value?.trim().toLowerCase() ?? '';
  if (!normalized || normalized === 'always') {
    return { valid: true, always: true, ranges: [] };
  }
  const tokens = normalized
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (tokens.length === 0) {
    return { valid: true, always: true, ranges: [] };
  }
  const ranges: ActiveHoursRange[] = [];
  for (const token of tokens) {
    const match = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(token);
    if (!match) {
      return { valid: false, always: false, ranges: [] };
    }
    const start = parseClockToken(match[1]!, match[2]!);
    const end = parseClockToken(match[3]!, match[4]!);
    if (start === null || end === null || start >= 1440) {
      return { valid: false, always: false, ranges: [] };
    }
    if (end === 1440 && start === 0) {
      ranges.push({ startMinute: 0, endMinute: 1440 });
      continue;
    }
    if (end === 1440) {
      ranges.push({ startMinute: start, endMinute: 1440 });
      continue;
    }
    if (start === end) {
      return { valid: false, always: false, ranges: [] };
    }
    ranges.push({ startMinute: start, endMinute: end });
  }
  return { valid: true, always: false, ranges };
}

export function isValidActiveHours(value: string | null | undefined): boolean {
  return parseActiveHours(value).valid;
}

export function isWithinActiveHours(
  ranges: ActiveHoursRange[] | null | undefined,
  minuteOfDay: number,
): boolean {
  if (!ranges || ranges.length === 0) return true;
  const minute = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  for (const range of ranges) {
    if (range.startMinute < range.endMinute) {
      if (minute >= range.startMinute && minute < range.endMinute) return true;
    } else if (minute >= range.startMinute || minute < range.endMinute) {
      return true;
    }
  }
  return false;
}

export function isActiveHoursOpen(
  value: string | null | undefined,
  minuteOfDay: number,
): boolean {
  const parsed = parseActiveHours(value);
  if (!parsed.valid) return true;
  if (parsed.always) return true;
  return isWithinActiveHours(parsed.ranges, minuteOfDay);
}

export function describeActiveHours(value: string | null | undefined): string {
  const parsed = parseActiveHours(value);
  if (!parsed.valid) return '时间格式无效';
  if (parsed.always) return '全天';
  const format = (minute: number): string =>
    `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  return parsed.ranges
    .map((range) => `${format(range.startMinute)}–${format(range.endMinute)}`)
    .join('、');
}

/** 同时考虑昼夜阶段（schedule）与营业时间窗口 */
export function isNpcVisibleAtTime(
  phases: DayPhase[] | null | undefined,
  activeHours: ActiveHoursRange[] | null | undefined,
  phase: DayPhase,
  minuteOfDay: number,
): boolean {
  return isNpcVisible(phases, phase) && isWithinActiveHours(activeHours, minuteOfDay);
}

/** 解析巡逻路线字符串，例如 "10,12;18,12;18,18"；非法片段会被忽略 */
export function parsePatrolRoute(value: string | null | undefined): GridPoint[] {
  if (!value) return [];
  const points: GridPoint[] = [];
  for (const token of value.split(/[;|]/)) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const match = /^(-?\d+)\s*,\s*(-?\d+)$/.exec(trimmed);
    if (!match) continue;
    const x = Number(match[1]);
    const y = Number(match[2]);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) continue;
    const last = points[points.length - 1];
    if (last && last.x === x && last.y === y) continue;
    points.push({ x, y });
  }
  return points;
}

/** 校验巡逻路线字符串：空值合法；非空时每个片段必须为 "x,y" 且非负整数 */
export function isValidPatrolRoute(value: string | null | undefined): boolean {
  const normalized = value?.trim() ?? '';
  if (!normalized) return true;
  const tokens = normalized.split(/[;|]/).map((part) => part.trim()).filter(Boolean);
  if (tokens.length === 0) return false;
  for (const token of tokens) {
    const match = /^(-?\d+)\s*,\s*(-?\d+)$/.exec(token);
    if (!match) return false;
    const x = Number(match[1]);
    const y = Number(match[2]);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return false;
  }
  return true;
}

export function formatPatrolRoute(points: readonly GridPoint[]): string {
  return points.map((point) => `${point.x},${point.y}`).join(';');
}

/** 将世界坐标限制在指定半径内，用于游荡目标校验 */
export function clampWanderTarget(
  origin: GridPoint,
  target: GridPoint,
  radius: number,
): GridPoint {
  const max = Math.max(0, Math.floor(radius));
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const distance = Math.abs(dx) + Math.abs(dy);
  if (distance <= max || distance === 0) {
    return { x: target.x, y: target.y };
  }
  const scale = max / distance;
  return {
    x: origin.x + Math.round(dx * scale),
    y: origin.y + Math.round(dy * scale),
  };
}
