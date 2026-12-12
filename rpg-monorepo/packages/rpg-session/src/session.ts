import type {
  AchievementView,
  AudioGroup,
  BattleAction,
  BattleEvent,
  BestiaryView,
  CraftingRecipeView,
  DialogueCondition,
  DialogueDef,
  DialogueNodeDef,
  DialogueView,
  EndingView,
  EquipmentSlot,
  GameEffect,
  GameEvent,
  GameState,
  InteractionTarget,
  MenuTab,
  NotificationView,
  PartyMemberState,
  PartyMemberView,
  RpgContentPack,
  QuestView,
  SaveSummary,
  Settings,
  ShopView,
  UiMode,
  UiState,
} from '@sylvie/types';

import {
  addToParty,
  bestiaryProgress,
  buildAchievementViews as buildAchievementViewsFrom,
  createSkillTreeState,
  expToNext,
  markEnemySeen,
  promotePartyLeader,
  respecSkillTree as respecSkillTreeIn,
  skillTreeSpentPoints,
  swapPartyMembers,
  unlockAchievements,
  unlockSkillNode as unlockSkillNodeInTree,
} from '@sylvie/rpg-progression';
import {
  advanceGameTime,
  advanceWeatherState,
  clockView,
  createGameTime,
  createWeatherState,
  normalizeGameTime,
  normalizeTimeConfig,
  normalizeWeatherState,
  weatherDef,
  weatherEncounterMultiplier as weatherMultiplier,
  weatherView,
} from '@sylvie/rpg-world';
import { createRng, pickWeighted } from '@sylvie/rpg-random';
import {
  advanceQuest as advanceQuestProgress,
  completeQuest as completeQuestProgress,
  DialogueRunner,
  startQuest as startQuestProgress,
} from '@sylvie/rpg-narrative';
import {
  buildQuickSlots,
  checkCrafting,
  chooseQuickItemTarget,
  craftRecipe,
  findShopEntry,
  resolveShopStock,
  shopBuyPrice,
  shopEntries,
  shopSellPrice,
  shopStockOf,
  takeShopStock,
} from '@sylvie/rpg-items';

import { DEFAULT_SETTINGS } from './constants';
import { BattleSystem } from './adapters/battle';
import {
  addItem,
  countItem,
  equip,
  findMember,
  freeCount,
  hasItem,
  inventoryEntries,
  removeItem,
} from './adapters/inventory';
import {
  addExpToMember,
  createPartyMember,
  fullHealMember,
  getLearnedSkills,
  memberStats,
} from './adapters/stats';

interface ShopRuntime {
  id: string;
  name: string;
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
  private globalSettings: Settings;
  private mapDirty = false;
  private readonly now: () => number;
  private readonly timeConfig: ReturnType<typeof normalizeTimeConfig>;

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
      achievements: {},
      bestiary: {},
      shopStocks: {},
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
    this.dialogueRunner.end();
    this.battleSystem = null;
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

  loadState(state: GameState): void {
    state.time = normalizeGameTime(state.time, this.timeConfig);
    state.reserve = Array.isArray(state.reserve) ? state.reserve : [];
    state.weather = normalizeWeatherState(
      state.weather,
      this.content.rules.weather,
      createRng((this.now() ^ hashString(state.currentMap)) >>> 0),
    );
    this.state = state;
    this.globalSettings = { ...state.settings };
    this.mode = 'explore';
    this.dialogueRunner.end();
    this.battleSystem = null;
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
    this.dialogueRunner.end();
    this.battleSystem = null;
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
    this.state.updatedAt = this.now();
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
    this.mode = 'explore';
    this.dialogueRunner.end();
    this.shop = null;
    this.mapDirty = true;
  }

  markMapEntered(): boolean {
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
    this.mode = 'explore';
    this.dialogueRunner.end();
    this.pushGameEvent({ type: 'enter-world', mapId, spawn });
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
        this.mode = 'menu';
        this.menuTab = 'save';
        this.notify('存档点：队伍恢复了体力。', 'success');
        return;
      case 'spring':
        for (const member of this.state.party) {
          fullHealMember(this.content, member);
        }
        this.startMessage('回复之泉', '清澈的泉水映着月光。\n队伍完全恢复了。');
        return;
    }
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
          this.mode = 'explore';
          this.dialogueRunner.end();
          this.pushGameEvent({ type: 'enter-world', mapId: effect.mapId, spawn: effect.spawn });
          return;
        case 'ending':
          this.mode = 'ending';
          this.ending = this.buildEnding();
          this.dialogueRunner.end();
          return;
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
    const item = this.content.items[itemId];
    const member = findMember(this.state, memberId);
    if (!item || !member) {
      return;
    }
    if (!item.usableInField) {
      this.notify('这个道具无法在战斗外使用。', 'warning');
      return;
    }
    const stats = memberStats(this.content, member);
    const wasDead = member.hp <= 0;
    if (wasDead && (item.reviveRatio === undefined || item.reviveRatio <= 0)) {
      this.notify('需要能够复活的道具。', 'warning');
      return;
    }
    if (
      !wasDead &&
      item.reviveRatio !== undefined &&
      item.reviveRatio > 0 &&
      item.healHp === undefined &&
      item.healMp === undefined &&
      !item.curePoison
    ) {
      this.notify('该角色没有倒下，不需要复活。', 'warning');
      return;
    }

    let changed = false;
    if (wasDead) {
      member.hp = Math.max(1, Math.round(stats.maxHp * (item.reviveRatio ?? 0.5)));
      changed = true;
    }
    if (item.healHp && member.hp < stats.maxHp) {
      member.hp = Math.min(stats.maxHp, member.hp + item.healHp);
      changed = true;
    }
    if (item.healMp && member.mp < stats.maxMp) {
      member.mp = Math.min(stats.maxMp, member.mp + item.healMp);
      changed = true;
    }
    // 战斗外没有持续状态；解毒类道具若没有实际回复效果，不消耗
    if (!changed) {
      this.notify('现在使用没有效果。', 'warning');
      return;
    }
    removeItem(this.state, itemId, 1);
    this.notify(`使用了「${item.name}」。`, 'success');
  }

  /** 快捷栏使用道具：自动选择需要复活/回复的队友 */
  useQuickItem(itemId: string): void {
    if (!this.state) {
      return;
    }
    const item = this.content.items[itemId];
    if (!item) {
      return;
    }
    const members = [...this.state.party, ...this.state.reserve].map((member) => {
      const stats = memberStats(this.content, member);
      return {
        id: member.id,
        hp: member.hp,
        mp: member.mp,
        maxHp: stats.maxHp,
        maxMp: stats.maxMp,
      };
    });
    const targetId = chooseQuickItemTarget(members, item);
    if (targetId) {
      this.useFieldItem(itemId, targetId);
    }
  }

  equipItem(memberId: string, slot: EquipmentSlot, itemId: string | null): void {
    if (!this.state) {
      return;
    }
    const member = findMember(this.state, memberId);
    if (!member) {
      return;
    }
    if (!equip(this.state, this.content, memberId, slot, itemId)) {
      this.notify('无法装备该物品。', 'warning');
      return;
    }
    const stats = memberStats(this.content, member);
    member.hp = Math.min(member.hp, stats.maxHp);
    member.mp = Math.min(member.mp, stats.maxMp);
    if (itemId) {
      const item = this.content.items[itemId];
      this.notify(`装备了「${item?.name ?? itemId}」。`, 'success');
    } else {
      this.notify('卸下了装备。', 'info');
    }
  }

  unlockSkillNode(memberId: string, nodeId: string): void {
    if (!this.state) {
      return;
    }
    const member = findMember(this.state, memberId);
    const tree = this.content.skillTrees?.[memberId];
    if (!member || !tree) {
      return;
    }
    member.skillTree ??= createSkillTreeState(0);
    const result = unlockSkillNodeInTree(tree, member.skillTree, nodeId);
    if (!result.ok) {
      const reason =
        result.reason === 'max'
          ? '该天赋已满级。'
          : result.reason === 'points'
            ? '天赋点不足。'
            : result.reason === 'requires'
              ? '前置天赋尚未满足。'
              : '无法解锁该天赋。';
      this.notify(reason, 'warning');
      return;
    }
    member.skillTree = result.state;
    const stats = memberStats(this.content, member);
    member.hp = Math.min(member.hp, stats.maxHp);
    member.mp = Math.min(member.mp, stats.maxMp);
    this.notify(`解锁天赋「${tree.nodes[nodeId]?.name ?? nodeId}」。`, 'success');
  }

  respecSkillTree(memberId: string): void {
    if (!this.state) {
      return;
    }
    const member = findMember(this.state, memberId);
    const tree = this.content.skillTrees?.[memberId];
    if (!member || !tree || !member.skillTree) {
      return;
    }
    const refunded = skillTreeSpentPoints(tree, member.skillTree);
    if (refunded <= 0) {
      this.notify('还没有投入天赋点。', 'info');
      return;
    }
    member.skillTree = respecSkillTreeIn(tree, member.skillTree);
    const stats = memberStats(this.content, member);
    member.hp = Math.min(member.hp, stats.maxHp);
    member.mp = Math.min(member.mp, stats.maxMp);
    this.notify(`已重置天赋，返还 ${refunded} 点。`, 'info');
  }

  /** 制作一个配方；材料/金币不足时不会产生副作用。 */
  craftItem(recipeId: string): void {
    if (!this.state) {
      return;
    }
    const recipe = this.content.recipes?.[recipeId];
    if (!recipe) {
      return;
    }
    const result = craftRecipe(recipe, {
      countItem: (itemId) => countItem(this.state!, itemId),
      addItem: (itemId, count) => addItem(this.state!, this.content, itemId, count),
      removeItem: (itemId, count) => removeItem(this.state!, itemId, count),
      getGold: () => this.state!.gold,
      spendGold: (amount) => {
        if (this.state!.gold < amount) {
          return false;
        }
        this.state!.gold -= amount;
        return true;
      },
      addGold: (amount) => {
        this.state!.gold += amount;
      },
    });
    if (!result.ok) {
      this.notify(
        result.failure === 'gold' ? '金币不足，无法制作。' : '材料不足，无法制作。',
        'warning',
      );
      return;
    }
    const output = this.content.items[recipe.output.itemId];
    this.state.updatedAt = this.now();
    this.notify(
      `制作了「${output?.name ?? recipe.output.itemId}」×${Math.max(
        1,
        recipe.output.count,
      )}。`,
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
    this.battleSystem = new BattleSystem({
      content: this.content,
      state: this.state,
      encounter,
      seed: battleSeed,
      applyEffects: (effects) => this.applyEffects(effects),
      notify: (text, tone) => this.notify(text, tone),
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

  finishBattle(): { outcome: 'victory' | 'fled' | 'defeat'; boss: boolean } | null {
    if (!this.battleSystem) {
      return null;
    }
    const boss = this.battleSystem.battle.boss;
    const phase = this.battleSystem.battle.phase;
    if (phase === 'victory' || phase === 'fled') {
      this.battleSystem = null;
      this.mode = 'explore';
      this.pushGameEvent({ type: 'battle-end', outcome: phase });
      return { outcome: phase, boss };
    }
    if (phase === 'defeat') {
      this.mode = 'gameover';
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
    this.ensureShopStock(shop.id);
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
    const shop = this.content.shops[this.shop.id];
    const item = this.content.items[itemId];
    if (!shop || !item) {
      return;
    }
    const entry = findShopEntry(shop, itemId);
    if (!entry) {
      return;
    }
    const amount = Math.max(1, Math.min(99, Math.floor(count)));
    const stock = this.ensureShopStock(shop.id);
    const available = shopStockOf(shop, stock, itemId);
    if (available !== null && amount > available) {
      this.notify(`「${item.name}」库存不足。`, 'warning');
      return;
    }
    const total = shopBuyPrice(shop, item, entry) * amount;
    if (this.state.gold < total) {
      this.notify('金币不足。', 'warning');
      return;
    }
    this.state.gold -= total;
    addItem(this.state, this.content, itemId, amount);
    const nextStock = takeShopStock(shop, stock, itemId, amount);
    if (nextStock && this.state.shopStocks) {
      this.state.shopStocks[shop.id] = nextStock;
    }
    this.notify(`购买了「${item.name}」×${amount}。`, 'success');
  }

  shopSell(itemId: string, count = 1): void {
    if (!this.state || !this.shop) {
      return;
    }
    const shop = this.content.shops[this.shop.id];
    const item = this.content.items[itemId];
    if (!shop || !item || item.sellable === false || item.price <= 0) {
      this.notify('该物品无法出售。', 'warning');
      return;
    }
    const amount = Math.max(1, Math.min(99, Math.floor(count)));
    if (freeCount(this.state, itemId) < amount) {
      this.notify('没有可出售的数量（装备中的物品不可出售）。', 'warning');
      return;
    }
    if (!removeItem(this.state, itemId, amount)) {
      return;
    }
    const income = shopSellPrice(shop, item) * amount;
    this.state.gold += income;
    this.notify(`出售了「${item.name}」×${amount}，获得 ${income} 金币。`, 'success');
  }

  private ensureShopStock(shopId: string) {
    if (!this.state) {
      return undefined;
    }
    const shop = this.content.shops[shopId];
    if (!shop) {
      return undefined;
    }
    const stocks = this.state.shopStocks ?? (this.state.shopStocks = {});
    const stock = resolveShopStock(shop, stocks[shop.id], this.state.time.day);
    stocks[shop.id] = stock;
    return stock;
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
    const state = this.state;
    return {
      ready,
      mode: this.mode,
      party: state ? this.buildPartyViews(state.party) : [],
      reserve: state ? this.buildPartyViews(state.reserve) : [],
      gold: state?.gold ?? 0,
      inventory: state ? inventoryEntries(state, this.content) : [],
      quickSlots: state
        ? buildQuickSlots(inventoryEntries(state, this.content), 4).map((entry) => ({
            item: entry.item,
            count: entry.count,
          }))
        : [],
      skillTrees: this.content.skillTrees,
      crafting: state ? this.buildCraftingViews() : [],
      quests: state ? this.buildQuestViews() : [],
      achievements: state ? this.buildAchievementViews() : [],
      bestiary: state ? this.buildBestiaryViews() : [],
      locationName: state ? this.content.maps[state.currentMap]?.name ?? state.currentMap : '',
      mapId: state?.currentMap,
      mapWidth: state ? this.content.maps[state.currentMap]?.width : undefined,
      mapHeight: state ? this.content.maps[state.currentMap]?.height : undefined,
      playerTile: state ? { x: state.playerX, y: state.playerY } : undefined,
      clock: clockView(
        state?.time ?? createGameTime(this.timeConfig),
        this.timeConfig,
      ),
      weather: state
        ? weatherView(state.weather, this.content.rules.weather)
        : null,
      playtime: state?.playtime ?? 0,
      dialogue: this.buildDialogueView(),
      battle: this.battleSystem?.getView() ?? null,
      shop: state ? this.buildShopView() : null,
      saveSlots,
      settings: this.getSettings(),
      notification: this.notification,
      ending: this.ending,
      hasSaves,
      menuTab: this.menuTab,
    };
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

  private buildAchievementViews(): AchievementView[] {
    if (!this.state) {
      return [];
    }
    const context = {
      flags: this.state.flags,
      kills: this.state.kills,
      countItem: (itemId: string) => countItem(this.state!, itemId),
      quests: this.state.quests,
    };
    return buildAchievementViewsFrom(this.content.achievements, this.state.achievements, context).map(
      (view) => ({
        id: view.def.id,
        title: view.def.title,
        description: view.def.description,
        hidden: Boolean(view.def.hidden),
        unlocked: view.unlocked,
        unlockedAt: view.unlockedAt,
        met: view.met,
      }),
    );
  }

  private buildBestiaryViews(): BestiaryView[] {
    if (!this.state) {
      return [];
    }
    return Object.entries(this.content.enemies).map(([enemyId, def]) => {
      const progress = bestiaryProgress(this.state!.bestiary, enemyId);
      return {
        enemyId,
        name: def.name,
        sprite: def.sprite,
        seen: progress.seen,
        defeated: progress.defeated,
        discovered: progress.discovered,
      };
    });
  }

  private buildPartyViews(members: PartyMemberState[]): PartyMemberView[] {
    if (!this.state) {
      return [];
    }
    return members.map((member) => {
      const character = this.content.characters[member.id];
      const stats = memberStats(this.content, member);
      return {
        id: member.id,
        name: character?.name ?? member.id,
        title: character?.title ?? '',
        level: member.level,
        exp: member.exp,
        expToNext: expToNext(member.level, this.content.rules.expCurve),
        hp: Math.max(0, Math.min(member.hp, stats.maxHp)),
        maxHp: stats.maxHp,
        mp: Math.max(0, Math.min(member.mp, stats.maxMp)),
        maxMp: stats.maxMp,
        stats,
        equipment: { ...member.equipment },
        skillTree: member.skillTree
          ? {
              points: member.skillTree.points,
              ranks: { ...member.skillTree.ranks },
            }
          : undefined,
        skills: getLearnedSkills(this.content, member),
        portrait: character?.portrait ?? 'hero',
        sprite: character?.sprite ?? 'hero',
        alive: member.hp > 0,
      };
    });
  }

  private buildQuestViews(): QuestView[] {
    if (!this.state) {
      return [];
    }
    const views: QuestView[] = [];
    for (const [questId, progress] of Object.entries(this.state.quests)) {
      const def = this.content.quests[questId];
      if (!def) {
        continue;
      }
      const stageIndex = Math.min(Math.max(0, progress.stage), def.stages.length - 1);
      const stage = def.stages[stageIndex];
      let requirement: QuestView['requirement'];
      if (stage?.requirement) {
        const req = stage.requirement;
        let current = 0;
        if (req.type === 'flag') {
          current = this.state.flags[req.flag] ? 1 : 0;
        } else if (req.type === 'item') {
          current = countItem(this.state, req.itemId);
        } else {
          current = this.state.kills[req.enemyId] ?? 0;
        }
        requirement = {
          label: req.label,
          current,
          target: req.type === 'flag' ? 1 : req.count,
        };
      }
      views.push({
        id: def.id,
        title: def.title,
        summary: def.summary,
        kind: def.kind,
        status: progress.status,
        stage: progress.stage,
        totalStages: def.stages.length,
        objective: progress.status === 'completed' ? '已完成' : (stage?.objective ?? ''),
        requirement,
        rewards: def.rewards,
      });
    }
    return views.sort((a, b) => {
      if (a.kind !== b.kind) {
        return a.kind === 'main' ? -1 : 1;
      }
      if (a.status !== b.status) {
        return a.status === 'active' ? -1 : 1;
      }
      return a.title.localeCompare(b.title, 'zh-CN');
    });
  }

  private buildDialogueView(): DialogueView | null {
    const current = this.dialogueRunner.current;
    if (this.mode !== 'dialogue' || !current) {
      return null;
    }
    const { def, node, nodeId } = current;
    const choices = this.dialogueRunner.choices();
    return {
      speaker: node.speaker ?? def.speaker ?? '',
      portrait: node.portrait !== undefined ? node.portrait : (def.portrait ?? null),
      text: node.text,
      choices: choices.map((choice) => choice.label),
      nodeId,
    };
  }

  private buildCraftingViews(): CraftingRecipeView[] {
    if (!this.state || !this.content.recipes) {
      return [];
    }
    const state = this.state;
    return Object.values(this.content.recipes)
      .flatMap((recipe) => {
        const output = this.content.items[recipe.output.itemId];
        if (!output) {
          return [];
        }
        const materials = recipe.materials.flatMap((material) => {
          const item = this.content.items[material.itemId];
          if (!item) {
            return [];
          }
          const required = Math.max(1, Math.round(material.count));
          const owned = countItem(state, material.itemId);
          return [{ item, required, owned, enough: owned >= required }];
        });
        const check = checkCrafting(recipe, {
          countItem: (itemId) => countItem(state, itemId),
          addItem: () => true,
          removeItem: () => true,
          getGold: () => state.gold,
          spendGold: () => true,
          addGold: () => undefined,
        });
        return [
          {
            id: recipe.id,
            name: recipe.name,
            description: recipe.description,
            output,
            outputCount: Math.max(1, Math.round(recipe.output.count)),
            gold: Math.max(0, recipe.gold ?? 0),
            materials,
            canCraft: check.ok,
            maxCrafts: check.maxCrafts,
          },
        ];
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  }

  private buildShopView(): ShopView | null {
    if (this.mode !== 'shop' || !this.shop || !this.state) {
      return null;
    }
    const shop = this.content.shops[this.shop.id];
    if (!shop) {
      return null;
    }
    const stock = resolveShopStock(
      shop,
      this.state.shopStocks?.[shop.id],
      this.state.time.day,
    );
    const buy = shopEntries(shop).flatMap((entry) => {
      const item = this.content.items[entry.itemId];
      if (!item) {
        return [];
      }
      return [
        {
          item,
          price: shopBuyPrice(shop, item, entry),
          owned: countItem(this.state!, item.id),
          stock: shopStockOf(shop, stock, item.id) ?? undefined,
        },
      ];
    });
    const sell = inventoryEntries(this.state, this.content)
      .filter((entry) => entry.item.sellable !== false && entry.item.price > 0)
      .map((entry) => ({
        item: entry.item,
        price: shopSellPrice(shop, entry.item),
        owned: freeCount(this.state!, entry.item.id),
      }));
    return {
      id: shop.id,
      name: shop.name,
      buy,
      sell,
      gold: this.state.gold,
    };
  }

  private buildEnding(): EndingView {
    const state = this.state;
    const leader = state?.party[0];
    const leaderLevel = leader?.level ?? 1;
    const questsCompleted = state
      ? Object.values(state.quests).filter((quest) => quest.status === 'completed').length
      : 0;
    return {
      title: this.content.rules.ending?.title ?? `${this.content.name} · 完`,
      paragraphs: this.content.rules.ending?.paragraphs ?? [],
      stats: {
        playtime: state?.playtime ?? 0,
        leaderLevel,
        gold: state?.gold ?? 0,
        questsCompleted,
      },
    };
  }
}

