import type {
  AudioGroup,
  BattleAction,
  BattleEventListener,
  BattleEvent,
  BattleSpeed,
  BattleView,
  Direction,
  EquipmentSlot,
  GameEvent,
  GameEventListener,
  GameController,
  GameState,
  InteractionTarget,
  MenuTab,
  MiniGameResult,
  NotificationView,
  PartyRow,
  SaveSummary,
  Settings,
  TextSpeed,
  UiScale,
  UiState,
} from '@sylvie/types';
import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import { createAudioManager, normalizeAudioSettings } from '@sylvie/rpg-audio';
import type { AudioDebugState, AudioService } from '@sylvie/rpg-audio';
import { InputBindings } from '@sylvie/rpg-input';
import { chooseAutoBattleAction } from '@sylvie/rpg-combat';
import { emptySaveSummary } from '@sylvie/rpg-save';
import type { SaveService } from '@sylvie/rpg-save';
import {
  AUTO_SAVE_SLOT,
  DEFAULT_SETTINGS,
  RpgSession,
  createGameSaveService,
} from '@sylvie/rpg-session';

import { MOONLIT_SAVE_MIGRATIONS } from './save-migrations';
import { createSaveStorage, SAVE_SLOTS, type SaveStorage } from './save-storage';

const SETTINGS_KEY = 'sylvie.settings';
const BINDINGS_KEY = 'sylvie.bindings';
const SETTINGS_VERSION = 2;
const NOTIFICATION_MS = 3200;
const PLAYTIME_TICK_MS = 10000;

export type ThumbnailProvider = () => Promise<string | null>;

export type CutsceneCommandHandler = (
  command: string,
  args?: Record<string, unknown>,
) => Promise<void> | void;

export interface RpgBridgeOptions {
  storage?: SaveStorage;
  now?: () => number;
  playtimeIntervalMs?: number;
  audio?: AudioService;
  /** 按地图选择探索 BGM；未提供或返回空时使用通用 field 曲目 */
  bgmForMap?: (mapId: string) => string | undefined;
  /** 存档截图提供者；返回 data URL */
  thumbnailProvider?: ThumbnailProvider;
}

function readStoredBindings(): InputBindings {
  try {
    const raw = globalThis.localStorage?.getItem(BINDINGS_KEY);
    if (!raw) {
      return new InputBindings();
    }
    return InputBindings.fromJSON(JSON.parse(raw));
  } catch {
    return new InputBindings();
  }
}

function readStoredSettings(): Partial<Settings> {
  try {
    const raw = globalThis.localStorage?.getItem(SETTINGS_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Partial<Settings> & { settingsVersion?: number };
    const settings: Partial<Settings> = {};
    if (parsed.settingsVersion === SETTINGS_VERSION) {
      Object.assign(settings, normalizeAudioSettings(parsed));
    } else {
      // 旧版本音量按程序化音效调校；文件 BGM 更响，迁移时回到新的低音量默认值
      settings.muted = Boolean(parsed.muted);
    }
    if (parsed.textSpeed === 'slow' || parsed.textSpeed === 'fast' || parsed.textSpeed === 'normal') {
      settings.textSpeed = parsed.textSpeed;
    }
    if (
      parsed.battleSpeed === 'slow' ||
      parsed.battleSpeed === 'fast' ||
      parsed.battleSpeed === 'normal'
    ) {
      settings.battleSpeed = parsed.battleSpeed;
    }
    if (parsed.uiScale === 'small' || parsed.uiScale === 'large' || parsed.uiScale === 'normal') {
      settings.uiScale = parsed.uiScale;
    }
    if (typeof parsed.reducedMotion === 'boolean') {
      settings.reducedMotion = parsed.reducedMotion;
    }
    if (typeof parsed.highContrast === 'boolean') {
      settings.highContrast = parsed.highContrast;
    }
    if (typeof parsed.localeId === 'string') {
      settings.localeId = parsed.localeId;
    }
    return settings;
  } catch {
    return {};
  }
}

/**
 * Phaser 场景与 React UI 之间的状态桥。
 * UI 只依赖 GameController；世界 / 战斗场景通过 world API 与事件通道交互。
 */
export class RpgBridge implements GameController {
  private readonly engine: RpgSession;
  private readonly audio: AudioService;
  private readonly storage: SaveStorage;
  private readonly saveService: SaveService<GameState>;
  private readonly listeners = new Set<() => void>();
  private readonly gameListeners = new Set<GameEventListener>();
  private readonly battleListeners = new Set<BattleEventListener>();
  private readonly bindingListeners = new Set<() => void>();
  private readonly inputBindings: InputBindings;
  private readonly bgmForMap?: (mapId: string) => string | undefined;
  private readonly now: () => number;
  private thumbnailProvider?: ThumbnailProvider;
  private wasBattle = false;
  private autoBattle = false;
  private cutsceneCommandHandler: CutsceneCommandHandler | null = null;
  private cutsceneCommandWaiters: Array<() => void> = [];
  private autoTimer: ReturnType<typeof setTimeout> | null = null;
  private saveSlots: SaveSummary[] = SAVE_SLOTS.map((slot) => emptySaveSummary(slot));
  private state: UiState;
  private ready = false;
  private lastTick: number;
  private lastNotificationId: number | null = null;
  private notificationTimer: ReturnType<typeof setTimeout> | null = null;
  private playtimeTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: RpgBridgeOptions = {}) {
    this.now = options.now ?? Date.now;
    this.storage = options.storage ?? createSaveStorage();
    this.inputBindings = readStoredBindings();
    this.bgmForMap = options.bgmForMap;
    this.thumbnailProvider = options.thumbnailProvider;
    this.saveService = createGameSaveService(MOONLIT_CONTENT, this.storage, this.now, {
      migrations: MOONLIT_SAVE_MIGRATIONS,
    });
    this.engine = new RpgSession(MOONLIT_CONTENT, {
      now: this.now,
      settings: { ...DEFAULT_SETTINGS, ...readStoredSettings() },
    });
    this.audio = options.audio ?? createAudioManager();
    this.audio.setSettings(this.engine.getSettings());
    this.persistSettings();
    this.lastTick = this.now();
    this.state = this.engine.buildSnapshot(false, this.saveSlots, false);
    void this.init();

    const interval = options.playtimeIntervalMs ?? PLAYTIME_TICK_MS;
    if (interval > 0) {
      this.playtimeTimer = setInterval(() => this.tickPlaytime(), interval);
    }
  }

  private async init(): Promise<void> {
    await this.refreshSaves(false);
    this.ready = true;
    this.rebuild();
  }

  dispose(): void {
    this.clearAutoTimer();
    this.setCutsceneCommandHandler(null);
    for (const notify of this.cutsceneCommandWaiters.splice(0)) {
      notify();
    }
    if (this.playtimeTimer) {
      clearInterval(this.playtimeTimer);
      this.playtimeTimer = null;
    }
    if (this.notificationTimer) {
      clearTimeout(this.notificationTimer);
      this.notificationTimer = null;
    }
    this.listeners.clear();
    this.gameListeners.clear();
    this.battleListeners.clear();
    this.bindingListeners.clear();
    this.audio.dispose();
  }

  // ------------------------------------------------------------------
  // GameController：UI 契约
  // ------------------------------------------------------------------

  getState = (): UiState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  newGame(): void {
    this.engine.newGame();
    this.lastTick = this.now();
    this.playSfx('start');
    this.rebuild();
  }

  newGamePlus(): void {
    this.engine.newGamePlus();
    this.lastTick = this.now();
    this.playSfx('start');
    this.rebuild();
  }

  async continueGame(slot?: number): Promise<boolean> {
    await this.refreshSaves(false);
    const saved = this.saveSlots.filter((entry) => entry.exists);
    const target =
      slot ?? saved.sort((a, b) => b.savedAt - a.savedAt)[0]?.slot;
    if (target === undefined) {
      this.rebuild();
      return false;
    }
    return this.loadGame(target);
  }

  async loadGame(slot: number): Promise<boolean> {
    const file = await this.saveService.read(slot);
    if (!file) {
      this.engine.notify('没有找到该存档。', 'warning');
      this.rebuild();
      return false;
    }
    this.engine.loadState(file.state);
    // 音频音量是全局偏好，读档后仍沿用已迁移的本地设置，避免旧存档把音量拉满
    const preferred: Settings = { ...DEFAULT_SETTINGS, ...readStoredSettings() };
    this.engine.setMuted(preferred.muted);
    this.engine.setAudioVolume('master', preferred.masterVolume);
    this.engine.setAudioVolume('bgm', preferred.bgmVolume);
    this.engine.setAudioVolume('sfx', preferred.sfxVolume);
    this.engine.setAudioVolume('voice', preferred.voiceVolume);
    this.engine.setUiScale(preferred.uiScale);
    this.engine.setReducedMotion(preferred.reducedMotion);
    this.engine.setHighContrast(preferred.highContrast);
    this.engine.setLocale(preferred.localeId);
    this.lastTick = this.now();
    this.playSfx('start');
    this.rebuild();
    return true;
  }

  async saveGame(slot: number): Promise<boolean> {
    if (![1, 2, 3].includes(slot)) {
      return false;
    }
    const state = this.engine.getState();
    if (!state) {
      return false;
    }
    const thumbnail = await this.captureThumbnail();
    const ok = await this.saveService.write(slot, state, { thumbnail });
    if (!ok) {
      this.engine.notify('存档写入失败。', 'warning');
      this.rebuild();
      return false;
    }
    await this.refreshSaves(false);
    this.engine.notify('存档成功。', 'success');
    this.rebuild();
    return true;
  }

  async deleteSave(slot: number): Promise<void> {
    await this.saveService.remove(slot);
    await this.refreshSaves(false);
    this.engine.notify('存档已删除。', 'info');
    this.rebuild();
  }

  async refreshSaves(rebuild = true): Promise<void> {
    this.saveSlots = await this.saveService.list();
    if (rebuild) {
      this.rebuild();
    }
  }

  returnToTitle(): void {
    this.engine.returnToTitle();
    this.rebuild();
  }

  advanceDialogue(): void {
    this.engine.advanceDialogue();
    this.playSfx('cursor');
    this.rebuild();
  }

  chooseDialogue(choiceIndex: number): void {
    this.engine.chooseDialogue(choiceIndex);
    this.playSfx('confirm');
    this.rebuild();
  }

  advanceCutscene(): void {
    this.engine.advanceCutscene();
    this.rebuild();
  }

  finishMiniGame(result: MiniGameResult): void {
    this.engine.finishMiniGame(result);
    this.playSfx(result.rewards.length > 0 ? 'coin' : 'cursor');
    this.rebuild();
  }

  closeCustomScreen(): void {
    this.engine.closeCustomScreen();
    this.playSfx('cancel');
    this.rebuild();
  }

  skipCutscene(): void {
    this.engine.skipCutscene();
    this.rebuild();
  }

  runCutsceneCommand(
    command: string,
    args?: Record<string, unknown>,
  ): Promise<void> | void {
    const handler = this.cutsceneCommandHandler;
    if (handler) {
      return handler(command, args);
    }
    // 场景切换（战斗结束回到世界或地图刷新）期间可能短暂没有处理器：
    // 等待场景重新注册，超时后直接继续，避免演出卡死。
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        const index = this.cutsceneCommandWaiters.indexOf(finish);
        if (index >= 0) {
          this.cutsceneCommandWaiters.splice(index, 1);
        }
        try {
          const next = this.cutsceneCommandHandler;
          if (!next) {
            resolve();
            return;
          }
          Promise.resolve(next(command, args)).then(resolve, reject);
        } catch (error) {
          reject(error);
        }
      };
      const timer = setTimeout(finish, 1600);
      this.cutsceneCommandWaiters.push(finish);
    });
  }

  /** 由世界场景注册/注销剧情演出的场景命令执行器 */
  setCutsceneCommandHandler(handler: CutsceneCommandHandler | null): void {
    this.cutsceneCommandHandler = handler;
    if (!handler) {
      return;
    }
    const waiters = this.cutsceneCommandWaiters.splice(0);
    for (const notify of waiters) {
      notify();
    }
  }

  openMenu(tab: MenuTab = 'inventory'): void {
    this.engine.openMenu(tab);
    this.playSfx('menu');
    this.rebuild();
  }

  closeMenu(): void {
    this.engine.closeMenu();
    this.playSfx('cancel');
    this.rebuild();
  }

  useFieldItem(itemId: string, memberId: string): void {
    this.engine.useFieldItem(itemId, memberId);
    this.playSfx('item');
    this.rebuild();
  }

  useQuickItem(itemId: string): void {
    this.engine.useQuickItem(itemId);
    this.playSfx('item');
    this.rebuild();
  }

  /** 场景创建后注入截图能力；销毁时传 null 解除 */
  setThumbnailProvider(provider: ThumbnailProvider | null): void {
    this.thumbnailProvider = provider ?? undefined;
  }

  equipItem(memberId: string, slot: EquipmentSlot, itemId: string | null): void {
    this.engine.equipItem(memberId, slot, itemId);
    this.playSfx('item');
    this.rebuild();
  }

  unlockSkillNode(memberId: string, nodeId: string): void {
    this.engine.unlockSkillNode(memberId, nodeId);
    this.playSfx('confirm');
    this.rebuild();
  }

  respecSkillTree(memberId: string): void {
    this.engine.respecSkillTree(memberId);
    this.playSfx('cancel');
    this.rebuild();
  }

  craftItem(recipeId: string): void {
    this.engine.craftItem(recipeId);
    this.playSfx('item');
    this.rebuild();
  }

  enhanceItem(enhancementId: string): void {
    this.engine.enhanceItem(enhancementId);
    this.playSfx('item');
    this.rebuild();
  }

  swapPartyMember(activeId: string, reserveId: string): void {
    this.engine.swapPartyMember(activeId, reserveId);
    this.playSfx('confirm');
    this.rebuild();
  }

  setPartyLeader(memberId: string): void {
    this.engine.setPartyLeader(memberId);
    this.playSfx('confirm');
    this.rebuild();
  }

  setPartyRow(memberId: string, row: PartyRow): void {
    this.engine.setPartyRow(memberId, row);
    this.playSfx('cursor');
    this.rebuild();
  }

  setActiveCompanion(companionId: string): void {
    this.engine.setActiveCompanion(companionId);
    this.playSfx('confirm');
    this.rebuild();
  }

  feedCompanion(companionId: string): void {
    this.engine.feedCompanion(companionId);
    this.playSfx('item');
    this.rebuild();
  }

  useCompanionSkill(): void {
    this.engine.useCompanionSkill();
    this.playSfx('heal');
    this.rebuild();
  }

  getInputBindings(): InputBindings {
    return this.inputBindings;
  }

  subscribeInputBindings(listener: () => void): () => void {
    this.bindingListeners.add(listener);
    return () => {
      this.bindingListeners.delete(listener);
    };
  }

  setInputBinding(action: string, keys: string[]): void {
    const conflicts = this.inputBindings.setActionKeys(action, keys);
    this.persistBindings();
    if (conflicts.length > 0) {
      this.engine.notify(
        `按键冲突：${conflicts
          .map((conflict) => `${conflict.key} → ${conflict.actions.join('/')}`)
          .join('；')}`,
        'warning',
      );
    } else {
      this.engine.notify('按键绑定已更新。', 'success');
    }
    this.rebuild();
    for (const listener of this.bindingListeners) {
      listener();
    }
  }

  resetInputBindings(): void {
    this.inputBindings.reset();
    this.persistBindings();
    this.engine.notify('按键绑定已恢复默认。', 'success');
    this.rebuild();
    for (const listener of this.bindingListeners) {
      listener();
    }
  }

  battleAction(action: BattleAction): void {
    this.engine.battleAction(action);
    this.rebuild();
  }

  toggleAutoBattle(): void {
    this.autoBattle = !this.autoBattle;
    if (!this.autoBattle) {
      this.clearAutoTimer();
    }
    this.rebuild();
  }

  battleFinish(): void {
    const result = this.engine.finishBattle();
    if (result?.outcome === 'victory') {
      this.playSfx('victory');
    } else if (result?.outcome === 'fled') {
      this.playSfx('flee');
    } else if (result?.outcome === 'defeat') {
      this.playSfx('defeat');
    }
    this.rebuild();
    if (result?.outcome === 'victory' && result.boss) {
      void this.autoSave();
    }
  }

  shopBuy(itemId: string, count = 1): void {
    this.engine.shopBuy(itemId, count);
    this.playSfx('coin');
    this.rebuild();
  }

  shopSell(itemId: string, count = 1): void {
    this.engine.shopSell(itemId, count);
    this.playSfx('coin');
    this.rebuild();
  }

  closeShop(): void {
    this.engine.closeShop();
    this.rebuild();
  }

  setTextSpeed(speed: TextSpeed): void {
    this.engine.setTextSpeed(speed);
    this.persistSettings();
    this.rebuild();
  }

  setBattleSpeed(speed: BattleSpeed): void {
    this.engine.setBattleSpeed(speed);
    this.persistSettings();
    this.rebuild();
  }

  setUiScale(scale: UiScale): void {
    this.engine.setUiScale(scale);
    this.persistSettings();
    this.rebuild();
  }

  setReducedMotion(enabled: boolean): void {
    this.engine.setReducedMotion(enabled);
    this.persistSettings();
    this.rebuild();
  }

  setHighContrast(enabled: boolean): void {
    this.engine.setHighContrast(enabled);
    this.persistSettings();
    this.rebuild();
  }

  setDifficulty(difficultyId: string): void {
    this.engine.setDifficulty(difficultyId);
    this.persistSettings();
    this.rebuild();
  }

  setLocale(localeId: string): void {
    this.engine.setLocale(localeId);
    this.persistSettings();
    this.rebuild();
  }

  setMuted(muted: boolean): void {
    this.engine.setMuted(muted);
    this.persistSettings();
    this.rebuild();
  }

  setAudioVolume(group: AudioGroup, value: number): void {
    this.engine.setAudioVolume(group, value);
    this.persistSettings();
    this.rebuild();
  }

  unlockAudio(): void {
    this.audio.unlock();
    this.preloadBgmForCurrentMap();
  }

  private preloadBgmForCurrentMap(): void {
    const mapId = this.engine.getCurrentMap();
    const names = new Set<string>();
    names.add((mapId && this.bgmForMap?.(mapId)) || 'field');
    names.add('battle');
    names.add('boss');
    this.audio.preloadBgm?.([...names]);
  }

  /** 调试钩子：查看当前音频后端、BGM 与加载状态 */
  getAudioDebugState(): AudioDebugState {
    return this.audio.getDebugState?.() ?? { backend: 'unknown' };
  }

  // ------------------------------------------------------------------
  // 世界 / 战斗场景 API
  // ------------------------------------------------------------------

  getMode(): string {
    return this.engine.getMode();
  }

  getPlayerMap(): string {
    return this.engine.getCurrentMap() ?? 'village';
  }

  getPlayerPosition(): { x: number; y: number } {
    const state = this.engine.getState();
    return { x: state?.playerX ?? 20, y: state?.playerY ?? 14 };
  }

  getPlayerFacing(): Direction {
    return this.engine.getState()?.facing ?? 'down';
  }

  getGameState(): GameState | null {
    return this.engine.getState();
  }

  hasFlag(flag: string): boolean {
    return this.engine.hasFlag(flag);
  }

  hasItem(itemId: string, count = 1): boolean {
    return this.engine.hasItem(itemId, count);
  }

  updatePosition(x: number, y: number, facing: Direction): void {
    this.engine.setPosition(x, y, facing);
    this.rebuild();
  }

  /** 场景出生/传送完成后同步实际格坐标，不推进世界时间 */
  syncWorldPosition(x: number, y: number, facing: Direction): void {
    this.engine.setPosition(x, y, facing, false);
    this.rebuild();
  }

  travel(mapId: string): void {
    this.engine.travel(mapId);
    this.playSfx('door');
    this.rebuild();
  }

  markMapEntered(): void {
    if (this.engine.markMapEntered()) {
      void this.autoSave();
    }
    this.preloadBgmForCurrentMap();
  }

  interact(target: InteractionTarget): void {
    this.engine.interact(target);
    this.playSfx('confirm');
    this.rebuild();
  }

  fastTravel(mapId: string): void {
    const moved = this.engine.fastTravel(mapId);
    if (moved) {
      this.playSfx('door');
      this.rebuild();
    } else {
      this.rebuild();
    }
  }

  /** 区域触发回调（无确认按钮音效） */
  triggerArea(target: InteractionTarget): void {
    this.engine.interact(target);
    this.rebuild();
  }

  /** 查询世界对象当前是否处于可交互状态（采集冷却/明雷刷新的控制器钩子） */
  isEntityActive(objectId: string): boolean {
    return this.engine.isWorldObjectAvailable(objectId);
  }

  /** 明雷敌人接触战斗：ambush 决定首回合先手/偷袭 */
  startFieldEncounter(
    objectId: string,
    encounterId: string,
    ambush: 'party' | 'enemy' | undefined,
    respawnMinutes: number,
  ): boolean {
    const started = this.engine.startFieldEncounter(objectId, encounterId, {
      ambush,
      respawnMinutes,
    });
    if (started) {
      this.playSfx('encounter');
      this.rebuild();
    }
    return started;
  }

  showMessage(speaker: string, text: string): void {
    this.engine.showMessage(speaker, text);
    this.rebuild();
  }

  tryRandomEncounter(mapId: string): boolean {
    const meta = MOONLIT_CONTENT.maps[mapId];
    if (
      !meta ||
      meta.safe ||
      this.engine.getMode() !== 'explore' ||
      this.engine.hasFlag('debug_no_encounters')
    ) {
      return false;
    }
    const weatherRate = this.engine.getWeatherEncounterMultiplier();
    const encounterRate = Math.min(1, Math.max(0, meta.encounterRate * weatherRate));
    if (Math.random() >= encounterRate) {
      return false;
    }
    const started = this.engine.startRandomEncounter(mapId);
    if (started) {
      this.rebuild();
    }
    return started;
  }

  getBattleView(): BattleView | null {
    return this.state.battle;
  }

  /** 调试钩子：直接开启一场指定战斗（自动化冒烟测试用） */
  debugStartBattle(encounterId: string): void {
    this.engine.startBattle(encounterId, 1234567);
    this.rebuild();
  }

  /** 调试钩子：直接开始指定对话（自动化冒烟测试用） */
  debugStartDialogue(dialogueId: string): void {
    this.engine.startDialogue(dialogueId);
    this.rebuild();
  }

  /** 调试钩子：直接打开指定商店（自动化冒烟测试用） */
  debugOpenShop(shopId: string): void {
    this.engine.openShopById(shopId);
    this.rebuild();
  }

  /** 调试钩子：直接进入结局画面（自动化冒烟测试用） */
  debugTriggerEnding(): void {
    this.engine.debugTriggerEnding();
    this.rebuild();
  }

  /** 调试钩子：直接播放指定剧情演出（自动化冒烟/调试用） */
  debugStartCutscene(cutsceneId: string): void {
    this.engine.playCutscene(cutsceneId);
    this.rebuild();
  }

  /** 调试钩子：直接开始指定小游戏（自动化冒烟/调试用） */
  debugStartMiniGame(miniGameId: string): void {
    this.engine.startMiniGame(miniGameId);
    this.rebuild();
  }

  /** 调试钩子：直接切换到指定地图与出生点（自动化冒烟测试用） */
  debugEnterMap(mapId: string, spawn: string): void {
    this.engine.debugWarp(mapId, spawn);
    this.rebuild();
  }

  debugGiveItem(itemId: string, count = 1): void {
    this.engine.debugGiveItem(itemId, count);
    this.rebuild();
  }

  debugSetGold(amount: number): void {
    this.engine.debugSetGold(amount);
    this.rebuild();
  }

  debugSetLevel(memberId: string, level: number): void {
    this.engine.debugSetLevel(memberId, level);
    this.rebuild();
  }

  debugSetFlag(flag: string, value = true): void {
    this.engine.debugSetFlag(flag, value);
    this.rebuild();
  }

  debugHealParty(): void {
    this.engine.debugHealParty();
    this.rebuild();
  }

  debugToggleEncounters(): void {
    this.engine.debugToggleEncounters();
    this.rebuild();
  }

  onGameEvent(listener: GameEventListener): () => void {
    this.gameListeners.add(listener);
    return () => {
      this.gameListeners.delete(listener);
    };
  }

  onBattleEvent(listener: BattleEventListener): () => void {
    this.battleListeners.add(listener);
    return () => {
      this.battleListeners.delete(listener);
    };
  }

  // ------------------------------------------------------------------
  // 内部：快照、事件、自动存档
  // ------------------------------------------------------------------

  private rebuild(): void {
    this.engine.checkAchievements();
    this.engine.pollCutsceneTriggers();
    const snapshot = this.engine.buildSnapshot(
      this.ready,
      this.saveSlots,
      this.saveSlots.some((slot) => slot.exists),
    );
    this.state = {
      ...snapshot,
      autoBattle: this.autoBattle,
      debugEncountersDisabled: this.engine.hasFlag('debug_no_encounters'),
      bindings: {
        actions: this.inputBindings.getActions(),
        conflicts: this.inputBindings.findConflicts(),
      },
    };
    this.applyAccessibility(snapshot.settings);
    this.syncAudio(snapshot);
    this.handleNotification(snapshot.notification);
    this.flushEvents();
    this.scheduleAutoBattle();
    for (const listener of this.listeners) {
      listener();
    }
  }

  private clearAutoTimer(): void {
    if (this.autoTimer) {
      clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
  }

  private scheduleAutoBattle(): void {
    this.clearAutoTimer();
    if (!this.autoBattle || this.state.mode !== 'battle') {
      return;
    }
    const battle = this.state.battle;
    if (!battle || battle.phase !== 'command' || !battle.actorId) {
      return;
    }
    this.autoTimer = setTimeout(() => {
      this.autoTimer = null;
      if (!this.autoBattle) {
        return;
      }
      const current = this.state;
      if (current.mode !== 'battle' || !current.battle) {
        return;
      }
      if (current.battle.phase !== 'command' || !current.battle.actorId) {
        return;
      }
      this.engine.battleAction(chooseAutoBattleAction(current.battle));
      this.rebuild();
    }, 420);
  }

  private flushEvents(): void {
    const gameEvents: GameEvent[] = this.engine.drainGameEvents();
    for (const event of gameEvents) {
      for (const listener of this.gameListeners) {
        listener(event);
      }
    }
    const battleEvents: BattleEvent[] = this.engine.drainBattleEvents();
    for (const event of battleEvents) {
      this.playBattleSfx(event);
      for (const listener of this.battleListeners) {
        listener(event);
      }
    }
  }

  private applyAccessibility(settings: Settings): void {
    if (typeof document === 'undefined') {
      return;
    }
    const root = document.documentElement;
    root.dataset.rpgUiScale = settings.uiScale;
    root.dataset.rpgReducedMotion = settings.reducedMotion ? 'true' : 'false';
    root.dataset.rpgHighContrast = settings.highContrast ? 'true' : 'false';
  }

  private syncAudio(snapshot: UiState): void {
    const settings = snapshot.settings;
    this.audio.setSettings({
      muted: settings.muted,
      masterVolume: settings.masterVolume,
      bgmVolume: settings.bgmVolume,
      sfxVolume: settings.sfxVolume,
      voiceVolume: settings.voiceVolume,
    });
    const inBattle = snapshot.mode === 'battle';
    if (inBattle && !this.wasBattle) {
      this.playSfx('encounter');
    }
    this.wasBattle = inBattle;
    const bgm =
      snapshot.mode === 'title'
        ? 'title'
        : inBattle
          ? snapshot.battle?.boss
            ? 'boss'
            : 'battle'
          : snapshot.mode === 'gameover'
            ? 'gameover'
            : snapshot.mode === 'ending'
              ? 'ending'
              : (snapshot.mapId && this.bgmForMap?.(snapshot.mapId)) || 'field';
    this.audio.playBgm(bgm);
  }

  private playSfx(name: string): void {
    this.audio.playSfx(name);
  }

  private playBattleSfx(event: BattleEvent): void {
    switch (event.type) {
      case 'attack':
        this.playSfx(event.missed ? 'miss' : event.crit ? 'crit' : 'hit');
        return;
      case 'heal':
        this.playSfx('heal');
        return;
      case 'status':
        this.playSfx(event.status === 'poison' ? 'poison' : 'guard');
        return;
      case 'status-damage':
        this.playSfx('poison');
        return;
      case 'defeat':
        this.playSfx('defeat');
        return;
      case 'escape':
        this.playSfx(event.success ? 'flee' : 'miss');
        return;
      case 'levelup':
        this.playSfx('levelup');
        return;
      case 'message':
        return;
    }
  }

  private handleNotification(notification: NotificationView | null): void {
    if (!notification) {
      this.lastNotificationId = null;
      if (this.notificationTimer) {
        clearTimeout(this.notificationTimer);
        this.notificationTimer = null;
      }
      return;
    }
    if (notification.id === this.lastNotificationId) {
      return;
    }
    this.lastNotificationId = notification.id;
    if (this.notificationTimer) {
      clearTimeout(this.notificationTimer);
    }
    this.notificationTimer = setTimeout(() => {
      this.engine.clearNotification(notification.id);
      this.rebuild();
    }, NOTIFICATION_MS);
  }

  private tickPlaytime(): void {
    const now = this.now();
    const delta = Math.max(0, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (!this.engine.getState() || this.engine.getMode() === 'title' || delta <= 0) {
      return;
    }
    this.engine.tickPlaytime(delta);
    this.rebuild();
  }

  private async captureThumbnail(): Promise<string | undefined> {
    if (!this.thumbnailProvider) {
      return undefined;
    }
    try {
      return (await this.thumbnailProvider()) ?? undefined;
    } catch {
      return undefined;
    }
  }

  private async autoSave(): Promise<void> {
    const state = this.engine.getState();
    if (!state) {
      return;
    }
    const thumbnail = await this.captureThumbnail();
    const ok = await this.saveService.write(AUTO_SAVE_SLOT, state, { thumbnail });
    if (!ok) {
      return;
    }
    await this.refreshSaves(false);
    this.engine.notify('已自动存档。', 'success');
    this.rebuild();
  }

  private persistBindings(): void {
    try {
      globalThis.localStorage?.setItem(
        BINDINGS_KEY,
        JSON.stringify(this.inputBindings.toJSON()),
      );
    } catch {
      // 存储失败不影响游戏
    }
  }

  private persistSettings(): void {
    try {
      globalThis.localStorage?.setItem(
        SETTINGS_KEY,
        JSON.stringify({ ...this.engine.getSettings(), settingsVersion: SETTINGS_VERSION }),
      );
    } catch {
      // 存储失败不影响游戏
    }
  }
}
