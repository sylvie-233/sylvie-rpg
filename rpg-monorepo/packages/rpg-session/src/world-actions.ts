import type { GameState, GameTime, WorldObjectState } from '@sylvie/types';

/** 游戏内绝对分钟：day 从 1 开始，便于跨天比较冷却/刷新时间 */
export function absoluteGameMinutes(time: GameTime): number {
  const day = Number.isFinite(time.day) ? Math.max(1, Math.floor(time.day)) : 1;
  const minute = Number.isFinite(time.minuteOfDay)
    ? Math.max(0, Math.floor(time.minuteOfDay))
    : 0;
  return day * 1440 + minute;
}

export function isWorldObjectReady(
  state: Pick<GameState, 'time' | 'worldObjects'>,
  objectId: string,
): boolean {
  const record = state.worldObjects?.[objectId];
  if (!record || record.respawnAtMinute === undefined) {
    return true;
  }
  return absoluteGameMinutes(state.time) >= record.respawnAtMinute;
}

export function markWorldObjectUsed(
  state: Pick<GameState, 'time' | 'worldObjects'>,
  objectId: string,
  respawnMinutes = 0,
): void {
  const now = absoluteGameMinutes(state.time);
  const cooldown = Number.isFinite(respawnMinutes)
    ? Math.max(0, Math.floor(respawnMinutes))
    : 0;
  const previous = state.worldObjects?.[objectId];
  const record: WorldObjectState = {
    usedAtMinute: now,
    usedCount: (previous?.usedCount ?? 0) + 1,
    ...(cooldown > 0 ? { respawnAtMinute: now + cooldown } : {}),
  };
  state.worldObjects = { ...(state.worldObjects ?? {}), [objectId]: record };
}

export function normalizeWorldObjects(
  raw: unknown,
): Record<string, WorldObjectState> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, WorldObjectState> = {};
  for (const [objectId, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = objectId.trim();
    if (!id || !value || typeof value !== 'object' || Array.isArray(value)) {
      continue;
    }
    const record = value as Partial<WorldObjectState>;
    const normalized: WorldObjectState = {};
    if (
      typeof record.usedAtMinute === 'number' &&
      Number.isFinite(record.usedAtMinute)
    ) {
      normalized.usedAtMinute = Math.max(0, Math.floor(record.usedAtMinute));
    }
    if (
      typeof record.respawnAtMinute === 'number' &&
      Number.isFinite(record.respawnAtMinute)
    ) {
      normalized.respawnAtMinute = Math.max(0, Math.floor(record.respawnAtMinute));
    }
    if (
      typeof record.usedCount === 'number' &&
      Number.isFinite(record.usedCount) &&
      record.usedCount > 0
    ) {
      normalized.usedCount = Math.floor(record.usedCount);
    }
    result[id] = normalized;
  }
  return result;
}

export function normalizeVisitedMaps(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, boolean> = {};
  for (const [mapId, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = mapId.trim();
    if (id && value) {
      result[id] = true;
    }
  }
  return result;
}
