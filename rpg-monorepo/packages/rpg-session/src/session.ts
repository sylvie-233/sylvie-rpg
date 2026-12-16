import type {
  AudioGroup,
  BattleAction,
  BattleEvent,
  CustomScreenView,
  CutsceneDef,
  CutsceneView,
  DialogueCondition,
  DialogueDef,
  DialogueNodeDef,
  EndingView,
  EquipmentSlot,
  GameEffect,
  GameEvent,
  GameState,
  InteractionTarget,
  MenuTab,
  MiniGameDef,
  MiniGameResult,
  MiniGameView,
  NotificationView,
  PartyMemberState,
  PartyRow,
  RpgContentPack,
  SaveSummary,
  Settings,
  UiMode,
  UiState,
} from '@sylvie/types';

import {
  addAffinity,
  addToParty,
  markEnemySeen,
  promotePartyLeader,
  swapPartyMembers,
  unlockAchievements,
} from '@sylvie/rpg-progression';
import {
  advanceGameTime,
  advanceWeatherState,
  createGameTime,
  describeActiveHours,
  isActiveHoursOpen,
  createWeatherState,
  normalizeGameTime,
  normalizeTimeConfig,
  normalizeWeatherState,
  weatherDef,
  weatherEncounterMultiplier as weatherMultiplier,
} from '@sylvie/rpg-world';
import type { NormalizedTimeOfDayConfig } from '@sylvie/rpg-world';
import { tickActiveStatuses } from '@sylvie/rpg-status';
import { createPuzzleState, togglePuzzleSwitch } from '@sylvie/rpg-puzzle';
import { createRng, pickWeighted } from '@sylvie/rpg-random';
import {
  advanceQuest as advanceQuestProgress,
  completeQuest as completeQuestProgress,
  DialogueRunner,
  startQuest as startQuestProgress,
} from '@sylvie/rpg-narrative';
import { applyEnhancement, checkEnhancement } from '@sylvie/rpg-items';
import {
  collectTriggeredCutscenes,
  diffCutsceneSignals,
} from '@sylvie/rpg-cutscene';
import type { CutsceneTriggerState } from '@sylvie/rpg-cutscene';
import { DEFAULT_SETTINGS } from './constants';
import { buildEndingView, buildUiSnapshot } from './snapshot';
import {
  activeCompanionDef,
  addCompanionAffection,
  canUseCompanionFieldSkill,
  companionFieldCooldown,
  isCompanionUnlocked,
  markCompanionFieldSkillUsed,
} from '@sylvie/rpg-companion';
import type { CompanionUnlockContext } from '@sylvie/rpg-companion';

import { createNewGamePlusState } from './new-game-plus';
import { isFastTravelUnlocked } from './world-map';
import {
  isWorldObjectReady,
  markWorldObjectUsed,
  normalizeVisitedMaps,
  normalizeWorldObjects,
} from './world-actions';
import { buyFromShop, ensureShopStock, sellToShop } from './shop-actions';
import {
  craftFromRecipe,
  craftingContext,
  equipFieldItem,
  respecMemberSkill,
  unlockMemberSkill,
  useFieldItem as applyFieldItem,
  useQuickItem as applyQuickItem,
} from './menu-actions';
import { BattleSystem } from './adapters/battle';
import {
  addItem,
  countItem,
  hasItem,
  removeItem,
} from './adapters/inventory';
import {
  addExpToMember,
  createPartyMember,
  fullHealMember,
  memberStats,
} from './adapters/stats';

interface ShopRuntime {
  id: string;
  name: string;
}

interface ActiveCutscene {
  id: string;
  def: CutsceneDef;
  stepIndex: number;
  returnMode: UiMode;
}

interface QueuedCutscene {
  id: string;
  manual: boolean;
}

interface FieldBattleContext {
  objectId: string;
  encounterId: string;
  ambush?: 'party' | 'enemy';
  respawnMinutes: number;
}

function cutsceneTriggerState(state: GameState): CutsceneTriggerState {
  // 必须复制快照：state.flags / state.achievements 会被后续效果原地修改，
  // 若保存引用会导致触发差异永远为空。
  return {
    flags: { ...state.flags },
    achievements: { ...state.achievements },
    mapId: state.currentMap,
  };
}

function normalizePlayedCutscenes(
  raw: unknown,
): Record<string, { playedAt: number }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, { playedAt: number }> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!id.trim()) {
      continue;
    }
    const playedAt =
      value && typeof value === 'object' &&
      typeof (value as { playedAt?: unknown }).playedAt === 'number' &&
      Number.isFinite((value as { playedAt: number }).playedAt)
        ? Math.max(0, Math.floor((value as { playedAt: number }).playedAt))
        : 0;
    result[id] = { playedAt };
  }
  return result;
}

export interface RpgSessionOptions {
  now?: () => number;
  settings?: Settings;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * RPG 主状态机（与渲染框架无关）。
 *
 * 负责探索、对话、任务、商店、战斗与结局的状态流转；
 * Phaser 场景通过桥接层调用本类的方法，React 通过快照渲染 UI。
 */
export class RpgSession {
  private state: GameState | null = null;
  private mode: UiMode = 'title';
  private menuTab: MenuTab = 'inventory';
  private readonly content: RpgContentPack;
  private readonly dialogueRunner: DialogueRunner;
  private battleSystem: BattleSystem | null = null;
  private shop: ShopRuntime | null = null;
  private ending: EndingView | null = null;
  private notification: NotificationView | null = null;
  private notificationSeq = 1;
  private gameEvents: GameEvent[] = [];
  private battleEvents: BattleEvent[] = [];
  private activeCutscene: ActiveCutscene | null = null;
  private activeMiniGame: MiniGameDef | null = null;
  private pendingMiniGameId: string | null = null;
  private activeCustomScreen: CustomScreenView | null = null;
  private pendingCustomScreen: CustomScreenView | null = null;
  private activeFieldBattle: FieldBattleContext | null = null;
  private cutsceneQueue: QueuedCutscene[] = [];
  private cutsceneBaseline: CutsceneTriggerState | null = null;
  private globalSettings: Settings;
  private mapDirty = false;
  private readonly now: () => number;
  private readonly timeConfig: NormalizedTimeOfDayConfig;

  constructor(content: RpgContentPack, options: RpgSessionOptions = {}) {
    this.content = content;
    this.now = options.now ?? Date.now;
    this.timeConfig = normalizeTimeConfig(content.rules.time);
    this.globalSettings = { ...DEFAULT_SETTINGS, ...options.settings };
    this.dialogueRunner = new DialogueRunner({
      checkCondition: (condition) => this.checkCondition(condition),
      applyEffects: (effects) => this.applyEffects(effects),
      canContinue: () => this.mode === 'dialogue',
    });
  }

  // ------------------------------------------------------------------
  // 生命周期
  // ------------------------------------------------------------------

  newGame(): void {
    const now = this.now();
    const party: PartyMemberState[] = [];
    for (const entry of this.content.initial.party) {
      const member = createPartyMember(this.content, entry.characterId, entry.level);
      if (member) {
        party.push(member);
      }
    }
    if (party.length === 0) {
      return;
    }
    const quests: GameState['quests'] = {};
    for (const questId of this.content.initial.quests) {
      if (this.content.quests[questId]) {
        quests[questId] = { status: 'active', stage: 0 };
      }
    }
    const state: GameState = {
      version: this.content.rules.saveVersion,
      party,
      reserve: [],
      inventory: [],
      gold: this.content.initial.gold,
      flags: { ...this.content.initial.flags },
      kills: {},
      quests,
      affinity: {},
      custom: {},
      puzzles: {},
      companions: {},
      achievements: {},
      playedCutscenes: {},
      bestiary: {},
      shopStocks: {},
      worldObjects: {},
      visitedMaps: { [this.content.initial.mapId]: true },
      currentMap: this.content.initial.mapId,
      playerX: 1,
      playerY: 1,
      facing: 'down',
      time: createGameTime(this.timeConfig),
      weather:
        createWeatherState(
          this.content.rules.weather,
          createRng((now ^ hashString(this.content.initial.mapId)) >>> 0),
        ) ?? undefined,
      playtime: 0,
      settings: { ...this.globalSettings },
      createdAt: now,
      updatedAt: now,
    };
    for (const entry of this.content.initial.inventory) {
      addItem(state, this.content, entry.itemId, entry.count);
    }
    for (const member of party) {
      this.addEquipmentToInventory(state, member.id);
    }

    this.state = state;
    this.globalSettings = { ...state.settings };
    this.mode = 'explore';
    this.activeCutscene = null;
    this.activeMiniGame = null;
    this.pendingMiniGameId = null;
    this.activeCustomScreen = null;
    this.pendingCustomScreen = null;
    this.cutsceneQueue = [];
    this.cutsceneBaseline = null;
    this.dialogueRunner.end();
    this.battleSystem = null;
    this.activeFieldBattle = null;
    this.shop = null;
    this.ending = null;
    this.mapDirty = false;
    this.pushGameEvent({
      type: 'enter-world',
      mapId: this.content.initial.mapId,
      spawn: this.content.initial.spawn,
    });
    this.notify(this.content.initial.intro ?? '旅程开始了。', 'info');
  }

  /** 继承当前冒险的等级、装备、背包、金币、成就与图鉴，从初始地图开始二周目 */
  newGamePlus(): void {
    if (!this.state) {
      return;
    }
    const now = this.now();
    this.state = createNewGamePlusState(this.content, this.state, now);
    this.globalSettings = { ...this.state.settings };
    this.mode = 'explore';
    this.activeCutscene = null;
    this.activeMiniGame = null;
    this.pendingMiniGameId = null;
    this.activeCustomScreen = null;
    this.pendingCustomScreen = null;
    this.cutsceneQueue = [];
    this.cutsceneBaseline = cutsceneTriggerState(this.state);
    this.dialogueRunner.end();
    this.battleSystem = null;
    this.activeFieldBattle = null;
    this.shop = null;
    this.ending = null;
    this.mapDirty = false;
    this.pushGameEvent({
      type: 'enter-world',
      mapId: this.content.initial.mapId,
      spawn: this.content.initial.spawn,
    });
    this.notify('继承了上一次冒险的力量，二周目开始。', 'success');
  }

  loadState(state: GameState): void {
    state.time = normalizeGameTime(state.time, this.timeConfig);
    state.reserve = Array.isArray(state.reserve) ? state.reserve : [];
    state.custom =
      state.custom && typeof state.custom === 'object' ? state.custom : {};
    state.playedCutscenes = normalizePlayedCutscenes(state.playedCutscenes);
    state.worldObjects = normalizeWorldObjects(state.worldObjects);
    state.visitedMaps = normalizeVisitedMaps(state.visitedMaps);
    state.visitedMaps[state.currentMap] = true;
    state.weather = normalizeWeatherState(
      state.weather,
      this.content.rules.weather,
      createRng((this.now() ^ hashString(state.currentMap)) >>> 0),
    );
    this.state = state;
    this.globalSettings = { ...state.settings };
    this.mode = 'explore';
    this.activeCutscene = null;
    this.activeMiniGame = null;
    this.pendingMiniGameId = null;
    this.activeCustomScreen = null;
    this.pendingCustomScreen = null;
    this.cutsceneQueue = [];
    this.cutsceneBaseline = cutsceneTriggerState(state);
    this.dialogueRunner.end();
    this.battleSystem = null;
    this.activeFieldBattle = null;
    this.shop = null;
    this.ending = null;
    this.notification = null;
    this.mapDirty = false;
    this.pushGameEvent({ type: 'enter-world', mapId: state.currentMap });
    this.notify('读取存档成功。', 'success');
  }

  returnToTitle(): void {
    if (this.state) {
      this.globalSettings = { ...this.state.settings };
    }
    this.state = null;
    this.mode = 'title';
    this.activeCutscene = null;
    this.activeMiniGame = null;
    this.pendingMiniGameId = null;
    this.activeCustomScreen = null;
    this.pendingCustomScreen = null;
    this.cutsceneQueue = [];
    this.cutsceneBaseline = null;
    this.dialogueRunner.end();
    this.battleSystem = null;
    this.activeFieldBattle = null;
    this.shop = null;
    this.ending = null;
    this.notification = null;
    this.pushGameEvent({ type: 'title' });
  }

  tickPlaytime(seconds: number): void {
    if (!this.state || this.mode === 'title' || seconds <= 0) {
      return;
    }
    this.state.playtime += seconds;
  }

  /** 推进世界时间；供脚本、休息、场景或事件调用。 */
  advanceTime(minutes: number): void {
    if (!this.state || this.mode === 'title' || minutes <= 0) {
      return;
    }
    this.state.time = advanceGameTime(this.state.time, minutes);
    this.advanceWeather(minutes);
    this.tickFieldStatuses();
    this.state.updatedAt = this.now();
  }

  private fieldRound(): number {
    return this.state
      ? this.state.time.day * 1440 + this.state.time.minuteOfDay
      : 0;
  }

  /** 场景时间推进时结算中毒/再生等持续状态；不会把角色打到 0 HP 以下。 */
  private tickFieldStatuses(): void {
    if (!this.state) {
      return;
    }
    const registry = this.content.statusEffects ?? {};
    const round = this.fieldRound();
    for (const member of [...this.state.party, ...this.state.reserve]) {
      const statuses = member.statuses;
      if (!statuses || statuses.length === 0) {
        continue;
      }
      const stats = memberStats(this.content, member);
      const result = tickActiveStatuses(statuses, registry, round, stats.maxHp);
      member.statuses = result.statuses.length > 0 ? result.statuses : undefined;
      if (result.totalDamage > 0 || result.totalHeal > 0) {
        member.hp = Math.max(
          1,
          Math.min(
            stats.maxHp,
            member.hp - result.totalDamage + result.totalHeal,
          ),
        );
      }
    }
  }

  private clearFieldStatuses(members: PartyMemberState[]): void {
    for (const member of members) {
      member.statuses = undefined;
    }
  }

  /** 当前天气对遇敌率的倍率；未启用天气或无效定义时为 1。 */
  getWeatherEncounterMultiplier(): number {
    const rules = this.content.rules.weather;
    const state = this.state?.weather;
    if (!rules || !state) {
      return 1;
    }
    return weatherMultiplier(weatherDef(rules, state.id));
  }

  private advanceWeather(minutes: number): void {
    if (!this.state) {
      return;
    }
    const rules = this.content.rules.weather;
    if (!rules) {
      return;
    }
    const previousId = this.state.weather?.id;
    const seed =
      ((this.state.time.day * 1440 +
        this.state.time.minuteOfDay +
        Math.floor(this.state.playtime)) ^
        hashString(`${this.state.currentMap}:${previousId ?? 'none'}`)) >>>
      0;
    const next = advanceWeatherState(
      this.state.weather,
      rules,
      minutes,
      createRng(seed),
    );
    if (!next) {
      return;
    }
    this.state.weather = next;
    if (previousId && next.id !== previousId) {
      const def = weatherDef(rules, next.id);
      if (def) {
        this.notify(`天气转为「${def.name}」。`, 'info');
      }
    }
  }

  setPosition(
    x: number,
    y: number,
    facing: GameState['facing'],
    advanceTime = true,
  ): void {
    if (!this.state) {
      return;
    }
    const moved = this.state.playerX !== x || this.state.playerY !== y;
    this.state.playerX = x;
    this.state.playerY = y;
    this.state.facing = facing;
    if (
      moved &&
      advanceTime &&
      this.mode === 'explore' &&
      this.timeConfig.minutesPerStep > 0
    ) {
      this.advanceTime(this.timeConfig.minutesPerStep);
    }
  }

  travel(mapId: string): void {
    if (!this.state) {
      return;
    }
    this.state.currentMap = mapId;
    this.state.visitedMaps = {
      ...(this.state.visitedMaps ?? {}),
      [mapId]: true,
    };
    this.mode = 'explore';
    this.dialogueRunner.end();
    this.shop = null;
    this.mapDirty = true;
  }

  /** 快速旅行到已激活传送石的地图（菜单/探索中可用） */
  fastTravel(mapId: string): boolean {
    if (!this.state) {
      return false;
    }
    if (this.mode !== 'explore' && this.mode !== 'menu') {
      return false;
    }
    const meta = this.content.maps[mapId];
    if (!meta || !meta.fastTravel) {
      this.notify('该地点没有可用的传送点。', 'warning');
      return false;
    }
    if (mapId === this.state.currentMap) {
      this.notify('已经身处该地点。', 'info');
      return false;
    }
    if (!isFastTravelUnlocked(this.content, this.state, mapId)) {
      this.notify('尚未激活该地点的传送石。', 'warning');
      return false;
    }
    this.state.currentMap = mapId;
    this.state.visitedMaps = {
      ...(this.state.visitedMaps ?? {}),
      [mapId]: true,
    };
    this.state.playerX = 1;
    this.state.playerY = 1;
    this.state.updatedAt = this.now();
    this.mode = 'explore';
    this.dialogueRunner.end();
    this.shop = null;
    this.mapDirty = true;
    this.pushGameEvent({
      type: 'enter-world',
      mapId,
      spawn: meta.fastTravel.spawn,
    });
    this.notify(`已传送至「${meta.name}」。`, 'success');
    return true;
  }

  markMapEntered(): boolean {
    if (this.state) {
      this.state.visitedMaps = {
        ...(this.state.visitedMaps ?? {}),
        [this.state.currentMap]: true,
      };
    }
    const dirty = this.mapDirty;
    this.mapDirty = false;
    return dirty;
  }

  /** 调试钩子：直接切换到指定地图与出生点（自动化冒烟测试用） */
  debugWarp(mapId: string, spawn: string): void {
    if (!this.state) {
      return;
    }
    this.state.currentMap = mapId;
    this.state.visitedMaps = {
      ...(this.state.visitedMaps ?? {}),
      [mapId]: true,
    };
    this.mode = 'explore';
    this.dialogueRunner.end();
    this.pushGameEvent({ type: 'enter-world', mapId, spawn });
  }

  debugGiveItem(itemId: string, count = 1): void {
    if (!this.state || !this.content.items[itemId]) {
      return;
    }
    const amount = Math.max(1, Math.min(99, Math.floor(count)));
    addItem(this.state, this.content, itemId, amount);
    this.state.updatedAt = this.now();
    this.notify(`获得「${this.content.items[itemId]?.name ?? itemId}」×${amount}。`, 'success');
  }

  debugSetGold(amount: number): void {
    if (!this.state) {
      return;
    }
    this.state.gold = Math.max(0, Math.floor(amount));
    this.state.updatedAt = this.now();
    this.notify(`金币设为 ${this.state.gold}。`, 'info');
  }

  debugSetLevel(memberId: string, level: number): void {
    if (!this.state) {
      return;
    }
    const member = [...this.state.party, ...this.state.reserve].find(
      (entry) => entry.id === memberId,
    );
    if (!member) {
      return;
    }
    const nextLevel = Math.max(
      1,
      Math.min(this.content.rules.maxLevel, Math.floor(level)),
    );
    member.level = nextLevel;
    member.exp = 0;
    const stats = memberStats(this.content, member);
    member.hp = stats.maxHp;
    member.mp = stats.maxMp;
    this.state.updatedAt = this.now();
    this.notify(`成员等级设为 Lv.${nextLevel}。`, 'info');
  }

  debugSetFlag(flag: string, value = true): void {
    if (!this.state || !flag.trim()) {
      return;
    }
    this.state.flags[flag.trim()] = value;
    this.state.updatedAt = this.now();
    this.notify(`旗帜 ${flag.trim()} = ${value ? 'true' : 'false'}。`, 'info');
  }

  /** 写入自定义成就条件键；供游戏逻辑扩展成就触发条件（旧存档缺省自动补全） */
  setCustomKey(key: string, value = true): void {
    if (!this.state || !key.trim()) {
      return;
    }
    this.state.custom = { ...(this.state.custom ?? {}), [key.trim()]: value };
    this.state.updatedAt = this.now();
  }

  debugHealParty(): void {
    if (!this.state) {
      return;
    }
    for (const member of [...this.state.party, ...this.state.reserve]) {
      fullHealMember(this.content, member);
    }
    this.clearFieldStatuses([...this.state.party, ...this.state.reserve]);
    this.state.updatedAt = this.now();
    this.notify('队伍已完全恢复。', 'success');
  }

  debugToggleEncounters(): void {
    if (!this.state) {
      return;
    }
    const disabled = !this.state.flags.debug_no_encounters;
    this.state.flags.debug_no_encounters = disabled;
    this.state.updatedAt = this.now();
    this.notify(disabled ? '已关闭随机遇敌。' : '已开启随机遇敌。', 'info');
  }

  /** 调试钩子：直接进入结局画面（自动化冒烟测试用） */
  debugTriggerEnding(): void {
    if (!this.state) {
      return;
    }
    this.mode = 'ending';
    this.ending = buildEndingView(this.content, this.state);
    this.dialogueRunner.end();
  }

  // ------------------------------------------------------------------
  // 世界交互
  // ------------------------------------------------------------------

  interact(target: InteractionTarget): void {
    if (this.mode !== 'explore' || !this.state) {
      return;
    }
    switch (target.kind) {
      case 'npc':
        this.startDialogue(target.dialogueId);
        return;
      case 'chest':
        this.openChest(target.objectId, target.itemId, target.count);
        return;
      case 'sign':
        this.startMessage('告示牌', target.text);
        return;
      case 'savepoint':
        for (const member of this.state.party) {
          fullHealMember(this.content, member);
        }
        this.clearFieldStatuses(this.state.party);
        this.mode = 'menu';
        this.menuTab = 'save';
        this.notify('存档点：队伍恢复了体力。', 'success');
        return;
      case 'spring':
        for (const member of this.state.party) {
          fullHealMember(this.content, member);
        }
        this.clearFieldStatuses(this.state.party);
        this.startMessage('回复之泉', '清澈的泉水映着月光。\n队伍完全恢复了。');
        return;
      case 'minigame':
        this.startMiniGame(target.minigameId);
        return;
      case 'gather':
      case 'breakable':
        this.collectWorldObject(target);
        return;
      case 'waystone':
        this.activateWaystone(target);
        return;
      case 'secret':
        this.discoverSecret(target);
        return;
      case 'areaTrigger':
        this.triggerArea(target);
        return;
    }
  }

  /** 世界对象当前是否处于可交互状态（采集冷却、明雷敌人刷新等） */
  isWorldObjectAvailable(objectId: string): boolean {
    if (!this.state) {
      return true;
    }
    return isWorldObjectReady(this.state, objectId);
  }

  private matchesWeather(required: string[] | undefined): boolean {
    if (!required || required.length === 0) return true;
    const current = this.state?.weather?.id;
    return Boolean(current && required.includes(current));
  }

  private collectWorldObject(
    target: Extract<InteractionTarget, { kind: 'gather' | 'breakable' }>,
  ): void {
    if (!this.state) return;
    const verb = target.kind === 'gather' ? '采集' : '破坏';
    const title = target.name ?? (target.kind === 'gather' ? '采集点' : '可破坏物');
    if (target.requiresFlag && !this.state.flags[target.requiresFlag]) {
      this.startMessage(title, '现在似乎还无法采集。');
      return;
    }
    if (!this.matchesWeather(target.requiresWeather)) {
      this.startMessage(title, '天气不合适，暂时无法采集。');
      return;
    }
    if (!isWorldObjectReady(this.state, target.objectId)) {
      this.startMessage(title, '这里已经被采集过了，过段时间再来吧。');
      return;
    }
    const item = this.content.items[target.itemId];
    if (!item) {
      this.startMessage(title, '这里似乎什么都没有。');
      return;
    }
    const count = Math.max(1, Math.min(99, Math.floor(target.count)));
    addItem(this.state, this.content, item.id, count);
    markWorldObjectUsed(this.state, target.objectId, target.respawnMinutes ?? 0);
    this.state.updatedAt = this.now();
    const respawn = Math.max(0, Math.floor(target.respawnMinutes ?? 0));
    this.startMessage(
      title,
      `${verb}了「${item.name}」×${count}！${
        respawn > 0 ? '\n（一段时间后会重新出现）' : ''
      }`,
    );
  }

  private activateWaystone(
    target: Extract<InteractionTarget, { kind: 'waystone' }>,
  ): void {
    if (!this.state) return;
    const name = target.name ?? '传送石';
    if (target.requiresFlag && !this.state.flags[target.requiresFlag]) {
      this.startMessage(name, '传送石静静伫立着，还没有任何反应。');
      return;
    }
    const flag = `waystone:${this.state.currentMap}`;
    if (this.state.flags[flag]) {
      this.startMessage(name, '传送石散发着柔和的光芒。\n已记录此处的传送坐标。');
      return;
    }
    this.state.flags[flag] = true;
    this.state.updatedAt = this.now();
    this.notify(`已激活${name}，可以在地图上快速旅行至此。`, 'success');
    this.startMessage(name, '传送石亮起微光，与此地的联系已建立。');
  }

  private discoverSecret(
    target: Extract<InteractionTarget, { kind: 'secret' }>,
  ): void {
    if (!this.state) return;
    const name = target.name ?? '隐藏之处';
    if (target.requiresFlag && !this.state.flags[target.requiresFlag]) {
      this.startMessage(name, '这里似乎隐藏着什么，但还无法发现。');
      return;
    }
    if (!this.matchesWeather(target.requiresWeather)) {
      this.startMessage(name, '这里的机关似乎与当前天气共鸣。');
      return;
    }
    const flag = target.flag?.trim() || `secret:${target.objectId}`;
    const newlyFound = !this.state.flags[flag];
    if (!newlyFound) {
      this.startMessage(name, target.text?.trim() || '这里已经被探索过了。');
      return;
    }
    this.state.flags[flag] = true;
    const gained: string[] = [];
    if (target.itemId) {
      const item = this.content.items[target.itemId];
      const count = Math.max(1, Math.min(99, Math.floor(target.count ?? 1)));
      if (item) {
        addItem(this.state, this.content, target.itemId, count);
        gained.push(`「${item.name}」×${count}`);
      }
    }
    this.state.updatedAt = this.now();
    const text = [target.text?.trim() || '似乎发现了什么。', ...(gained.length ? [`获得${gained.join('、')}！`] : [])].join('\n');
    this.startMessage(name, text);
  }

  private triggerArea(
    target: Extract<InteractionTarget, { kind: 'areaTrigger' }>,
  ): void {
    if (!this.state) return;
    if (target.requiresFlag && !this.state.flags[target.requiresFlag]) return;
    if (!this.matchesWeather(target.requiresWeather)) return;
    const onceFlag = `area:${target.objectId}`;
    const once = target.once !== false;
    if (once && this.state.flags[onceFlag]) return;
    if (once) {
      this.state.flags[onceFlag] = true;
    }
    if (target.flag) {
      this.state.flags[target.flag] = true;
    }
    this.state.updatedAt = this.now();
    if (target.encounterId) {
      this.startBattle(target.encounterId);
      return;
    }
    if (target.cutsceneId) {
      this.playCutscene(target.cutsceneId);
      return;
    }
    if (target.text) {
      this.startMessage('事件', target.text);
      return;
    }
    if (target.flag) {
      this.notify('触发了区域事件。', 'info');
    }
  }

  // ------------------------------------------------------------------
  // 小游戏
  // ------------------------------------------------------------------

  /** 开始指定小游戏；需要旗帜或消耗时先检查并扣除。 */
  startMiniGame(miniGameId: string): boolean {
    if (!this.state) {
      return false;
    }
    if (
      this.mode !== 'explore' &&
      this.mode !== 'dialogue' &&
      this.mode !== 'cutscene'
    ) {
      return false;
    }
    const def = this.content.miniGames?.[miniGameId];
    if (!def) {
      this.notify('小游戏不存在。', 'warning');
      return false;
    }
    if (def.requiresFlag && !this.state.flags[def.requiresFlag]) {
      this.notify('现在还不能开始这个小游戏。', 'warning');
      return false;
    }
    const costGold = Math.max(0, Math.floor(def.cost?.gold ?? 0));
    const costItemId = def.cost?.itemId;
    const costCount = Math.max(1, Math.floor(def.cost?.count ?? 1));
    if (costGold > 0 && this.state.gold < costGold) {
      this.notify('金币不足。', 'warning');
      return false;
    }
    if (costItemId && !removeItem(this.state, costItemId, costCount)) {
      this.notify('所需道具不足。', 'warning');
      return false;
    }
    if (costGold > 0) {
      this.state.gold -= costGold;
    }
    this.activeMiniGame = def;
    this.mode = 'minigame';
    this.dialogueRunner.end();
    this.state.updatedAt = this.now();
    return true;
  }

  /** 结束当前小游戏并结算奖励（物品、金币与可选旗帜）。 */
  finishMiniGame(result: MiniGameResult): void {
    if (!this.state || !this.activeMiniGame || this.mode !== 'minigame') {
      return;
    }
    const def = this.activeMiniGame;
    const gained: string[] = [];
    for (const reward of result.rewards ?? []) {
      const item = this.content.items[reward.itemId];
      const count = Math.floor(reward.count);
      if (!item || !Number.isFinite(count) || count <= 0) {
        continue;
      }
      addItem(this.state, this.content, item.id, count);
      gained.push(`「${item.name}」×${count}`);
    }
    const gold = Math.floor(result.gold ?? 0);
    if (Number.isFinite(gold) && gold > 0) {
      this.state.gold += gold;
      gained.push(`金币 +${gold}`);
    }
    if (result.flags) {
      for (const [flag, value] of Object.entries(result.flags)) {
        this.state.flags[flag] = value !== false;
      }
    }
    this.activeMiniGame = null;
    this.pendingMiniGameId = null;
    this.mode = 'explore';
    this.dialogueRunner.end();
    this.state.updatedAt = this.now();
    if (gained.length > 0) {
      this.notify(
        `${def.name}结束：获得${gained.join('、')}。`,
        result.outcome === 'abandoned' ? 'info' : 'success',
      );
    } else {
      this.notify(`${def.name}结束，没有获得奖励。`, 'info');
    }
  }

  /** 打开一个由游戏 UI 层注册的自定义界面；可从探索/对话/演出效果触发 */
  openCustomScreen(screenId: string, payload?: Record<string, unknown>): boolean {
    if (!this.state) {
      return false;
    }
    const id = screenId.trim();
    if (!id) {
      this.notify('自定义界面 ID 不能为空。', 'warning');
      return false;
    }
    if (
      this.mode !== 'explore' &&
      this.mode !== 'dialogue' &&
      this.mode !== 'cutscene'
    ) {
      return false;
    }
    this.activeCustomScreen = {
      id,
      ...(payload && typeof payload === 'object' ? { payload: { ...payload } } : {}),
    };
    this.mode = 'custom';
    this.dialogueRunner.end();
    this.state.updatedAt = this.now();
    return true;
  }

  /** 关闭当前自定义界面，返回探索模式 */
  closeCustomScreen(): void {
    if (this.mode !== 'custom') {
      return;
    }
    this.activeCustomScreen = null;
    this.pendingCustomScreen = null;
    this.mode = 'explore';
    this.dialogueRunner.end();
    if (this.state) {
      this.state.updatedAt = this.now();
    }
  }

  getCustomScreenView(): CustomScreenView | null {
    if (this.mode !== 'custom' || !this.activeCustomScreen) {
      return null;
    }
    return {
      id: this.activeCustomScreen.id,
      ...(this.activeCustomScreen.payload
        ? { payload: { ...this.activeCustomScreen.payload } }
        : {}),
    };
  }

  getMiniGameView(): MiniGameView | null {
    const def = this.activeMiniGame;
    if (!def || this.mode !== 'minigame' || !this.state) {
      return null;
    }
    const itemIds = new Set<string>();
    const collect = (value: unknown): void => {
      if (typeof value === 'string') {
        if (this.content.items[value]) {
          itemIds.add(value);
        }
        return;
      }
      if (Array.isArray(value)) {
        for (const entry of value) {
          collect(entry);
        }
        return;
      }
      if (value && typeof value === 'object') {
        for (const entry of Object.values(value as Record<string, unknown>)) {
          collect(entry);
        }
      }
    };
    collect(def.config);
    const items: MiniGameView['items'] = {};
    for (const id of itemIds) {
      const item = this.content.items[id];
      if (item) {
        items[id] = item;
      }
    }
    return {
      id: def.id,
      name: def.name,
      ...(def.description ? { description: def.description } : {}),
      kind: def.kind,
      config: def.config,
      items,
      flags: { ...this.state.flags },
    };
  }

  private openChest(objectId: string, itemId: string, count: number): void {
    if (!this.state) {
      return;
    }
    const flag = `chest:${objectId}`;
    if (this.state.flags[flag]) {
      this.startMessage('宝箱', '宝箱已经空了。');
      return;
    }
    const item = this.content.items[itemId];
    if (!item) {
      this.startMessage('宝箱', '宝箱里似乎有什么东西，但已经损坏了。');
      return;
    }
    addItem(this.state, this.content, itemId, count);
    this.state.flags[flag] = true;
    this.startMessage('宝箱', `获得了「${item.name}」×${count}！`);
  }

  // ------------------------------------------------------------------
  // 对话
  // ------------------------------------------------------------------

  startDialogue(dialogueId: string): void {
    const def = this.getDialogue(dialogueId);
    if (!def) {
      this.startMessage('……', '（对方没有回应。）');
      return;
    }
    const previousMode = this.mode;
    this.mode = 'dialogue';
    if (!this.dialogueRunner.start(def)) {
      if (this.mode === 'dialogue') {
        this.mode = previousMode;
      }
      return;
    }
  }

  showMessage(speaker: string, text: string): void {
    if (!this.state) {
      return;
    }
    this.startMessage(speaker, text);
  }

  private startMessage(speaker: string, text: string): void {
    const node: DialogueNodeDef = { speaker, portrait: null, text };
    const def: DialogueDef = {
      id: '__message',
      entry: 'line',
      speaker,
      portrait: null,
      nodes: { line: node },
    };
    this.dialogueRunner.start(def);
    this.mode = 'dialogue';
  }

  advanceDialogue(): void {
    if (this.mode !== 'dialogue') {
      return;
    }
    this.dialogueRunner.advance();
    if (!this.dialogueRunner.active && this.mode === 'dialogue') {
      this.mode = 'explore';
    }
  }

  chooseDialogue(choiceIndex: number): void {
    if (this.mode !== 'dialogue') {
      return;
    }
    this.dialogueRunner.choose(choiceIndex);
    if (!this.dialogueRunner.active && this.mode === 'dialogue') {
      this.mode = 'explore';
    }
  }

  // ------------------------------------------------------------------
  // 剧情演出（Cutscene）
  // ------------------------------------------------------------------

  /**
   * 对比上次检查后的状态变化，自动排队并启动命中的剧情演出。
   * 由宿主在每次状态变化后的刷新周期调用（桥接层 rebuild 中调用）。
   */
  pollCutsceneTriggers(): string[] {
    if (!this.state) {
      return [];
    }
    const next = cutsceneTriggerState(this.state);
    const signals = diffCutsceneSignals(this.cutsceneBaseline, next);
    this.cutsceneBaseline = next;
    if (Object.keys(this.content.cutscenes ?? {}).length === 0) {
      return [];
    }
    const triggered = collectTriggeredCutscenes(
      this.content.cutscenes,
      signals,
      this.state.playedCutscenes ?? {},
    );
    const queued: string[] = [];
    for (const id of triggered) {
      if (
        this.activeCutscene?.id === id ||
        this.cutsceneQueue.some((entry) => entry.id === id)
      ) {
        continue;
      }
      this.cutsceneQueue.push({ id, manual: false });
      queued.push(id);
    }
    this.startNextCutsceneIfAllowed();
    return queued;
  }

  /** 手动/调试触发指定剧情演出；可直接触发已播放过的一次性演出 */
  playCutscene(cutsceneId: string): boolean {
    if (!this.state) {
      return false;
    }
    const def = this.content.cutscenes?.[cutsceneId];
    if (!def || def.steps.length === 0) {
      return false;
    }
    if (
      this.activeCutscene?.id === cutsceneId ||
      this.cutsceneQueue.some((entry) => entry.id === cutsceneId)
    ) {
      return true;
    }
    this.cutsceneQueue.push({ id: cutsceneId, manual: true });
    this.startNextCutsceneIfAllowed();
    return this.activeCutscene?.id === cutsceneId || this.cutsceneQueue.length > 0;
  }

  /** 推进当前剧情演出到下一步；最后一步后结束并恢复之前的模式 */
  advanceCutscene(): void {
    const active = this.activeCutscene;
    if (!active) {
      return;
    }
    const nextIndex = active.stepIndex + 1;
    if (nextIndex >= active.def.steps.length) {
      this.finishCutscene();
      return;
    }
    active.stepIndex = nextIndex;
    this.applyCutsceneEffects(active.def.steps[nextIndex]?.effects);
  }

  /** 跳过当前剧情演出；仍会顺序应用剩余步骤的状态效果 */
  skipCutscene(): void {
    const active = this.activeCutscene;
    if (!active || !this.canSkipActiveCutscene()) {
      return;
    }
    for (let index = active.stepIndex + 1; index < active.def.steps.length; index += 1) {
      this.applyCutsceneEffects(active.def.steps[index]?.effects);
    }
    this.finishCutscene();
  }

  getCutsceneView(): CutsceneView | null {
    const active = this.activeCutscene;
    if (!active) {
      return null;
    }
    const step = active.def.steps[active.stepIndex];
    if (!step) {
      return null;
    }
    return {
      id: active.id,
      ...(active.def.title ? { title: active.def.title } : {}),
      step,
      stepIndex: active.stepIndex,
      totalSteps: active.def.steps.length,
      skippable: this.canSkipActiveCutscene(),
    };
  }

  private canSkipActiveCutscene(): boolean {
    const active = this.activeCutscene;
    if (!active || active.def.skippable === false) {
      return false;
    }
    const step = active.def.steps[active.stepIndex];
    return step?.skippable !== false;
  }

  /** 加入队列但不立即开始，等待当前动作/对话完成后由 pollCutsceneTriggers 启动 */
  private queueCutsceneRequest(cutsceneId: string): void {
    if (!this.state) {
      return;
    }
    const def = this.content.cutscenes?.[cutsceneId];
    if (!def || def.steps.length === 0) {
      return;
    }
    if (
      this.activeCutscene?.id === cutsceneId ||
      this.cutsceneQueue.some((entry) => entry.id === cutsceneId)
    ) {
      return;
    }
    this.cutsceneQueue.push({ id: cutsceneId, manual: false });
  }

  private startNextCutsceneIfAllowed(): boolean {
    if (!this.state || this.activeCutscene) {
      return false;
    }
    if (this.mode !== 'explore' && this.mode !== 'dialogue') {
      return false;
    }
    while (this.cutsceneQueue.length > 0) {
      const next = this.cutsceneQueue.shift();
      if (!next) {
        continue;
      }
      const def = this.content.cutscenes?.[next.id];
      if (!def || def.steps.length === 0) {
        continue;
      }
      if (
        !next.manual &&
        def.once !== false &&
        Boolean(this.state.playedCutscenes?.[next.id])
      ) {
        continue;
      }
      if (this.startCutsceneInternal(next.id, def)) {
        return true;
      }
    }
    return false;
  }

  private startCutsceneInternal(id: string, def: CutsceneDef): boolean {
    if (!this.state) {
      return false;
    }
    const returnMode = this.mode;
    this.activeCutscene = { id, def, stepIndex: 0, returnMode };
    this.mode = 'cutscene';
    this.state.playedCutscenes = {
      ...(this.state.playedCutscenes ?? {}),
      [id]: { playedAt: this.now() },
    };
    this.state.updatedAt = this.now();
    this.applyCutsceneEffects(def.steps[0]?.effects);
    return true;
  }

  private applyCutsceneEffects(effects: GameEffect[] | undefined): void {
    const active = this.activeCutscene;
    if (!active || !effects || effects.length === 0) {
      return;
    }
    this.mode = 'cutscene';
    this.applyEffects(effects);
    if (this.mode !== 'cutscene') {
      // 步骤效果切换了战斗/商店/结局/传送等目标模式：记录为演出结束后的恢复模式
      active.returnMode = this.mode;
      this.mode = 'cutscene';
    }
  }

  private finishCutscene(): void {
    const active = this.activeCutscene;
    if (!active) {
      return;
    }
    const resumeMode = active.returnMode === 'cutscene' ? 'explore' : active.returnMode;
    this.activeCutscene = null;
    this.mode = resumeMode;
    if (this.cutsceneQueue.length > 0 && this.startNextCutsceneIfAllowed()) {
      return;
    }
    this.mode = resumeMode;
  }

  private getDialogue(id: string): DialogueDef | undefined {
    return this.content.dialogues[id];
  }

  private checkCondition(condition: DialogueCondition): boolean {
    if (!this.state) {
      return false;
    }
    if (condition.flag && !this.state.flags[condition.flag]) {
      return false;
    }
    if (condition.notFlag && this.state.flags[condition.notFlag]) {
      return false;
    }
    if (condition.itemId) {
      const need = condition.minItem ?? 1;
      if (countItem(this.state, condition.itemId) < need) {
        return false;
      }
    }
    if (condition.questId) {
      const progress = this.state.quests[condition.questId];
      if (!progress) {
        return false;
      }
      if (condition.questStatus && progress.status !== condition.questStatus) {
        return false;
      }
      if (condition.questStage !== undefined && progress.stage !== condition.questStage) {
        return false;
      }
    }
    if (condition.minGold !== undefined && this.state.gold < condition.minGold) {
      return false;
    }
    if (condition.killEnemyId) {
      const kills = this.state.kills[condition.killEnemyId] ?? 0;
      if (kills < (condition.minKills ?? 1)) {
        return false;
      }
    }
    if (condition.affinityMemberId) {
      const value = this.state.affinity?.[condition.affinityMemberId] ?? 0;
      if (value < (condition.minAffinity ?? 1)) {
        return false;
      }
    }
    // anyOf 为空数组或非数组时按无额外约束处理；非空时至少一个子条件成立（子条件递归判断）
    if (
      Array.isArray(condition.anyOf) &&
      condition.anyOf.length > 0 &&
      !condition.anyOf.some((child) =>
        child && typeof child === 'object' ? this.checkCondition(child) : false,
      )
    ) {
      return false;
    }
    return true;
  }

  // ------------------------------------------------------------------
  // 剧情效果
  // ------------------------------------------------------------------

  private applyEffects(effects: GameEffect[]): void {
    if (!this.state) {
      return;
    }
    for (const effect of effects) {
      switch (effect.type) {
        case 'giveItem':
          addItem(this.state, this.content, effect.itemId, effect.count);
          break;
        case 'takeItem':
          if (!removeItem(this.state, effect.itemId, effect.count)) {
            this.notify('所需道具不足。', 'warning');
          }
          break;
        case 'giveGold':
          this.state.gold += effect.amount;
          break;
        case 'takeGold':
          if (this.state.gold < effect.amount) {
            this.notify('金币不足。', 'warning');
          } else {
            this.state.gold -= effect.amount;
          }
          break;
        case 'healParty':
          for (const member of this.state.party) {
            fullHealMember(this.content, member);
          }
          this.clearFieldStatuses(this.state.party);
          this.notify('队伍完全恢复了。', 'success');
          break;
        case 'joinParty':
          this.joinParty(effect.memberId);
          break;
        case 'startQuest':
          this.startQuest(effect.questId);
          break;
        case 'advanceQuest':
          this.advanceQuest(effect.questId);
          break;
        case 'completeQuest':
          this.completeQuest(effect.questId);
          break;
        case 'setFlag':
          this.state.flags[effect.flag] = effect.value ?? true;
          break;
        case 'startBattle':
          this.startBattle(effect.encounterId);
          return;
        case 'openShop':
          this.openShopById(effect.shopId);
          return;
        case 'rest':
          this.restAtInn(effect.cost);
          break;
        case 'warp':
          this.state.currentMap = effect.mapId;
          this.state.visitedMaps = {
            ...(this.state.visitedMaps ?? {}),
            [effect.mapId]: true,
          };
          this.mode = 'explore';
          this.dialogueRunner.end();
          this.pushGameEvent({ type: 'enter-world', mapId: effect.mapId, spawn: effect.spawn });
          return;
        case 'ending':
          this.mode = 'ending';
          this.ending = buildEndingView(this.content, this.state);
          this.dialogueRunner.end();
          return;
        case 'affinity': {
          this.state.affinity = addAffinity(
            this.state.affinity,
            effect.memberId,
            effect.amount,
          );
          if (effect.amount > 0) {
            const name =
              this.content.characters[effect.memberId]?.name ?? effect.memberId;
            this.notify(`与${name}的羁绊加深了。`, 'success');
          }
          break;
        }
        case 'puzzleSwitch': {
          const def = this.content.puzzles?.[effect.puzzleId];
          if (!def) {
            break;
          }
          const current =
            this.state.puzzles?.[def.id] ?? createPuzzleState(def);
          const result = togglePuzzleSwitch(def, current, effect.switchId);
          if (!result.valid) {
            break;
          }
          this.state.puzzles = {
            ...(this.state.puzzles ?? {}),
            [def.id]: result.state,
          };
          if (result.justSolved) {
            this.state.flags[def.solvedFlag] = true;
            for (const item of def.rewards?.items ?? []) {
              addItem(this.state, this.content, item.itemId, item.count);
            }
            if (def.rewards?.gold) {
              this.state.gold += Math.max(0, def.rewards.gold);
            }
            this.notify(def.solvedText ?? `${def.name}的机关解开了。`, 'success');
          } else {
            const label =
              def.switches.find((entry) => entry.id === effect.switchId)?.label ??
              effect.switchId;
            const active = result.state.switches[effect.switchId];
            this.notify(`${label}之符文${active ? '亮起' : '熄灭'}。`, 'info');
          }
          break;
        }
        case 'playCutscene':
          this.queueCutsceneRequest(effect.cutsceneId);
          break;
        case 'startMiniGame':
          if (this.mode === 'battle') {
            // 战斗胜利效果在战斗结算过程中执行，待战斗结束回到探索后再开启小游戏
            this.pendingMiniGameId = effect.miniGameId;
            return;
          }
          if (this.startMiniGame(effect.miniGameId)) {
            return;
          }
          break;
        case 'openCustomScreen':
          if (this.mode === 'battle') {
            this.pendingCustomScreen = {
              id: effect.screenId,
              ...(effect.payload ? { payload: { ...effect.payload } } : {}),
            };
            return;
          }
          if (this.openCustomScreen(effect.screenId, effect.payload)) {
            return;
          }
          break;
        case 'notify':
          this.notify(effect.text, 'info');
          break;
      }
    }
  }

  private joinParty(memberId: string): void {
    if (!this.state) {
      return;
    }
    if (
      this.state.party.some((member) => member.id === memberId) ||
      this.state.reserve.some((member) => member.id === memberId)
    ) {
      return;
    }
    const leaderLevel = this.state.party[0]?.level ?? 1;
    const rule = this.content.rules.joinRules?.[memberId];
    const minLevel = rule?.minLevel ?? 1;
    const levelOffset = rule?.levelOffset ?? -1;
    const joinLevel = Math.max(minLevel, leaderLevel + levelOffset);
    const member = createPartyMember(this.content, memberId, joinLevel);
    if (!member) {
      return;
    }
    const added = addToParty(
      { active: this.state.party, reserve: this.state.reserve },
      member,
      {
        maxActive: this.content.rules.maxParty,
        maxReserve: this.content.rules.maxReserve ?? 0,
      },
    );
    if (!added.placement) {
      return;
    }
    this.state.party = added.roster.active;
    this.state.reserve = added.roster.reserve;
    this.state.affinity ??= {};
    this.state.affinity[memberId] ??= 0;
    this.addEquipmentToInventory(this.state, member.id);
    this.state.flags[`joined_${memberId}`] = true;
    const name = this.content.characters[memberId]?.name ?? memberId;
    this.notify(
      added.placement === 'active'
        ? `${name} 加入了队伍！`
        : `${name} 加入了后备队伍。`,
      'success',
    );
  }

  /** 出战/后备成员互换；在菜单与探索状态可用。 */
  swapPartyMember(activeId: string, reserveId: string): void {
    if (!this.state || (this.mode !== 'explore' && this.mode !== 'menu')) {
      return;
    }
    const result = swapPartyMembers(
      { active: this.state.party, reserve: this.state.reserve },
      activeId,
      reserveId,
    );
    if (!result.swapped) {
      return;
    }
    this.state.party = result.roster.active;
    this.state.reserve = result.roster.reserve;
    this.state.updatedAt = this.now();
    const activeName =
      this.content.characters[activeId]?.name ?? activeId;
    const reserveName =
      this.content.characters[reserveId]?.name ?? reserveId;
    this.notify(`${reserveName} 出战，${activeName} 进入后备。`, 'info');
  }

  /** 选择同行伙伴；必须已解锁。 */
  setActiveCompanion(companionId: string): void {
    if (!this.state || (this.mode !== 'explore' && this.mode !== 'menu')) {
      return;
    }
    const def = this.content.companions?.[companionId];
    if (!def) {
      return;
    }
    if (!isCompanionUnlocked(def, this.companionContext())) {
      this.notify(`${def.name} 尚未加入队伍。`, 'warning');
      return;
    }
    if (this.state.companions?.activeId === companionId) {
      return;
    }
    this.state.companions = { ...(this.state.companions ?? {}), activeId: companionId };
    this.state.updatedAt = this.now();
    this.notify(`${def.name} 开始与你同行。`, 'success');
  }

  /** 用伙伴偏好的物品喂食，提升好感。 */
  feedCompanion(companionId: string): void {
    if (!this.state || (this.mode !== 'explore' && this.mode !== 'menu')) {
      return;
    }
    const def = this.content.companions?.[companionId];
    if (!def) {
      return;
    }
    if (!isCompanionUnlocked(def, this.companionContext())) {
      this.notify(`${def.name} 尚未加入队伍。`, 'warning');
      return;
    }
    if (!def.favoriteItemId) {
      this.notify(`${def.name} 没有偏好的食物。`, 'warning');
      return;
    }
    const item = this.content.items[def.favoriteItemId];
    if (countItem(this.state, def.favoriteItemId) <= 0) {
      this.notify(`需要「${item?.name ?? def.favoriteItemId}」才能喂食。`, 'warning');
      return;
    }
    if (!removeItem(this.state, def.favoriteItemId, 1)) {
      return;
    }
    this.state.companions = addCompanionAffection(
      this.state.companions,
      companionId,
      10,
    );
    this.state.updatedAt = this.now();
    this.notify(`${def.name} 的好感提升了。`, 'success');
  }

  /** 使用当前同行伙伴的场景主动技能。 */
  useCompanionSkill(): void {
    if (!this.state || (this.mode !== 'explore' && this.mode !== 'menu')) {
      return;
    }
    const companion = activeCompanionDef(
      this.content.companions,
      this.state.companions,
      this.companionContext(),
    );
    if (!companion?.fieldSkill) {
      this.notify('当前伙伴没有可用的主动技能。', 'warning');
      return;
    }
    const day = this.state.time.day;
    if (!canUseCompanionFieldSkill(companion, this.state.companions, day)) {
      const cooldown = companionFieldCooldown(companion, this.state.companions, day);
      this.notify(`「${companion.fieldSkill.name}」还需 ${cooldown} 天冷却。`, 'warning');
      return;
    }
    if (companion.fieldSkill.type === 'heal') {
      for (const member of this.state.party) {
        if (member.hp <= 0) {
          continue;
        }
        const stats = memberStats(this.content, member);
        member.hp = Math.min(
          stats.maxHp,
          member.hp + Math.round(stats.maxHp * companion.fieldSkill.healRatio),
        );
      }
    }
    this.state.companions = markCompanionFieldSkillUsed(
      this.state.companions,
      companion.id,
      day,
    );
    this.state.updatedAt = this.now();
    this.notify(`${companion.name} 使用了「${companion.fieldSkill.name}」。`, 'success');
  }

  private companionContext(): CompanionUnlockContext {
    const state = this.state;
    return {
      hasFlag: (flag) => Boolean(state?.flags[flag]),
      isQuestCompleted: (questId) => state?.quests[questId]?.status === 'completed',
      countItem: (itemId) => (state ? countItem(state, itemId) : 0),
    };
  }

  /** 切换出战成员的前排/后排站位。 */
  setPartyRow(memberId: string, row: PartyRow): void {
    if (!this.state || (this.mode !== 'explore' && this.mode !== 'menu')) {
      return;
    }
    const member = this.state.party.find((entry) => entry.id === memberId);
    if (!member || member.row === row) {
      return;
    }
    member.row = row;
    this.state.updatedAt = this.now();
    const name = this.content.characters[memberId]?.name ?? memberId;
    this.notify(`${name} 移动到${row === 'back' ? '后排' : '前排'}。`, 'info');
  }

  /** 将出战成员移到队伍首位，成为队长。 */
  setPartyLeader(memberId: string): void {
    if (!this.state || (this.mode !== 'explore' && this.mode !== 'menu')) {
      return;
    }
    const result = promotePartyLeader(
      { active: this.state.party, reserve: this.state.reserve },
      memberId,
    );
    if (!result.promoted) {
      return;
    }
    this.state.party = result.roster.active;
    this.state.reserve = result.roster.reserve;
    this.state.updatedAt = this.now();
    const name = this.content.characters[memberId]?.name ?? memberId;
    this.notify(`${name} 成为了队长。`, 'info');
  }

  private addEquipmentToInventory(state: GameState, memberId: string): void {
    const character = this.content.characters[memberId];
    if (!character) {
      return;
    }
    const ids = [
      character.initialEquipment.weapon,
      character.initialEquipment.armor,
      character.initialEquipment.accessory,
    ].filter((id): id is string => Boolean(id));
    for (const itemId of ids) {
      addItem(state, this.content, itemId, 1);
    }
  }

  private startQuest(questId: string): void {
    if (!this.state || !this.content.quests[questId]) {
      return;
    }
    if (!startQuestProgress(this.state.quests, questId)) {
      return;
    }
    this.notify(`接受任务：「${this.content.quests[questId]?.title ?? questId}」`, 'info');
  }

  private advanceQuest(questId: string): void {
    if (!this.state) {
      return;
    }
    const def = this.content.quests[questId];
    if (!def) {
      return;
    }
    const change = advanceQuestProgress(this.state.quests, questId, def);
    if (change === 'completed') {
      this.rewardQuest(questId);
      return;
    }
    if (change === 'advanced') {
      const progress = this.state.quests[questId];
      const objective = progress ? def.stages[progress.stage]?.objective ?? '' : '';
      this.notify(`任务更新：「${def.title}」${objective}`, 'info');
    }
  }

  private completeQuest(questId: string): void {
    if (!this.state) {
      return;
    }
    const def = this.content.quests[questId];
    if (!def) {
      return;
    }
    if (!completeQuestProgress(this.state.quests, questId, def)) {
      return;
    }
    this.rewardQuest(questId);
  }

  private rewardQuest(questId: string): void {
    if (!this.state) {
      return;
    }
    const def = this.content.quests[questId];
    const progress = this.state.quests[questId];
    if (!def || !progress || progress.status !== 'completed') {
      return;
    }
    const flag = `quest_completed:${questId}`;
    if (this.state.flags[flag]) {
      return;
    }
    this.state.flags[flag] = true;
    this.notify(`完成任务：「${def.title}」`, 'success');

    const rewards = def.rewards;
    if (!rewards) {
      return;
    }
    if (rewards.gold) {
      this.state.gold += rewards.gold;
      this.notify(`获得 ${rewards.gold} 金币。`, 'success');
    }
    for (const reward of rewards.items ?? []) {
      addItem(this.state, this.content, reward.itemId, reward.count);
      const item = this.content.items[reward.itemId];
      if (item) {
        this.notify(`获得「${item.name}」×${reward.count}。`, 'success');
      }
    }
    if (rewards.exp) {
      for (const member of this.state.party) {
        const result = addExpToMember(this.content, member, rewards.exp);
        for (const level of result.levels) {
          const name = this.content.characters[member.id]?.name ?? member.id;
          this.notify(`${name} 升到了 Lv.${level}！`, 'success');
        }
      }
    }
  }

  private restAtInn(cost: number): void {
    if (!this.state) {
      return;
    }
    if (this.state.gold < cost) {
      this.notify('金币不足，无法住宿。', 'warning');
      return;
    }
    this.state.gold -= cost;
    for (const member of this.state.party) {
      fullHealMember(this.content, member);
    }
    this.clearFieldStatuses(this.state.party);
    this.advanceTime(8 * 60);
    this.notify('好好休息了一晚，队伍完全恢复了。', 'success');
  }

  // ------------------------------------------------------------------
  // 菜单 / 道具 / 装备
  // ------------------------------------------------------------------

  openMenu(tab: MenuTab = 'inventory'): void {
    if (this.mode !== 'explore') {
      return;
    }
    this.mode = 'menu';
    this.menuTab = tab;
  }

  closeMenu(): void {
    if (this.mode === 'menu') {
      this.mode = 'explore';
    }
  }

  useFieldItem(itemId: string, memberId: string): void {
    if (!this.state) {
      return;
    }
    applyFieldItem({
      content: this.content,
      state: this.state,
      itemId,
      memberId,
      notify: (text, tone) => this.notify(text, tone),
    });
  }

  /** 快捷栏使用道具：自动选择需要复活/回复的队友 */
  useQuickItem(itemId: string): void {
    if (!this.state) {
      return;
    }
    applyQuickItem({
      content: this.content,
      state: this.state,
      itemId,
      notify: (text, tone) => this.notify(text, tone),
    });
  }

  equipItem(memberId: string, slot: EquipmentSlot, itemId: string | null): void {
    if (!this.state) {
      return;
    }
    equipFieldItem({
      content: this.content,
      state: this.state,
      memberId,
      slot,
      itemId,
      notify: (text, tone) => this.notify(text, tone),
    });
  }

  unlockSkillNode(memberId: string, nodeId: string): void {
    if (!this.state) {
      return;
    }
    unlockMemberSkill({
      content: this.content,
      state: this.state,
      memberId,
      nodeId,
      notify: (text, tone) => this.notify(text, tone),
    });
  }

  respecSkillTree(memberId: string): void {
    if (!this.state) {
      return;
    }
    respecMemberSkill({
      content: this.content,
      state: this.state,
      memberId,
      notify: (text, tone) => this.notify(text, tone),
    });
  }

  /** 制作一个配方；材料/金币不足时不会产生副作用。 */
  craftItem(recipeId: string): void {
    if (!this.state) {
      return;
    }
    craftFromRecipe({
      content: this.content,
      state: this.state,
      recipeId,
      now: this.now(),
      notify: (text, tone) => this.notify(text, tone),
    });
  }

  /** 装备升级：消耗源装备、材料与金币，得到结果装备 */
  enhanceItem(enhancementId: string): void {
    if (!this.state) {
      return;
    }
    const def = this.content.enhancements?.[enhancementId];
    if (!def) {
      return;
    }
    const context = craftingContext(this.content, this.state);
    const check = checkEnhancement(def, context);
    if (!check.ok) {
      const message =
        check.failure === 'source'
          ? '缺少需要升级的装备。'
          : check.failure === 'materials'
            ? '材料不足，无法强化。'
            : '金币不足，无法强化。';
      this.notify(message, 'warning');
      return;
    }
    if (!applyEnhancement(def, context)) {
      this.notify('强化失败。', 'warning');
      return;
    }
    const source = this.content.items[def.sourceItemId];
    const result = this.content.items[def.resultItemId];
    this.state.updatedAt = this.now();
    this.notify(
      `将「${source?.name ?? def.sourceItemId}」强化为「${result?.name ?? def.resultItemId}」。`,
      'success',
    );
  }

  setTextSpeed(speed: Settings['textSpeed']): void {
    this.globalSettings.textSpeed = speed;
    if (this.state) {
      this.state.settings.textSpeed = speed;
    }
  }

  setBattleSpeed(speed: Settings['battleSpeed']): void {
    this.globalSettings.battleSpeed = speed;
    if (this.state) {
      this.state.settings.battleSpeed = speed;
    }
  }

  setUiScale(scale: Settings['uiScale']): void {
    this.globalSettings.uiScale = scale;
    if (this.state) {
      this.state.settings.uiScale = scale;
    }
  }

  setReducedMotion(enabled: boolean): void {
    this.globalSettings.reducedMotion = enabled;
    if (this.state) {
      this.state.settings.reducedMotion = enabled;
    }
  }

  setHighContrast(enabled: boolean): void {
    this.globalSettings.highContrast = enabled;
    if (this.state) {
      this.state.settings.highContrast = enabled;
    }
  }

  setDifficulty(difficultyId: string): void {
    if (!this.content.rules.difficulties?.[difficultyId]) {
      return;
    }
    this.globalSettings.difficultyId = difficultyId;
    if (this.state) {
      this.state.settings.difficultyId = difficultyId;
    }
  }

  setLocale(localeId: string): void {
    if (localeId && !this.content.locales?.some((locale) => locale.id === localeId)) {
      return;
    }
    this.globalSettings.localeId = localeId;
    if (this.state) {
      this.state.settings.localeId = localeId;
    }
  }

  setMuted(muted: boolean): void {
    this.globalSettings.muted = muted;
    if (this.state) {
      this.state.settings.muted = muted;
    }
  }

  setAudioVolume(group: AudioGroup, value: number): void {
    const volume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
    const key =
      group === 'master'
        ? 'masterVolume'
        : group === 'bgm'
          ? 'bgmVolume'
          : group === 'sfx'
            ? 'sfxVolume'
            : 'voiceVolume';
    this.globalSettings[key] = volume;
    if (this.state) {
      this.state.settings[key] = volume;
    }
  }

  // ------------------------------------------------------------------
  // 战斗
  // ------------------------------------------------------------------

  startRandomEncounter(mapId: string, seed?: number): boolean {
    if (!this.state || this.mode !== 'explore') {
      return false;
    }
    const meta = this.content.maps[mapId];
    if (!meta || meta.safe || meta.encounters.length === 0) {
      return false;
    }
    const battleSeed = seed ?? (this.now() ^ hashString(mapId)) >>> 0;
    const rng = createRng(battleSeed);
    const picked = pickWeighted(rng, meta.encounters, (entry) => entry.weight);
    if (!picked) {
      return false;
    }
    this.startBattle(picked.encounterId, battleSeed);
    return true;
  }

  startBattle(encounterId: string, seed?: number): void {
    this.beginBattle(encounterId, seed, null);
  }

  /**
   * 明雷敌人战斗入口：保存野外对象上下文与先手/偷袭标记，
   * 胜利后按 respawnMinutes 写入 worldObjects 冷却。
   */
  startFieldEncounter(
    objectId: string,
    encounterId: string,
    options: {
      ambush?: 'party' | 'enemy';
      seed?: number;
      respawnMinutes?: number;
    } = {},
  ): boolean {
    if (!this.state || this.mode !== 'explore') {
      return false;
    }
    if (!this.content.encounters[encounterId]) {
      return false;
    }
    if (!isWorldObjectReady(this.state, objectId)) {
      return false;
    }
    this.beginBattle(encounterId, options.seed, {
      objectId,
      encounterId,
      ambush: options.ambush,
      respawnMinutes: Math.max(0, Math.floor(options.respawnMinutes ?? 0)),
    });
    return this.battleSystem !== null && this.mode !== 'explore';
  }

  private beginBattle(
    encounterId: string,
    seed: number | undefined,
    fieldBattle: FieldBattleContext | null,
  ): void {
    if (!this.state) {
      return;
    }
    const encounter = this.content.encounters[encounterId];
    if (!encounter) {
      return;
    }
    for (const enemyId of encounter.enemies) {
      markEnemySeen(this.state.bestiary, enemyId, this.now());
    }
    const battleSeed = seed ?? ((this.now() ^ hashString(encounterId)) >>> 0);
    const weather = this.state.weather
      ? this.content.rules.weather?.weathers[this.state.weather.id]
      : undefined;
    const modifiers = { ...(weather?.battle ?? {}) };
    if (fieldBattle?.ambush) {
      modifiers.ambush = fieldBattle.ambush;
    }
    this.activeFieldBattle = fieldBattle;
    this.battleSystem = new BattleSystem({
      content: this.content,
      state: this.state,
      encounter,
      seed: battleSeed,
      applyEffects: (effects) => this.applyEffects(effects),
      notify: (text, tone) => this.notify(text, tone),
      modifiers: Object.keys(modifiers).length > 0 ? modifiers : undefined,
    });
    this.mode = 'battle';
    this.dialogueRunner.end();
    this.shop = null;
    this.menuTab = 'inventory';
    this.pushGameEvent({
      type: 'battle-start',
      encounterId,
      background: encounter.background,
      boss: Boolean(encounter.boss),
    });
    if (this.battleSystem.battle.phase === 'defeat') {
      this.mode = 'gameover';
    }
  }

  battleAction(action: BattleAction): void {
    if (!this.battleSystem || this.mode !== 'battle') {
      return;
    }
    const events = this.battleSystem.choose(action);
    this.battleEvents.push(...events);
    if (this.battleSystem.battle.phase === 'defeat') {
      this.mode = 'gameover';
      this.notify('队伍全灭……', 'warning');
    }
  }

  finishBattle(): {
    outcome: 'victory' | 'fled' | 'defeat';
    boss: boolean;
    fieldBattle?: { objectId: string; outcome: 'victory' | 'fled' };
  } | null {
    if (!this.battleSystem) {
      return null;
    }
    const boss = this.battleSystem.battle.boss;
    const phase = this.battleSystem.battle.phase;
    const fieldBattle = this.activeFieldBattle;
    if (phase === 'victory' || phase === 'fled') {
      const fieldRound = this.fieldRound();
      const battleStatuses = this.battleSystem.getPartyStatuses();
      for (const member of this.state?.party ?? []) {
        const statuses = battleStatuses[member.id];
        member.statuses =
          statuses && statuses.length > 0
            ? statuses.map((status) => ({ ...status, appliedRound: fieldRound }))
            : undefined;
      }
      this.battleSystem = null;
      this.activeFieldBattle = null;
      this.mode = 'explore';
      if (fieldBattle && phase === 'victory' && this.state) {
        markWorldObjectUsed(this.state, fieldBattle.objectId, fieldBattle.respawnMinutes);
        this.state.updatedAt = this.now();
      }
      this.pushGameEvent({ type: 'battle-end', outcome: phase });
      const pendingMiniGame = this.pendingMiniGameId;
      const pendingCustomScreen = this.pendingCustomScreen;
      this.pendingMiniGameId = null;
      this.pendingCustomScreen = null;
      if (pendingMiniGame) {
        this.startMiniGame(pendingMiniGame);
      } else if (pendingCustomScreen) {
        this.openCustomScreen(pendingCustomScreen.id, pendingCustomScreen.payload);
      }
      return {
        outcome: phase,
        boss,
        ...(fieldBattle ? { fieldBattle: { objectId: fieldBattle.objectId, outcome: phase } } : {}),
      };
    }
    if (phase === 'defeat') {
      this.mode = 'gameover';
      this.activeFieldBattle = null;
      return { outcome: 'defeat', boss };
    }
    return null;
  }

  // ------------------------------------------------------------------
  // 商店
  // ------------------------------------------------------------------

  openShopById(shopId: string): void {
    const shop = this.content.shops[shopId];
    if (!shop) {
      return;
    }
    if (this.state && shop.hours) {
      const minute = this.state.time.minuteOfDay;
      if (!isActiveHoursOpen(shop.hours, minute)) {
        this.notify(
          `${shop.name}已经打烊了（营业时间 ${describeActiveHours(shop.hours)}）。`,
          'warning',
        );
        return;
      }
    }
    if (this.state) {
      ensureShopStock(this.content, this.state, shop.id);
    }
    this.shop = { id: shop.id, name: shop.name };
    this.mode = 'shop';
    this.dialogueRunner.end();
  }

  closeShop(): void {
    if (this.mode !== 'shop') {
      return;
    }
    this.shop = null;
    this.mode = 'explore';
  }

  shopBuy(itemId: string, count = 1): void {
    if (!this.state || !this.shop) {
      return;
    }
    buyFromShop({
      content: this.content,
      state: this.state,
      shopId: this.shop.id,
      itemId,
      count,
      notify: (text, tone) => this.notify(text, tone),
    });
  }

  shopSell(itemId: string, count = 1): void {
    if (!this.state || !this.shop) {
      return;
    }
    sellToShop({
      content: this.content,
      state: this.state,
      shopId: this.shop.id,
      itemId,
      count,
      notify: (text, tone) => this.notify(text, tone),
    });
  }

  // ------------------------------------------------------------------
  // 通知与事件
  // ------------------------------------------------------------------

  notify(text: string, tone: NotificationView['tone'] = 'info'): void {
    this.notification = { id: this.notificationSeq++, text, tone };
  }

  clearNotification(id?: number): void {
    if (!this.notification) {
      return;
    }
    if (id === undefined || this.notification.id === id) {
      this.notification = null;
    }
  }

  drainGameEvents(): GameEvent[] {
    const events = this.gameEvents;
    this.gameEvents = [];
    return events;
  }

  drainBattleEvents(): BattleEvent[] {
    const events = this.battleEvents;
    this.battleEvents = [];
    return events;
  }

  private pushGameEvent(event: GameEvent): void {
    this.gameEvents.push(event);
  }

  // ------------------------------------------------------------------
  // 快照
  // ------------------------------------------------------------------

  getMode(): UiMode {
    return this.mode;
  }

  getState(): GameState | null {
    return this.state;
  }

  getCurrentMap(): string | null {
    return this.state?.currentMap ?? null;
  }

  hasFlag(flag: string): boolean {
    return Boolean(this.state?.flags[flag]);
  }

  hasItem(itemId: string, count = 1): boolean {
    return this.state ? hasItem(this.state, itemId, count) : false;
  }

  hasBattle(): boolean {
    return Boolean(this.battleSystem);
  }

  getBattlePhase(): string | null {
    return this.battleSystem?.battle.phase ?? null;
  }

  isBossBattle(): boolean {
    return Boolean(this.battleSystem?.battle.boss);
  }

  getEnding(): EndingView | null {
    return this.ending;
  }

  getSettings(): Settings {
    return this.state?.settings ?? this.globalSettings;
  }

  buildSnapshot(ready: boolean, saveSlots: SaveSummary[], hasSaves: boolean): UiState {
    return buildUiSnapshot({
      content: this.content,
      state: this.state,
      mode: this.mode,
      timeConfig: this.timeConfig,
      settings: this.getSettings(),
      notification: this.notification,
      ending: this.ending,
      menuTab: this.menuTab,
      ready,
      saveSlots,
      hasSaves,
      shopId: this.shop?.id ?? null,
      dialogue: this.dialogueRunner,
      cutscene: this.getCutsceneView(),
      miniGame: this.getMiniGameView(),
      customScreen: this.getCustomScreenView(),
      battleView: this.battleSystem?.getView() ?? null,
    });
  }

  /** 由桥接层在每次状态变化后调用；只在新成就达成时产生通知 */
  checkAchievements(): void {
    if (!this.state) {
      return;
    }
    const context = {
      flags: this.state.flags,
      kills: this.state.kills,
      countItem: (itemId: string) => countItem(this.state!, itemId),
      quests: this.state.quests,
      custom: this.state.custom ?? {},
    };
    const unlocked = unlockAchievements(
      this.content.achievements,
      this.state.achievements,
      context,
      this.now(),
    );
    for (const def of unlocked) {
      this.notify(`成就解锁：「${def.title}」`, 'success');
    }
  }
}
