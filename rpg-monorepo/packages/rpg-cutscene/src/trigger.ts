import type { CutsceneDef, CutsceneTriggerDef } from '@sylvie/types';

/** 触发检测所需的最小状态快照 */
export interface CutsceneTriggerState {
  flags: Record<string, boolean>;
  achievements: Record<string, { unlockedAt?: number }>;
  mapId?: string | null;
}

/** 状态变化产生的触发信号 */
export type CutsceneTriggerSignal =
  | { type: 'flag'; flag: string; value: boolean }
  | { type: 'achievement'; achievementId: string }
  | { type: 'enter-map'; mapId: string };

/**
 * 比较前后两份状态，生成剧情演出触发信号。
 * previous 为 null 表示没有基线（例如首次进入游戏或读档），
 * 此时将当前所有旗帜、成就与所在地图都视为信号。
 */
export function diffCutsceneSignals(
  previous: CutsceneTriggerState | null,
  next: CutsceneTriggerState,
): CutsceneTriggerSignal[] {
  const signals: CutsceneTriggerSignal[] = [];

  if (!previous) {
    for (const [flag, value] of Object.entries(next.flags)) {
      signals.push({ type: 'flag', flag, value: Boolean(value) });
    }
    for (const achievementId of Object.keys(next.achievements)) {
      signals.push({ type: 'achievement', achievementId });
    }
    if (next.mapId) {
      signals.push({ type: 'enter-map', mapId: next.mapId });
    }
    return signals;
  }

  // 取前后旗帜键的并集；缺失的旗帜视作 false，与游戏状态默认值一致。
  const flagKeys = new Set([
    ...Object.keys(previous.flags),
    ...Object.keys(next.flags),
  ]);
  for (const flag of flagKeys) {
    const before = Boolean(previous.flags[flag]);
    const after = Boolean(next.flags[flag]);
    if (before !== after) {
      signals.push({ type: 'flag', flag, value: after });
    }
  }

  for (const achievementId of Object.keys(next.achievements)) {
    if (!Object.hasOwn(previous.achievements, achievementId)) {
      signals.push({ type: 'achievement', achievementId });
    }
  }

  if (next.mapId && next.mapId !== previous.mapId) {
    signals.push({ type: 'enter-map', mapId: next.mapId });
  }

  return signals;
}

/** 判断单条触发条件是否命中信号；manual 不参与自动匹配 */
export function matchCutsceneTrigger(
  trigger: CutsceneTriggerDef,
  signal: CutsceneTriggerSignal,
): boolean {
  switch (trigger.type) {
    case 'flag':
      return (
        signal.type === 'flag' &&
        signal.flag === trigger.flag &&
        signal.value === (trigger.value ?? true)
      );
    case 'achievement':
      return (
        signal.type === 'achievement' &&
        signal.achievementId === trigger.achievementId
      );
    case 'enter-map':
      return signal.type === 'enter-map' && signal.mapId === trigger.mapId;
    case 'manual':
      return false;
  }
}

/** played 既可能是存档中的对象映射，也可能是运行时集合或数组 */
function isCutscenePlayed(
  played: Record<string, unknown> | Iterable<string> | undefined,
  cutsceneId: string,
): boolean {
  if (!played || typeof played !== 'object') {
    return false;
  }
  if (Symbol.iterator in played) {
    for (const entry of played as Iterable<string>) {
      if (entry === cutsceneId) {
        return true;
      }
    }
    return false;
  }
  return Object.hasOwn(played, cutsceneId);
}

/**
 * 按定义顺序收集被信号自动触发的剧情演出 id。
 * 同一演出即使命中多条触发条件也只返回一次；
 * once 未显式设为 false 且已播放过的演出会被跳过。
 */
export function collectTriggeredCutscenes(
  cutscenes: Record<string, CutsceneDef> | undefined,
  signals: readonly CutsceneTriggerSignal[],
  played: Record<string, unknown> | Iterable<string> | undefined,
): string[] {
  if (!cutscenes) {
    return [];
  }
  const triggered: string[] = [];
  const seen = new Set<string>();

  for (const [cutsceneId, def] of Object.entries(cutscenes)) {
    if (seen.has(cutsceneId)) {
      continue;
    }
    const triggers = def.triggers ?? [];
    const matched = triggers.some(
      (trigger) =>
        trigger.type !== 'manual' &&
        signals.some((signal) => matchCutsceneTrigger(trigger, signal)),
    );
    if (!matched) {
      continue;
    }
    if (def.once !== false && isCutscenePlayed(played, cutsceneId)) {
      continue;
    }
    seen.add(cutsceneId);
    triggered.push(cutsceneId);
  }

  return triggered;
}
