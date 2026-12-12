export interface BestiaryEntry {
  seen: number;
  defeated: number;
  firstSeenAt: number;
  firstDefeatedAt: number;
}

export type BestiaryState = Record<string, BestiaryEntry>;

export function markEnemySeen(
  state: BestiaryState,
  enemyId: string,
  now = Date.now(),
): BestiaryEntry {
  const entry = state[enemyId] ?? {
    seen: 0,
    defeated: 0,
    firstSeenAt: now,
    firstDefeatedAt: 0,
  };
  entry.seen += 1;
  state[enemyId] = entry;
  return entry;
}

export function markEnemyDefeated(
  state: BestiaryState,
  enemyId: string,
  now = Date.now(),
): BestiaryEntry {
  // 击败必然意味着已经见过；若此前没记录，至少记 1 次发现，
  // 但不要重复增加“遭遇次数”（战斗开始时已 markEnemySeen）。
  const entry = state[enemyId] ?? {
    seen: 1,
    defeated: 0,
    firstSeenAt: now,
    firstDefeatedAt: 0,
  };
  entry.defeated += 1;
  if (!entry.firstDefeatedAt) {
    entry.firstDefeatedAt = now;
  }
  state[enemyId] = entry;
  return entry;
}

export interface BestiaryProgress {
  enemyId: string;
  seen: number;
  defeated: number;
  discovered: boolean;
}

export function bestiaryProgress(state: BestiaryState, enemyId: string): BestiaryProgress {
  const entry = state[enemyId];
  return {
    enemyId,
    seen: entry?.seen ?? 0,
    defeated: entry?.defeated ?? 0,
    discovered: Boolean(entry),
  };
}
