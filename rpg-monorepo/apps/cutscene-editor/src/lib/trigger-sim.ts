import {
  collectTriggeredCutscenes,
  diffCutsceneSignals,
  matchCutsceneTrigger,
} from '@sylvie/rpg-cutscene';
import type {
  CutsceneTriggerSignal,
  CutsceneTriggerState,
} from '@sylvie/rpg-cutscene';
import type { CutsceneDef, CutsceneTriggerDef } from '@sylvie/types';

import { describeTrigger } from './cutscene-model';

/**
 * 剧情演出触发器试算（纯函数）。
 * 状态语义与 @sylvie/rpg-cutscene 的 diffCutsceneSignals / matchCutsceneTrigger 对齐：
 * - flags 未出现的键视为 false；
 * - achievements 中存在的键表示已解锁；
 * - mapId 为当前所在地图，null 表示未进入地图。
 *
 * 试算把当前模拟状态中显式设置的旗帜（包括显式 false）、已解锁成就与所在地图
 * 交给 diffCutsceneSignals(null, state) 生成变化事件（与首次进入游戏/读档无基线一致）；
 * 重置会清空所有显式键，因此不会产生变化事件。
 */
export interface CutsceneTriggerSimState {
  /** 仅记录被模拟设置的旗帜键（值可为 false）；未出现视为 false */
  flags: Record<string, boolean>;
  /** 已解锁成就集合；键存在即表示已解锁 */
  achievements: Record<string, true>;
  /** 当前模拟所在地图；null 表示未进入地图 */
  mapId: string | null;
}

export interface TriggerSimFlagInput {
  id: string;
  /** 当前演出触发器中对该旗帜的期望值（去重，保持出现顺序） */
  expectedValues: boolean[];
}

export interface TriggerSimInputs {
  flags: TriggerSimFlagInput[];
  achievements: string[];
  maps: string[];
  manualCount: number;
}

export interface TriggerSimulationItem {
  index: number;
  trigger: CutsceneTriggerDef;
  label: string;
  type: CutsceneTriggerDef['type'];
  /** 当前模拟状态是否满足该触发器（不要求发生过变化） */
  stateMet: boolean;
  /** 是否被 diffCutsceneSignals 产生的变化事件命中 */
  signalMatched: boolean;
  matchedSignals: CutsceneTriggerSignal[];
  /** 可读的当前状态说明 */
  detail: string;
}

export type CutsceneTriggerSimStatus =
  | 'no-triggers'
  | 'manual-only'
  | 'not-triggered'
  | 'triggered'
  | 'skipped-played';

export interface CutsceneTriggerSimOptions {
  /** 假设该演出已在 playedCutscenes 中（仅 once 未显式设为 false 时生效） */
  alreadyPlayed?: boolean;
  /** 对比的上一状态；缺省为 null（无基线，把所有当前状态视为变化事件） */
  previousState?: CutsceneTriggerState | null;
}

export interface CutsceneTriggerSimResult {
  status: CutsceneTriggerSimStatus;
  /** 由 diffCutsceneSignals 生成的变化事件 */
  signals: CutsceneTriggerSignal[];
  triggers: TriggerSimulationItem[];
  /** 命中变化事件的触发器下标 */
  matchedTriggerIndexes: number[];
  /** 是否存在非手动触发器命中变化事件（尚未考虑 once 跳过） */
  autoTriggered: boolean;
  /** 实际是否会被自动触发（已考虑 once 与 alreadyPlayed） */
  wouldTrigger: boolean;
  once: boolean;
  alreadyPlayed: boolean;
  /** 变化事件已命中，但因 once=true 且已播放过被跳过 */
  skippedByOnce: boolean;
  /** 关于 once / 手动触发 / 未变化的说明 */
  onceNote?: string;
}

function triggerList(def: CutsceneDef): CutsceneTriggerDef[] {
  return Array.isArray(def.triggers) ? def.triggers : [];
}

function normalizeTriggerValue(trigger: CutsceneTriggerDef): boolean {
  return trigger.type === 'flag' && trigger.value === false ? false : true;
}

export function createEmptyTriggerSimState(): CutsceneTriggerSimState {
  return { flags: {}, achievements: {}, mapId: null };
}

/** 收集当前演出触发器涉及的模拟输入项（去重并保持出现顺序） */
export function collectTriggerSimInputs(def: CutsceneDef): TriggerSimInputs {
  const flagMap = new Map<string, boolean[]>();
  const achievements = new Set<string>();
  const maps = new Set<string>();
  let manualCount = 0;

  for (const trigger of triggerList(def)) {
    switch (trigger.type) {
      case 'flag': {
        const flag = trigger.flag?.trim() ?? '';
        if (!flag) {
          break;
        }
        const expected = normalizeTriggerValue(trigger);
        const values = flagMap.get(flag) ?? [];
        if (!values.includes(expected)) {
          values.push(expected);
        }
        flagMap.set(flag, values);
        break;
      }
      case 'achievement': {
        const id = trigger.achievementId?.trim() ?? '';
        if (id) {
          achievements.add(id);
        }
        break;
      }
      case 'enter-map': {
        const id = trigger.mapId?.trim() ?? '';
        if (id) {
          maps.add(id);
        }
        break;
      }
      case 'manual':
        manualCount += 1;
        break;
      default:
        break;
    }
  }

  return {
    flags: [...flagMap.entries()].map(([id, expectedValues]) => ({
      id,
      expectedValues,
    })),
    achievements: [...achievements],
    maps: [...maps],
    manualCount,
  };
}

/**
 * 构造尽量满足当前演出全部触发器的模拟状态。
 * 同一旗帜存在冲突期望时保留最后一次写入；多个 enter-map 触发器只能选择第一张地图。
 */
export function createSatisfiedTriggerSimState(
  def: CutsceneDef,
): CutsceneTriggerSimState {
  const state = createEmptyTriggerSimState();
  for (const trigger of triggerList(def)) {
    switch (trigger.type) {
      case 'flag': {
        const flag = trigger.flag?.trim() ?? '';
        if (flag) {
          state.flags[flag] = normalizeTriggerValue(trigger);
        }
        break;
      }
      case 'achievement': {
        const id = trigger.achievementId?.trim() ?? '';
        if (id) {
          state.achievements[id] = true;
        }
        break;
      }
      case 'enter-map': {
        const id = trigger.mapId?.trim() ?? '';
        if (id && state.mapId === null) {
          state.mapId = id;
        }
        break;
      }
      case 'manual':
      default:
        break;
    }
  }
  return state;
}

export function updateTriggerSimFlag(
  state: CutsceneTriggerSimState,
  flag: string,
  value: boolean,
): CutsceneTriggerSimState {
  const key = flag.trim();
  if (!key) {
    return state;
  }
  return {
    ...state,
    flags: { ...state.flags, [key]: value },
  };
}

export function updateTriggerSimAchievement(
  state: CutsceneTriggerSimState,
  achievementId: string,
  unlocked: boolean,
): CutsceneTriggerSimState {
  const key = achievementId.trim();
  if (!key) {
    return state;
  }
  const achievements = { ...state.achievements };
  if (unlocked) {
    achievements[key] = true;
  } else {
    delete achievements[key];
  }
  return { ...state, achievements };
}

export function updateTriggerSimMap(
  state: CutsceneTriggerSimState,
  mapId: string | null,
): CutsceneTriggerSimState {
  const key = mapId?.trim() ?? '';
  return { ...state, mapId: key || null };
}

function effectiveTriggerState(
  def: CutsceneDef,
  state: CutsceneTriggerSimState,
): CutsceneTriggerState {
  const inputs = collectTriggerSimInputs(def);
  const flags: Record<string, boolean> = {};
  for (const input of inputs.flags) {
    if (Object.hasOwn(state.flags, input.id)) {
      flags[input.id] = Boolean(state.flags[input.id]);
    }
  }
  const achievements: CutsceneTriggerState['achievements'] = {};
  for (const id of inputs.achievements) {
    if (state.achievements[id]) {
      achievements[id] = { unlockedAt: 1 };
    }
  }
  const mapId =
    state.mapId && inputs.maps.includes(state.mapId) ? state.mapId : null;
  return { flags, achievements, mapId };
}

export function simulateCutsceneTriggers(
  def: CutsceneDef,
  state: CutsceneTriggerSimState,
  options: CutsceneTriggerSimOptions = {},
): CutsceneTriggerSimResult {
  const triggers = triggerList(def);
  const nextState = effectiveTriggerState(def, state);
  const previousState = options.previousState ?? null;
  const signals = diffCutsceneSignals(previousState, nextState);
  const alreadyPlayed = options.alreadyPlayed === true;
  const once = def.once !== false;

  const items: TriggerSimulationItem[] = triggers.map((trigger, index) => {
    const matchedSignals = signals.filter((signal) =>
      matchCutsceneTrigger(trigger, signal),
    );
    const signalMatched = matchedSignals.length > 0;
    let stateMet = false;
    let detail = '';
    switch (trigger.type) {
      case 'flag': {
        const flag = trigger.flag?.trim() ?? '';
        const expected = normalizeTriggerValue(trigger);
        const current = flag ? Boolean(nextState.flags[flag]) : false;
        stateMet = Boolean(flag) && current === expected;
        detail = flag
          ? `当前 ${current ? 'true' : 'false'} · 期望 ${
              expected ? 'true' : 'false'
            }${trigger.value === undefined ? '（默认）' : ''}`
          : '缺少旗帜名称';
        break;
      }
      case 'achievement': {
        const id = trigger.achievementId?.trim() ?? '';
        const unlocked = id ? Object.hasOwn(nextState.achievements, id) : false;
        stateMet = Boolean(id) && unlocked;
        detail = id
          ? `当前${unlocked ? '已解锁' : '未解锁'} · 期望已解锁`
          : '缺少成就 ID';
        break;
      }
      case 'enter-map': {
        const mapId = trigger.mapId?.trim() ?? '';
        const currentMap = nextState.mapId;
        stateMet = Boolean(mapId) && currentMap === mapId;
        detail = mapId
          ? `当前地图 ${currentMap ?? '未进入'} · 期望 ${mapId}`
          : '缺少地图 ID';
        break;
      }
      case 'manual':
        detail = '手动触发器不参与自动试算，仅通过 playCutscene / 调试钩子触发';
        break;
      default:
        detail = '未知触发器类型';
        break;
    }
    return {
      index,
      trigger,
      label: describeTrigger(trigger),
      type: trigger.type,
      stateMet,
      signalMatched,
      matchedSignals,
      detail,
    };
  });

  const hasTriggers = triggers.length > 0;
  const manualOnly =
    hasTriggers && triggers.every((trigger) => trigger.type === 'manual');
  const matchedTriggerIndexes = items
    .filter((item) => item.signalMatched)
    .map((item) => item.index);
  const matchedAuto = items.some(
    (item) => item.signalMatched && item.trigger.type !== 'manual',
  );

  const key = def.id.trim() || '__sim__';
  const played =
    once && alreadyPlayed
      ? ({ [key]: { playedAt: 1 } } as Record<string, { playedAt: number }>)
      : {};
  const triggeredIds = collectTriggeredCutscenes(
    { [key]: { ...def, triggers } },
    signals,
    played,
  );
  const wouldTrigger = triggeredIds.includes(key);

  let status: CutsceneTriggerSimStatus;
  if (!hasTriggers) {
    status = 'no-triggers';
  } else if (manualOnly) {
    status = 'manual-only';
  } else if (wouldTrigger) {
    status = 'triggered';
  } else if (matchedAuto && once && alreadyPlayed) {
    status = 'skipped-played';
  } else {
    status = 'not-triggered';
  }

  const skippedByOnce = status === 'skipped-played';
  let onceNote: string | undefined;
  if (status === 'triggered') {
    onceNote = once
      ? 'once=true：若该演出尚未播放过（playedCutscenes 不含此 ID）将自动触发；勾选“假设已播放过”可验证被跳过。'
      : 'once=false：该演出可重复触发，不受 playedCutscenes 影响。';
  } else if (status === 'skipped-played') {
    onceNote = 'once=true 且已播放过：运行时会跳过该演出。';
  } else if (status === 'manual-only') {
    onceNote = '当前仅有手动触发器；通过对话 playCutscene 或调试钩子手动播放。';
  } else if (status === 'no-triggers') {
    onceNote = '当前没有配置任何触发器；仅能手动播放。';
  } else if (
    status === 'not-triggered' &&
    items.some((item) => item.trigger.type !== 'manual' && item.stateMet)
  ) {
    onceNote =
      '部分触发器当前状态已满足，但相对初始状态没有产生变化信号；运行时会等状态变化后才触发。';
  }

  return {
    status,
    signals,
    triggers: items,
    matchedTriggerIndexes,
    autoTriggered: matchedAuto,
    wouldTrigger,
    once,
    alreadyPlayed,
    skippedByOnce,
    ...(onceNote ? { onceNote } : {}),
  };
}

export function describeTriggerSignal(signal: CutsceneTriggerSignal): string {
  switch (signal.type) {
    case 'flag':
      return `旗帜 ${signal.flag} → ${signal.value ? 'true' : 'false'}`;
    case 'achievement':
      return `成就解锁 ${signal.achievementId}`;
    case 'enter-map':
      return `进入地图 ${signal.mapId}`;
    default:
      return '未知信号';
  }
}

export function triggerSimStatusLabel(result: CutsceneTriggerSimResult): string {
  switch (result.status) {
    case 'no-triggers':
      return '无触发器';
    case 'manual-only':
      return '仅手动触发';
    case 'triggered':
      return result.once ? '会触发（若未播放过）' : '会触发（可重复）';
    case 'skipped-played':
      return '已播放过，once 跳过';
    case 'not-triggered':
    default:
      return '未触发';
  }
}
