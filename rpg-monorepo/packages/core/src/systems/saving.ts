import type { GameState, SavePayload, SaveSummary, Settings } from '@sylvie/types';

import { DEFAULT_SETTINGS, SAVE_VERSION } from '../constants';
import { getCharacter } from '../data/characters';
import { getMapName } from '../data/maps';
import { QUESTS } from '../data/quests';

export function emptySummary(slot: number): SaveSummary {
  return {
    slot,
    exists: false,
    leaderName: '',
    leaderLevel: 0,
    locationName: '',
    partyNames: [],
    playtime: 0,
    savedAt: 0,
    mainQuestTitle: '',
  };
}

export function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

export function createSaveSummary(state: GameState, slot: number, savedAt: number): SaveSummary {
  const leader = state.party[0];
  const leaderDef = leader ? getCharacter(leader.id) : undefined;
  return {
    slot,
    exists: true,
    leaderName: leaderDef?.name ?? '旅行者',
    leaderLevel: leader?.level ?? 1,
    locationName: getMapName(state.currentMap),
    partyNames: state.party
      .map((member) => getCharacter(member.id)?.name)
      .filter((name): name is string => Boolean(name)),
    playtime: state.playtime,
    savedAt,
    mainQuestTitle: QUESTS.main_moon?.title ?? '月之泪',
  };
}

export function createSavePayload(state: GameState, slot: number, savedAt: number): SavePayload {
  const snapshot = cloneState(state);
  snapshot.updatedAt = savedAt;
  return {
    version: SAVE_VERSION,
    savedAt,
    state: snapshot,
    summary: createSaveSummary(snapshot, slot, savedAt),
  };
}

function normalizeSettings(input: unknown): Settings {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }
  const value = input as Partial<Settings>;
  return {
    textSpeed:
      value.textSpeed === 'slow' || value.textSpeed === 'fast' || value.textSpeed === 'normal'
        ? value.textSpeed
        : DEFAULT_SETTINGS.textSpeed,
    battleSpeed:
      value.battleSpeed === 'slow' || value.battleSpeed === 'fast' || value.battleSpeed === 'normal'
        ? value.battleSpeed
        : DEFAULT_SETTINGS.battleSpeed,
  };
}

/** 读取存档时做最低限度的结构校验与缺省补全 */
export function normalizeLoadedState(input: unknown): GameState | null {
  if (!input || typeof input !== 'object') {
    return null;
  }
  const state = input as Partial<GameState>;
  if (!Array.isArray(state.party) || state.party.length === 0) {
    return null;
  }
  if (typeof state.currentMap !== 'string' || !state.currentMap) {
    return null;
  }
  for (const member of state.party) {
    if (
      !member ||
      typeof member.id !== 'string' ||
      typeof member.level !== 'number' ||
      !member.equipment
    ) {
      return null;
    }
  }
  return {
    version: SAVE_VERSION,
    party: state.party,
    inventory: Array.isArray(state.inventory) ? state.inventory : [],
    gold: typeof state.gold === 'number' ? Math.max(0, Math.floor(state.gold)) : 0,
    flags: state.flags && typeof state.flags === 'object' ? state.flags : {},
    kills: state.kills && typeof state.kills === 'object' ? state.kills : {},
    quests: state.quests && typeof state.quests === 'object' ? state.quests : {},
    currentMap: state.currentMap,
    playerX: typeof state.playerX === 'number' ? state.playerX : 20,
    playerY: typeof state.playerY === 'number' ? state.playerY : 14,
    facing: state.facing === 'up' || state.facing === 'left' || state.facing === 'right' ? state.facing : 'down',
    playtime: typeof state.playtime === 'number' ? Math.max(0, state.playtime) : 0,
    settings: normalizeSettings(state.settings),
    createdAt: typeof state.createdAt === 'number' ? state.createdAt : Date.now(),
    updatedAt: typeof state.updatedAt === 'number' ? state.updatedAt : Date.now(),
  };
}

export function parseSavePayload(raw: string): SavePayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SavePayload>;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    if (typeof parsed.version !== 'number' || parsed.version > SAVE_VERSION) {
      return null;
    }
    const state = normalizeLoadedState(parsed.state);
    if (!state) {
      return null;
    }
    const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now();
    const slot = typeof parsed.summary?.slot === 'number' ? parsed.summary.slot : 0;
    return {
      version: SAVE_VERSION,
      savedAt,
      state,
      summary: createSaveSummary(state, slot, savedAt),
    };
  } catch {
    return null;
  }
}

export function serializeSavePayload(payload: SavePayload): string {
  return JSON.stringify(payload);
}
