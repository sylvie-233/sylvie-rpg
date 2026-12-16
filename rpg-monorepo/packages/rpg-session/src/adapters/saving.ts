import type {
  EquipmentSet,
  GameState,
  PartyMemberState,
  RpgContentPack,
  SavePayload,
  SaveSummary,
  Settings,
} from '@sylvie/types';
import { normalizeCompanionState } from '@sylvie/rpg-companion';
import { createSaveMigrator, emptySaveSummary, SaveService } from '@sylvie/rpg-save';
import type { SaveCodec, SaveMigration, SaveStorage } from '@sylvie/rpg-save';
import { normalizeGameTime, normalizeWeatherState } from '@sylvie/rpg-world';

import { DEFAULT_SETTINGS, SAVE_SLOTS } from '../constants';
import { normalizeVisitedMaps, normalizeWorldObjects } from '../world-actions';

export function emptySummary(slot: number): SaveSummary {
  return emptySaveSummary(slot);
}

export function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

export function createSaveSummary(
  content: RpgContentPack,
  state: GameState,
  slot: number,
  savedAt: number,
): SaveSummary {
  const leader = state.party[0];
  const leaderDef = leader ? content.characters[leader.id] : undefined;
  const mainQuest = content.rules.mainQuestId
    ? content.quests[content.rules.mainQuestId]
    : undefined;
  return {
    slot,
    exists: true,
    leaderName: leaderDef?.name ?? '旅行者',
    leaderLevel: leader?.level ?? 1,
    locationName: content.maps[state.currentMap]?.name ?? state.currentMap,
    partyNames: state.party
      .map((member) => content.characters[member.id]?.name)
      .filter((name): name is string => Boolean(name)),
    playtime: state.playtime,
    savedAt,
    mainQuestTitle: mainQuest?.title ?? '',
  };
}

function clampVolume(value: number): number {
  return Math.max(0, Math.min(1, value));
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
    muted: Boolean(value.muted),
    masterVolume:
      typeof value.masterVolume === 'number'
        ? clampVolume(value.masterVolume)
        : DEFAULT_SETTINGS.masterVolume,
    bgmVolume:
      typeof value.bgmVolume === 'number'
        ? clampVolume(value.bgmVolume)
        : DEFAULT_SETTINGS.bgmVolume,
    sfxVolume:
      typeof value.sfxVolume === 'number'
        ? clampVolume(value.sfxVolume)
        : DEFAULT_SETTINGS.sfxVolume,
    voiceVolume:
      typeof value.voiceVolume === 'number'
        ? clampVolume(value.voiceVolume)
        : DEFAULT_SETTINGS.voiceVolume,
    uiScale:
      value.uiScale === 'small' || value.uiScale === 'large' || value.uiScale === 'normal'
        ? value.uiScale
        : DEFAULT_SETTINGS.uiScale,
    reducedMotion:
      typeof value.reducedMotion === 'boolean'
        ? value.reducedMotion
        : DEFAULT_SETTINGS.reducedMotion,
    highContrast:
      typeof value.highContrast === 'boolean'
        ? value.highContrast
        : DEFAULT_SETTINGS.highContrast,
    difficultyId:
      typeof value.difficultyId === 'string'
        ? value.difficultyId
        : DEFAULT_SETTINGS.difficultyId,
    localeId:
      typeof value.localeId === 'string'
        ? value.localeId
        : DEFAULT_SETTINGS.localeId,
  };
}

/** 读取存档时做结构校验与缺省补全（成就/图鉴等新字段兼容旧档） */
export function normalizeLoadedState(
  content: RpgContentPack,
  input: unknown,
): GameState | null {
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
  const map = content.maps[state.currentMap];
  if (!map) {
    return null;
  }
  const clampTile = (value: unknown, max: number): number => {
    const numeric =
      typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 1;
    return Math.min(Math.max(0, numeric), Math.max(0, max - 1));
  };
  const isValidMember = (member: unknown): member is PartyMemberState => {
    if (!member || typeof member !== 'object') {
      return false;
    }
    const value = member as Partial<PartyMemberState>;
    return typeof value.id === 'string' && typeof value.level === 'number';
  };
  const normalizeMember = (member: PartyMemberState): PartyMemberState => {
    const equipment = (member.equipment ?? {}) as Partial<EquipmentSet>;
    const rawTree = member.skillTree as
      | { points?: unknown; ranks?: unknown }
      | undefined;
    const ranks: Record<string, number> = {};
    if (rawTree?.ranks && typeof rawTree.ranks === 'object') {
      for (const [nodeId, rank] of Object.entries(rawTree.ranks)) {
        if (typeof rank === 'number' && Number.isFinite(rank) && rank > 0) {
          ranks[nodeId] = Math.floor(rank);
        }
      }
    }
    const hasTree = Boolean(content.skillTrees?.[member.id]);
    const level = Math.min(
      content.rules.maxLevel,
      Math.max(1, Math.floor(Number.isFinite(member.level) ? member.level : 1)),
    );
    const defaultPoints =
      (content.rules.skillTree?.initialPoints ?? 0) +
      Math.max(0, level - 1) * (content.rules.skillTree?.pointsPerLevel ?? 0);
    const skillTree = hasTree
      ? {
          points: Math.max(
            0,
            Math.floor(
              typeof rawTree?.points === 'number' && Number.isFinite(rawTree.points)
                ? rawTree.points
                : defaultPoints,
            ),
          ),
          ranks,
        }
      : undefined;
    const statuses = Array.isArray(member.statuses)
      ? member.statuses
          .filter(
            (status) =>
              status &&
              typeof status.id === 'string' &&
              Number.isFinite(status.remaining) &&
              Number.isFinite(status.appliedRound),
          )
          .map((status) => ({
            id: status.id,
            remaining: Math.max(1, Math.floor(status.remaining)),
            appliedRound: Math.max(0, Math.floor(status.appliedRound)),
          }))
      : [];
    return {
      ...member,
      level,
      exp: Math.max(0, Math.floor(Number.isFinite(member.exp) ? member.exp : 0)),
      hp: Math.max(0, Math.floor(Number.isFinite(member.hp) ? member.hp : 1)),
      mp: Math.max(0, Math.floor(Number.isFinite(member.mp) ? member.mp : 0)),
      row: member.row === 'back' ? 'back' : 'front',
      equipment: {
        weapon: equipment.weapon ?? null,
        armor: equipment.armor ?? null,
        accessory: equipment.accessory ?? null,
      },
      ...(skillTree ? { skillTree } : { skillTree: undefined }),
      ...(statuses.length > 0 ? { statuses } : { statuses: undefined }),
    };
  };
  if (!state.party.some(isValidMember)) {
    return null;
  }
  const party = state.party.filter(isValidMember).map(normalizeMember);
  const reserve = Array.isArray(state.reserve)
    ? state.reserve.filter(isValidMember).map(normalizeMember)
    : [];
  const puzzles: GameState['puzzles'] = {};
  if (state.puzzles && typeof state.puzzles === 'object') {
    for (const [puzzleId, value] of Object.entries(state.puzzles)) {
      if (!value || typeof value !== 'object') {
        continue;
      }
      const switches: Record<string, boolean> = {};
      const rawSwitches = (value as { switches?: unknown }).switches;
      if (rawSwitches && typeof rawSwitches === 'object') {
        for (const [switchId, active] of Object.entries(
          rawSwitches as Record<string, unknown>,
        )) {
          switches[switchId] = Boolean(active);
        }
      }
      puzzles[puzzleId] = {
        switches,
        solved: Boolean((value as { solved?: unknown }).solved),
      };
    }
  }
  const affinity: Record<string, number> = {};
  if (state.affinity && typeof state.affinity === 'object') {
    for (const [memberId, value] of Object.entries(state.affinity)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        affinity[memberId] = Math.max(0, Math.min(999, Math.round(value)));
      }
    }
  }
  const inventory = Array.isArray(state.inventory)
    ? state.inventory
        .filter(
          (entry) =>
            entry &&
            typeof entry === 'object' &&
            typeof entry.itemId === 'string' &&
            typeof entry.count === 'number',
        )
        .map((entry) => ({
          itemId: entry.itemId,
          count: Math.max(1, Math.floor(entry.count)),
        }))
    : [];
  const playedCutscenes: GameState['playedCutscenes'] = {};
  if (state.playedCutscenes && typeof state.playedCutscenes === 'object') {
    for (const [cutsceneId, value] of Object.entries(state.playedCutscenes)) {
      if (!cutsceneId.trim()) {
        continue;
      }
      const playedAt =
        value && typeof value === 'object' &&
        typeof (value as { playedAt?: unknown }).playedAt === 'number' &&
        Number.isFinite((value as { playedAt: number }).playedAt)
          ? Math.max(0, Math.floor((value as { playedAt: number }).playedAt))
          : 0;
      playedCutscenes[cutsceneId] = { playedAt };
    }
  }
  const visitedMaps = normalizeVisitedMaps(state.visitedMaps);
  if (typeof state.currentMap === 'string' && state.currentMap) {
    visitedMaps[state.currentMap] = true;
  }
  return {
    version: content.rules.saveVersion,
    party,
    reserve,
    inventory,
    gold: typeof state.gold === 'number' ? Math.max(0, Math.floor(state.gold)) : 0,
    flags: state.flags && typeof state.flags === 'object' ? state.flags : {},
    kills: state.kills && typeof state.kills === 'object' ? state.kills : {},
    quests: state.quests && typeof state.quests === 'object' ? state.quests : {},
    affinity,
    custom:
      state.custom && typeof state.custom === 'object' ? state.custom : {},
    achievements:
      state.achievements && typeof state.achievements === 'object' ? state.achievements : {},
    playedCutscenes,
    bestiary: state.bestiary && typeof state.bestiary === 'object' ? state.bestiary : {},
    shopStocks:
      state.shopStocks && typeof state.shopStocks === 'object' ? state.shopStocks : {},
    puzzles,
    companions: normalizeCompanionState(state.companions),
    worldObjects: normalizeWorldObjects(state.worldObjects),
    visitedMaps,
    currentMap: state.currentMap,
    playerX: clampTile(state.playerX, map.width),
    playerY: clampTile(state.playerY, map.height),
    facing:
      state.facing === 'up' || state.facing === 'left' || state.facing === 'right'
        ? state.facing
        : 'down',
    time: normalizeGameTime(state.time, content.rules.time),
    weather: normalizeWeatherState(state.weather, content.rules.weather),
    playtime: typeof state.playtime === 'number' ? Math.max(0, state.playtime) : 0,
    settings: normalizeSettings(state.settings),
    createdAt: typeof state.createdAt === 'number' ? state.createdAt : Date.now(),
    updatedAt: typeof state.updatedAt === 'number' ? state.updatedAt : Date.now(),
  };
}

export interface SaveCodecOptions {
  /** 旧存档版本迁移；按 from 升序单步覆盖到 saveVersion */
  migrations?: SaveMigration[];
}

/** 内容包 + 通用 SaveService 的编解码器 */
export function createSaveCodec(
  content: RpgContentPack,
  options: SaveCodecOptions = {},
): SaveCodec<GameState> {
  const migrations = options.migrations ?? [];
  const migrator =
    migrations.length > 0
      ? createSaveMigrator(content.rules.saveVersion, migrations)
      : null;
  return {
    version: content.rules.saveVersion,
    validate: (input) => normalizeLoadedState(content, input),
    summarize: (state, slot, savedAt) =>
      createSaveSummary(content, state, slot, savedAt),
    ...(migrator
      ? { migrate: (state: unknown, fromVersion: number) => migrator.migrate(state, fromVersion).state }
      : {}),
  };
}

/** 给桥接层使用的通用存档服务（槽位 0 自动 + 1-3 手动） */
export function createGameSaveService(
  content: RpgContentPack,
  storage: SaveStorage,
  now?: () => number,
  options: SaveCodecOptions = {},
): SaveService<GameState> {
  return new SaveService<GameState>({
    storage,
    slots: SAVE_SLOTS,
    codec: createSaveCodec(content, options),
    now,
  });
}

export function createSavePayload(
  content: RpgContentPack,
  state: GameState,
  slot: number,
  savedAt: number,
): SavePayload {
  const snapshot = cloneState(state);
  snapshot.updatedAt = savedAt;
  return {
    version: content.rules.saveVersion,
    savedAt,
    state: snapshot,
    summary: createSaveSummary(content, snapshot, slot, savedAt),
  };
}

export function parseSavePayload(
  content: RpgContentPack,
  raw: string,
  options: SaveCodecOptions = {},
): SavePayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SavePayload>;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    if (
      typeof parsed.version !== 'number' ||
      parsed.version > content.rules.saveVersion
    ) {
      return null;
    }
    let input: unknown = parsed.state;
    if (options.migrations && options.migrations.length > 0 && parsed.version < content.rules.saveVersion) {
      input = createSaveMigrator(content.rules.saveVersion, options.migrations).migrate(
        input,
        parsed.version,
      ).state;
    }
    const state = normalizeLoadedState(content, input);
    if (!state) {
      return null;
    }
    const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now();
    const slot = typeof parsed.summary?.slot === 'number' ? parsed.summary.slot : 0;
    return {
      version: content.rules.saveVersion,
      savedAt,
      state,
      summary: createSaveSummary(content, state, slot, savedAt),
    };
  } catch {
    return null;
  }
}

export function serializeSavePayload(payload: SavePayload): string {
  return JSON.stringify(payload);
}
