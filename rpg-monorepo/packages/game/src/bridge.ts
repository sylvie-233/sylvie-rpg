import type {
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
  NotificationView,
  SaveSummary,
  Settings,
  TextSpeed,
  UiState,
} from '@sylvie/types';
import {
  AUTO_SAVE_SLOT,
  MAPS,
  RpgEngine,
  createSavePayload,
  emptySummary,
  parseSavePayload,
  serializeSavePayload,
} from '@sylvie/core';

import { createSaveStorage, SAVE_SLOTS, type SaveStorage } from './save-storage';

const SETTINGS_KEY = 'sylvie.settings';
const NOTIFICATION_MS = 3200;
const PLAYTIME_TICK_MS = 10000;

export interface RpgBridgeOptions {
  storage?: SaveStorage;
  now?: () => number;
  playtimeIntervalMs?: number;
}

function readStoredSettings(): Partial<Settings> {
  try {
    const raw = globalThis.localStorage?.getItem(SETTINGS_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const settings: Partial<Settings> = {};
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
  private readonly engine: RpgEngine;
  private readonly storage: SaveStorage;
  private readonly listeners = new Set<() => void>();
  private readonly gameListeners = new Set<GameEventListener>();
  private readonly battleListeners = new Set<BattleEventListener>();
  private readonly now: () => number;
  private saveSlots: SaveSummary[] = SAVE_SLOTS.map((slot) => emptySummary(slot));
  private state: UiState;
  private ready = false;
  private lastTick: number;
  private lastNotificationId: number | null = null;
  private notificationTimer: ReturnType<typeof setTimeout> | null = null;
  private playtimeTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: RpgBridgeOptions = {}) {
    this.now = options.now ?? Date.now;
    this.storage = options.storage ?? createSaveStorage();
    this.engine = new RpgEngine({
      now: this.now,
      settings: { textSpeed: 'normal', battleSpeed: 'normal', ...readStoredSettings() },
    });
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
    const raw = await this.storage.read(slot);
    if (!raw) {
      this.engine.notify('没有找到该存档。', 'warning');
      this.rebuild();
      return false;
    }
    const payload = parseSavePayload(raw);
    if (!payload) {
      this.engine.notify('存档已损坏，无法读取。', 'warning');
      this.rebuild();
      return false;
    }
    this.engine.loadState(payload.state);
    this.lastTick = this.now();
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
    const payload = createSavePayload(state, slot, this.now());
    const ok = await this.storage.write(slot, serializeSavePayload(payload));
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
    await this.storage.remove(slot);
    await this.refreshSaves(false);
    this.engine.notify('存档已删除。', 'info');
    this.rebuild();
  }

  async refreshSaves(rebuild = true): Promise<void> {
    const slots: SaveSummary[] = [];
    for (const slot of SAVE_SLOTS) {
      const raw = await this.storage.read(slot).catch(() => null);
      const payload = raw ? parseSavePayload(raw) : null;
      slots.push(payload ? { ...payload.summary, slot } : emptySummary(slot));
    }
    this.saveSlots = slots;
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
    this.rebuild();
  }

  chooseDialogue(choiceIndex: number): void {
    this.engine.chooseDialogue(choiceIndex);
    this.rebuild();
  }

  openMenu(tab: MenuTab = 'inventory'): void {
    this.engine.openMenu(tab);
    this.rebuild();
  }

  closeMenu(): void {
    this.engine.closeMenu();
    this.rebuild();
  }

  useFieldItem(itemId: string, memberId: string): void {
    this.engine.useFieldItem(itemId, memberId);
    this.rebuild();
  }

  equipItem(memberId: string, slot: EquipmentSlot, itemId: string | null): void {
    this.engine.equipItem(memberId, slot, itemId);
    this.rebuild();
  }

  battleAction(action: BattleAction): void {
    this.engine.battleAction(action);
    this.rebuild();
  }

  battleFinish(): void {
    const result = this.engine.finishBattle();
    this.rebuild();
    if (result?.outcome === 'victory' && result.boss) {
      void this.autoSave();
    }
  }

  shopBuy(itemId: string, count = 1): void {
    this.engine.shopBuy(itemId, count);
    this.rebuild();
  }

  shopSell(itemId: string, count = 1): void {
    this.engine.shopSell(itemId, count);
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
  }

  travel(mapId: string): void {
    this.engine.travel(mapId);
    this.rebuild();
  }

  markMapEntered(): void {
    if (this.engine.markMapEntered()) {
      void this.autoSave();
    }
  }

  interact(target: InteractionTarget): void {
    this.engine.interact(target);
    this.rebuild();
  }

  showMessage(speaker: string, text: string): void {
    this.engine.showMessage(speaker, text);
    this.rebuild();
  }

  tryRandomEncounter(mapId: string): boolean {
    const meta = MAPS[mapId];
    if (!meta || meta.safe || this.engine.getMode() !== 'explore') {
      return false;
    }
    if (Math.random() >= meta.encounterRate) {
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

  /** 调试钩子：直接切换到指定地图与出生点（自动化冒烟测试用） */
  debugEnterMap(mapId: string, spawn: string): void {
    this.engine.debugWarp(mapId, spawn);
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
    const snapshot = this.engine.buildSnapshot(
      this.ready,
      this.saveSlots,
      this.saveSlots.some((slot) => slot.exists),
    );
    this.state = snapshot;
    this.handleNotification(snapshot.notification);
    this.flushEvents();
    for (const listener of this.listeners) {
      listener();
    }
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
      for (const listener of this.battleListeners) {
        listener(event);
      }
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

  private async autoSave(): Promise<void> {
    const state = this.engine.getState();
    if (!state) {
      return;
    }
    const payload = createSavePayload(state, AUTO_SAVE_SLOT, this.now());
    const ok = await this.storage.write(AUTO_SAVE_SLOT, serializeSavePayload(payload));
    if (!ok) {
      return;
    }
    await this.refreshSaves(false);
    this.engine.notify('已自动存档。', 'success');
    this.rebuild();
  }

  private persistSettings(): void {
    try {
      globalThis.localStorage?.setItem(
        SETTINGS_KEY,
        JSON.stringify(this.engine.getSettings()),
      );
    } catch {
      // 存储失败不影响游戏
    }
  }
}
