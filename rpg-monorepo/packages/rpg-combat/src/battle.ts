import type {
  BattleAction,
  BattleEnemyView,
  BattleEvent,
  BattleLogEntry,
  BattleLogTone,
  BattleModifiers,
  BattlePartyView,
  BattlePhase,
  BattleRewardView,
  BattleView,
  Element,
  PartyRow,
  EncounterDef,
  EnemyDef,
  GameEffect,
  ItemDef,
  SkillDef,
  Stats,
  StatusEffectDef,
  StatusApplicationDef,
} from '@sylvie/types';

import { rollDrops } from '@sylvie/rpg-items';
import { createRng, pickWeighted } from '@sylvie/rpg-random';
import {
  applyActiveStatus,
  hasActiveStatus,
  removeActiveStatus,
  statusDamageMultiplier,
  statusEffectiveStats,
  statusPreventsAction,
  statusPreventsSkills,
  statusViews,
  tickActiveStatuses,
} from '@sylvie/rpg-status';
import type { ActiveStatusState, StatusRegistry } from '@sylvie/rpg-status';

import { chooseAutoBattleAction } from './auto-battle';
import { enemyPhaseActions, resolveEnemyPhase } from './phases';

export type BattleTone = 'info' | 'success' | 'warning';

/** 进入战斗时的队伍快照；由游戏侧从存档状态构建 */
export interface BattlePartyMember {
  id: string;
  name: string;
  portrait: string;
  sprite: string;
  /** 战斗站位；缺省前排 */
  row?: PartyRow;
  /** 伙伴/召唤物：由引擎自动行动，不占用玩家指令 */
  guest?: boolean;
  level: number;
  stats: Stats;
  hp: number;
  mp: number;
  skills: SkillDef[];
}

/** 战斗内容只读查询；框架不关心数据来自 JSON、TS 还是数据库 */
export interface BattleContent {
  getSkill(id: string): SkillDef | undefined;
  getItem(id: string): ItemDef | undefined;
  getEnemy(id: string): EnemyDef | undefined;
  getStatusEffect?(id: string): StatusEffectDef | undefined;
}

export interface BattleRewardUpdate {
  party: BattlePartyMember[];
  levelUps: { memberId: string; name: string; level: number }[];
}

/** 战斗对宿主状态的副作用；由游戏侧实现并写回存档状态 */
export interface BattleHooks {
  countItem(itemId: string): number;
  consumeItem(itemId: string): boolean;
  refundItem(itemId: string): void;
  addGold(amount: number): void;
  recordKill(enemyId: string): void;
  grantDrop(itemId: string, count: number): void;
  grantExperience(amount: number): BattleRewardUpdate;
  syncParty(members: { id: string; hp: number; mp: number }[]): void;
  applyEffects(effects: GameEffect[]): void;
  setFlag(flag: string): void;
  notify(text: string, tone?: BattleTone): void;
}

export interface TurnBattleOptions {
  encounter: EncounterDef;
  party: BattlePartyMember[];
  seed: number;
  content: BattleContent;
  hooks: BattleHooks;
  /** 天气等环境修正 */
  modifiers?: BattleModifiers;
}

export interface BattleCombatant {
  id: string;
  side: 'party' | 'enemy';
  memberId?: string;
  enemyId?: string;
  name: string;
  portrait: string;
  sprite: string;
  row?: PartyRow;
  level: number;
  stats: Stats;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
  alive: boolean;
  defending: boolean;
  statuses: ActiveStatusState[];
  skills: SkillDef[];
  /** 技能冷却剩余回合：skillId -> rounds */
  cooldowns: Record<string, number>;
  /** 伙伴/召唤物：自动行动，不参与玩家指令 */
  guest?: boolean;
  weakness?: Element;
  resist?: Element;
  /** 当前战术阶段索引；-1 表示尚未进入任何阶段 */
  phaseIndex?: number;
  phaseName?: string;
  exp: number;
  gold: number;
}

export interface BattleRuntime {
  encounterId: string;
  encounter: EncounterDef;
  round: number;
  phase: BattlePhase;
  party: BattleCombatant[];
  enemies: BattleCombatant[];
  commands: Map<string, BattleAction>;
  actorId: string | null;
  log: BattleLogEntry[];
  logSeq: number;
  rewards: BattleRewardView | null;
  boss: boolean;
  canFlee: boolean;
}

/** 基础攻击的伪技能，便于统一处理敌人普攻 */
const BASIC_ATTACK: SkillDef = {
  id: 'basic_attack',
  name: '攻击',
  description: '',
  mpCost: 0,
  target: 'enemy',
  kind: 'physical',
  element: 'physical',
  power: 1,
  icon: 'physical',
};

/** 旧内容只写 poisonChance 时的毒状态回退；新内容应在 statusEffects 中定义。 */
const FALLBACK_POISON_STATUS: StatusEffectDef = {
  id: 'poison',
  name: '中毒',
  description: '每回合损失少量 HP。',
  icon: 'antidote',
  duration: 3,
  tickDamageRatio: 0.06,
};

function alive(list: BattleCombatant[]): BattleCombatant[] {
  return list.filter((combatant) => combatant.alive);
}

function firstAlive(list: BattleCombatant[]): BattleCombatant | null {
  return list.find((combatant) => combatant.alive) ?? null;
}

function indexOf(list: BattleCombatant[], target: BattleCombatant | null): number {
  return target ? list.indexOf(target) : -1;
}

function validTargetIndex(
  list: BattleCombatant[],
  target: BattleCombatant | null,
): number | null {
  const index = indexOf(list, target);
  return index >= 0 ? index : null;
}

/**
 * 通用回合制战斗引擎。
 *
 * 只依赖 BattlePartyMember / BattleContent / BattleHooks 三个注入点：
 * - 战斗内容：技能、道具、敌人数据；
 * - 宿主钩子：背包、金币、经验、剧情效果、HP/MP 回写；
 * - 初始队伍快照。
 *
 * 因此可以原样复用到其它回合制 RPG，只需提供新的内容表与宿主适配器。
 */
export class TurnBattle {
  readonly battle: BattleRuntime;
  private readonly rng: () => number;
  private readonly content: BattleContent;
  private readonly hooks: BattleHooks;
  private readonly modifiers: BattleModifiers;
  private readonly pendingItems = new Map<string, string>();
  private readonly statusRegistry: StatusRegistry = {};
  private events: BattleEvent[] = [];

  constructor(options: TurnBattleOptions) {
    this.rng = createRng(options.seed >>> 0);
    this.content = options.content;
    this.hooks = options.hooks;
    this.modifiers = options.modifiers ?? {};

    const party = this.buildParty(options.party);
    const enemies = this.buildEnemies(options.encounter);
    this.battle = {
      encounterId: options.encounter.id,
      encounter: options.encounter,
      round: 1,
      phase: 'command',
      party,
      enemies,
      commands: new Map(),
      actorId: firstAlive(party.filter((member) => !member.guest))?.id ?? null,
      log: [],
      logSeq: 1,
      rewards: null,
      boss: Boolean(options.encounter.boss),
      canFlee: !options.encounter.noFlee && !options.encounter.boss,
    };
    this.log(
      options.encounter.intro ??
        `遭遇了 ${enemies.map((enemy) => enemy.name).join('、')}！`,
      'system',
    );
    if (this.modifiers.ambush === 'party') {
      this.log('先制攻击！我方抢得首回合先手。', 'system');
    } else if (this.modifiers.ambush === 'enemy') {
      this.log('遭到偷袭！敌方抢得首回合先手。', 'system');
    }
    if (!this.battle.actorId) {
      this.finishDefeat();
    }
  }

  // ------------------------------------------------------------------
  // 初始化
  // ------------------------------------------------------------------

  private buildParty(members: BattlePartyMember[]): BattleCombatant[] {
    return members.map((member) => {
      const hp = Math.max(0, Math.min(member.hp, member.stats.maxHp));
      return {
        id: member.id,
        side: 'party',
        memberId: member.id,
        name: member.name,
        portrait: member.portrait,
        sprite: member.sprite,
        row: member.row ?? 'front',
        guest: member.guest,
        level: member.level,
        stats: member.stats,
        hp,
        mp: Math.max(0, Math.min(member.mp, member.stats.maxMp)),
        maxHp: member.stats.maxHp,
        maxMp: member.stats.maxMp,
        alive: hp > 0,
        defending: false,
        statuses: [],
        skills: member.skills,
        cooldowns: {},
        exp: 0,
        gold: 0,
      };
    });
  }

  private buildEnemies(encounter: EncounterDef): BattleCombatant[] {
    const counts = new Map<string, number>();
    for (const enemyId of encounter.enemies) {
      counts.set(enemyId, (counts.get(enemyId) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    return encounter.enemies.map((enemyId, index) => {
      const def = this.content.getEnemy(enemyId);
      const total = counts.get(enemyId) ?? 1;
      const seenIndex = (seen.get(enemyId) ?? 0) + 1;
      seen.set(enemyId, seenIndex);
      const suffix = total > 1 ? ` ${String.fromCharCode(64 + seenIndex)}` : '';
      const stats = def?.stats ?? {
        maxHp: 20,
        maxMp: 0,
        attack: 5,
        defense: 2,
        magic: 2,
        spirit: 2,
        speed: 4,
        luck: 1,
      };
      return {
        id: `enemy-${index + 1}-${enemyId}`,
        side: 'enemy',
        enemyId,
        name: `${def?.name ?? enemyId}${suffix}`,
        portrait: '',
        sprite: def?.sprite ?? enemyId,
        level: 1,
        stats,
        hp: stats.maxHp,
        mp: stats.maxMp,
        maxHp: stats.maxHp,
        maxMp: stats.maxMp,
        alive: true,
        defending: false,
        statuses: [],
        skills: (def?.actions ?? [])
          .map((action) => this.content.getSkill(action.skillId))
          .filter((skill): skill is SkillDef => Boolean(skill)),
        cooldowns: {},
        weakness: def?.weakness,
        resist: def?.resist,
        phaseIndex: -1,
        exp: def?.exp ?? 0,
        gold: def?.gold ?? 0,
      };
    });
  }

  // ------------------------------------------------------------------
  // 对外：指令与视图
  // ------------------------------------------------------------------

  takeEvents(): BattleEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  choose(action: BattleAction): BattleEvent[] {
    this.events = [];
    if (this.battle.phase !== 'command') {
      return [];
    }
    const actor = this.currentActor();
    if (!actor) {
      this.advanceActor();
      return this.takeEvents();
    }

    switch (action.type) {
      case 'attack': {
        const target = this.resolveOpponentTarget(actor, action.targetIndex);
        if (!target) {
          return [];
        }
        this.battle.commands.set(actor.id, {
          type: 'attack',
          targetIndex: indexOf(this.opponentsOf(actor), target),
        });
        break;
      }
      case 'skill': {
        const skill = actor.skills.find((entry) => entry.id === action.skillId);
        if (!skill) {
          return [];
        }
        if (statusPreventsSkills(actor.statuses, this.statusRegistry)) {
          this.hooks.notify(`${actor.name} 处于沉默状态，无法使用技能。`, 'warning');
          return [];
        }
        if ((actor.cooldowns[skill.id] ?? 0) > 0) {
          this.hooks.notify(
            `「${skill.name}」还需 ${actor.cooldowns[skill.id]} 回合冷却。`,
            'warning',
          );
          return [];
        }
        if (actor.mp < skill.mpCost) {
          this.hooks.notify(`${actor.name} 的 MP 不足。`, 'warning');
          return [];
        }
        if (skill.kind === 'guard') {
          this.useGuardSkill(actor, skill);
          this.advanceActor();
          return this.takeEvents();
        }
        const targetIndex = this.normalizeSkillTarget(actor, skill, action.targetIndex);
        if (
          targetIndex === null &&
          skill.target !== 'all-enemies' &&
          skill.target !== 'all-allies'
        ) {
          this.hooks.notify('没有合适的目标。', 'warning');
          return [];
        }
        this.battle.commands.set(actor.id, {
          type: 'skill',
          skillId: skill.id,
          targetIndex: targetIndex ?? undefined,
        });
        break;
      }
      case 'item': {
        const item = this.content.getItem(action.itemId);
        if (
          !item ||
          !item.usableInBattle ||
          this.hooks.countItem(item.id) <= 0
        ) {
          this.hooks.notify('无法使用该道具。', 'warning');
          return [];
        }
        const targetIndex = this.normalizeItemTarget(actor, item, action.targetIndex);
        if (targetIndex === null) {
          this.hooks.notify('没有合适的目标。', 'warning');
          return [];
        }
        if (!this.hooks.consumeItem(item.id)) {
          return [];
        }
        this.pendingItems.set(actor.id, item.id);
        this.battle.commands.set(actor.id, {
          type: 'item',
          itemId: item.id,
          targetIndex: targetIndex ?? undefined,
        });
        break;
      }
      case 'defend': {
        actor.defending = true;
        this.battle.commands.set(actor.id, { type: 'defend' });
        this.log(`${actor.name} 举起了防御姿态。`, 'info');
        this.emit({
          type: 'status',
          actorId: actor.id,
          targetId: actor.id,
          status: 'defend',
        });
        break;
      }
      case 'flee': {
        if (!this.battle.canFlee) {
          this.hooks.notify('这场战斗无法逃跑！', 'warning');
          return [];
        }
        this.battle.commands.set(actor.id, { type: 'flee' });
        break;
      }
      default:
        return [];
    }

    this.advanceActor();
    return this.takeEvents();
  }

  getView(): BattleView {
    const actor = this.currentActor();
    const enemies: BattleEnemyView[] = this.battle.enemies.map((enemy) => ({
      instanceId: enemy.id,
      enemyId: enemy.enemyId ?? '',
      name: enemy.name,
      sprite: enemy.sprite,
      hp: enemy.hp,
      maxHp: enemy.maxHp,
      alive: enemy.alive,
      weakness: enemy.weakness,
      statuses: statusViews(enemy.statuses, this.statusRegistry),
      phase: enemy.phaseName,
    }));
    const party: BattlePartyView[] = this.battle.party.map((member) => ({
      id: member.id,
      name: member.name,
      portrait: member.portrait,
      row: member.row ?? 'front',
      ...(member.guest ? { guest: true, icon: member.sprite } : {}),
      level: member.level,
      hp: member.hp,
      maxHp: member.maxHp,
      mp: member.mp,
      maxMp: member.maxMp,
      alive: member.alive,
      defending: member.defending,
      poison: hasActiveStatus(member.statuses, 'poison'),
      statuses: statusViews(member.statuses, this.statusRegistry),
      skills: member.skills,
      cooldowns: { ...member.cooldowns },
    }));
    return {
      phase: this.battle.phase,
      round: this.battle.round,
      actorId: actor?.id ?? null,
      actorName: actor?.name ?? null,
      enemies,
      party,
      log: [...this.battle.log],
      background: this.battle.encounter.background,
      canFlee: this.battle.canFlee,
      boss: this.battle.boss,
      rewards: this.battle.rewards,
      modifiers: this.modifiers,
    };
  }

  // ------------------------------------------------------------------
  // 目标校验
  // ------------------------------------------------------------------

  private currentActor(): BattleCombatant | null {
    if (!this.battle.actorId || this.battle.phase !== 'command') {
      return null;
    }
    return this.battle.party.find((member) => member.id === this.battle.actorId) ?? null;
  }

  private opponentsOf(actor: BattleCombatant): BattleCombatant[] {
    return actor.side === 'party' ? this.battle.enemies : this.battle.party;
  }

  private alliesOf(actor: BattleCombatant): BattleCombatant[] {
    return actor.side === 'party' ? this.battle.party : this.battle.enemies;
  }

  private statusDef(statusId: string): StatusEffectDef {
    const cached = this.statusRegistry[statusId];
    if (cached) {
      return cached;
    }
    const defined =
      this.content.getStatusEffect?.(statusId) ??
      (statusId === 'poison' ? FALLBACK_POISON_STATUS : undefined) ?? {
        id: statusId,
        name: statusId,
        description: '',
        icon: 'buff',
        duration: 1,
      };
    this.statusRegistry[statusId] = defined;
    return defined;
  }

  private combatantStats(combatant: BattleCombatant): Stats {
    return statusEffectiveStats(
      combatant.stats,
      combatant.statuses,
      this.statusRegistry,
    );
  }

  private applyStatus(
    actor: BattleCombatant,
    target: BattleCombatant,
    statusId: string,
    duration?: number,
  ): void {
    if (!target.alive) {
      return;
    }
    const def = this.statusDef(statusId);
    target.statuses = applyActiveStatus(
      target.statuses,
      def,
      this.battle.round,
      duration,
    );
    this.emit({
      type: 'status',
      actorId: actor.id,
      targetId: target.id,
      status: statusId,
    });
    this.log(`${target.name} 获得了「${def.name}」状态。`, 'system');
  }

  private applySkillStatuses(
    actor: BattleCombatant,
    target: BattleCombatant,
    skill: SkillDef,
  ): void {
    if (!target.alive) {
      return;
    }
    const applications: StatusApplicationDef[] = [...(skill.inflicts ?? [])];
    if (skill.poisonChance !== undefined) {
      applications.push({
        statusId: 'poison',
        chance: skill.poisonChance,
        duration: 3,
      });
    }
    for (const application of applications) {
      if (this.rng() < (application.chance ?? 1)) {
        this.applyStatus(actor, target, application.statusId, application.duration);
      }
    }
  }

  private applyStatusTicks(): void {
    for (const combatant of [...this.battle.party, ...this.battle.enemies]) {
      if (!combatant.alive || combatant.statuses.length === 0) {
        continue;
      }
      const result = tickActiveStatuses(
        combatant.statuses,
        this.statusRegistry,
        this.battle.round,
        combatant.maxHp,
      );
      combatant.statuses = result.statuses;
      if (result.totalDamage > 0) {
        const amount = Math.min(combatant.hp, result.totalDamage);
        combatant.hp = Math.max(0, combatant.hp - amount);
        this.emit({
          type: 'status-damage',
          targetId: combatant.id,
          amount,
          status: result.ticks.find((tick) => tick.damage > 0)?.statusId ?? 'status',
        });
        this.log(`${combatant.name} 受到 ${amount} 点状态伤害。`, 'damage');
        if (combatant.hp <= 0) {
          combatant.alive = false;
          this.log(`${combatant.name} 倒下了。`, 'system');
          this.emit({ type: 'defeat', targetId: combatant.id });
        }
      }
      if (combatant.alive && result.totalHeal > 0) {
        const healed = Math.min(combatant.maxHp - combatant.hp, result.totalHeal);
        if (healed > 0) {
          combatant.hp += healed;
          this.emit({
            type: 'heal',
            actorId: combatant.id,
            targetId: combatant.id,
            amount: healed,
            revived: false,
          });
          this.log(`${combatant.name} 恢复了 ${healed} 点 HP。`, 'heal');
        }
      }
      for (const tick of result.ticks) {
        if (tick.expired) {
          this.log(`${combatant.name} 的「${tick.name}」状态解除了。`, 'info');
        }
      }
    }
  }

  private resolveOpponentTarget(
    actor: BattleCombatant,
    index: number,
  ): BattleCombatant | null {
    const opponents = this.opponentsOf(actor);
    const candidate = opponents[index];
    if (candidate?.alive) {
      return candidate;
    }
    return firstAlive(opponents);
  }

  private normalizeSkillTarget(
    actor: BattleCombatant,
    skill: SkillDef,
    targetIndex: number | undefined,
  ): number | null {
    const allies = this.alliesOf(actor);
    const opponents = this.opponentsOf(actor);
    if (skill.target === 'enemy') {
      return validTargetIndex(
        opponents,
        this.resolveOpponentTarget(actor, targetIndex ?? 0),
      );
    }
    if (skill.target === 'ally') {
      const candidate = targetIndex === undefined ? undefined : allies[targetIndex];
      const target =
        skill.kind === 'revive'
          ? candidate ?? allies.find((member) => !member.alive) ?? null
          : candidate?.alive
            ? candidate
            : firstAlive(allies);
      return validTargetIndex(allies, target);
    }
    if (skill.target === 'self') {
      return validTargetIndex(allies, actor);
    }
    return null;
  }

  private normalizeItemTarget(
    actor: BattleCombatant,
    item: ItemDef,
    targetIndex: number | undefined,
  ): number | null {
    if (item.damage !== undefined) {
      const opponents = this.opponentsOf(actor);
      return validTargetIndex(
        opponents,
        this.resolveOpponentTarget(actor, targetIndex ?? 0),
      );
    }
    const allies = this.alliesOf(actor);
    return validTargetIndex(allies, this.chooseItemTarget(actor, item, targetIndex));
  }

  private chooseItemTarget(
    actor: BattleCombatant,
    item: ItemDef,
    targetIndex: number | undefined,
  ): BattleCombatant | null {
    const allies = this.alliesOf(actor);
    const candidate = targetIndex === undefined ? undefined : allies[targetIndex];
    const hasHeal =
      item.healHp !== undefined || item.healMp !== undefined || item.curePoison === true;
    if (hasHeal) {
      if (candidate && (candidate.alive || (item.reviveRatio ?? 0) > 0)) {
        return candidate;
      }
      return firstAlive(allies) ?? allies.find((member) => !member.alive) ?? null;
    }
    if ((item.reviveRatio ?? 0) > 0) {
      if (candidate && !candidate.alive) {
        return candidate;
      }
      return allies.find((member) => !member.alive) ?? null;
    }
    return candidate?.alive ? candidate : firstAlive(allies);
  }

  // ------------------------------------------------------------------
  // 守卫技能
  // ------------------------------------------------------------------

  private useGuardSkill(actor: BattleCombatant, skill: SkillDef): void {
    actor.mp = Math.max(0, actor.mp - skill.mpCost);
    this.applyCooldown(actor, skill);
    const targets = this.alliesOf(actor).filter((target) => target.alive);
    for (const target of targets) {
      target.defending = true;
      this.emit({
        type: 'status',
        actorId: actor.id,
        targetId: target.id,
        status: 'defend',
      });
      this.applySkillStatuses(actor, target, skill);
    }
    this.log(`${actor.name} 使用了「${skill.name}」，守护了全体队友。`, 'info');
  }

  // ------------------------------------------------------------------
  // 回合推进
  // ------------------------------------------------------------------

  private advanceActor(): void {
    if (this.battle.phase !== 'command') {
      return;
    }
    const living = alive(this.battle.party).filter((member) => !member.guest);
    const next = living.find(
      (member) =>
        !this.battle.commands.has(member.id) &&
        !statusPreventsAction(member.statuses, this.statusRegistry),
    );
    if (next) {
      this.battle.actorId = next.id;
      return;
    }
    this.battle.actorId = null;
    this.resolveRound();
  }

  private resolveRound(): void {
    if (this.battle.phase !== 'command') {
      return;
    }
    this.log(`—— 第 ${this.battle.round} 回合 ——`, 'system');
    this.refreshEnemyPhases();

    interface OrderedAction {
      actor: BattleCombatant;
      action: BattleAction;
      speed: number;
    }

    const ambushBonus = (side: BattleCombatant['side']): number =>
      this.battle.round === 1 && this.modifiers.ambush === side ? 1000 : 0;
    const actions: OrderedAction[] = [];
    for (const member of this.battle.party) {
      if (!member.alive || member.guest) {
        continue;
      }
      const action = this.battle.commands.get(member.id);
      if (!action) {
        continue;
      }
      actions.push({
        actor: member,
        action,
        speed: this.combatantStats(member).speed + this.rng() * 4 + ambushBonus('party'),
      });
    }
    for (const guest of this.battle.party) {
      if (
        !guest.guest ||
        !guest.alive ||
        statusPreventsAction(guest.statuses, this.statusRegistry)
      ) {
        continue;
      }
      actions.push({
        actor: guest,
        action: this.guestAction(guest),
        speed: this.combatantStats(guest).speed + this.rng() * 4 + ambushBonus('party'),
      });
    }
    for (const enemy of this.battle.enemies) {
      if (!enemy.alive || statusPreventsAction(enemy.statuses, this.statusRegistry)) {
        continue;
      }
      actions.push({
        actor: enemy,
        action: this.chooseEnemyAction(enemy),
        speed: this.combatantStats(enemy).speed + this.rng() * 4 + ambushBonus('enemy'),
      });
    }
    actions.sort((a, b) => b.speed - a.speed);

    for (const ordered of actions) {
      if (this.battle.phase !== 'command') {
        break;
      }
      if (!ordered.actor.alive) {
        continue;
      }
      if (statusPreventsAction(ordered.actor.statuses, this.statusRegistry)) {
        this.log(`${ordered.actor.name} 处于无法行动状态，跳过了行动。`, 'info');
        continue;
      }
      this.resolveAction(ordered.actor, ordered.action);
      if (this.allEnemiesDead()) {
        this.finishVictory();
        return;
      }
      if (this.allPartyDead()) {
        this.finishDefeat();
        return;
      }
    }

    if (this.battle.phase !== 'command') {
      return;
    }
    this.applyStatusTicks();
    if (this.allEnemiesDead()) {
      this.finishVictory();
      return;
    }
    if (this.allPartyDead()) {
      this.finishDefeat();
      return;
    }
    this.refundPendingItems();
    this.tickCooldowns();
    this.beginNextRound();
  }

  private beginNextRound(): void {
    this.battle.commands.clear();
    for (const combatant of [...this.battle.party, ...this.battle.enemies]) {
      combatant.defending = false;
    }
    this.battle.round += 1;
    const living = alive(this.battle.party);
    if (living.length === 0) {
      this.battle.actorId = null;
      this.finishDefeat();
      return;
    }
    const next = living.find(
      (member) => !statusPreventsAction(member.statuses, this.statusRegistry),
    );
    this.battle.actorId = next?.id ?? null;
    if (!next) {
      // 全队无法行动时自动推进回合，等待状态结束。
      this.resolveRound();
    }
  }

  // ------------------------------------------------------------------
  // 敌方 AI
  // ------------------------------------------------------------------

  /** 检查敌人是否跨过 HP 阈值，进入新的战术阶段 */
  private refreshEnemyPhases(): void {
    for (const enemy of this.battle.enemies) {
      if (!enemy.alive || !enemy.enemyId) {
        continue;
      }
      const def = this.content.getEnemy(enemy.enemyId);
      if (!def?.phases || def.phases.length === 0) {
        continue;
      }
      const index = resolveEnemyPhase(
        def.phases,
        enemy.hp / Math.max(1, enemy.maxHp),
      );
      if (index <= (enemy.phaseIndex ?? -1)) {
        continue;
      }
      const phase = def.phases[index];
      if (!phase) {
        continue;
      }
      enemy.phaseIndex = index;
      enemy.phaseName = phase.name;
      if (phase.weakness) {
        enemy.weakness = phase.weakness;
      }
      if (phase.resist) {
        enemy.resist = phase.resist;
      }
      this.log(
        phase.message ?? `${enemy.name} 进入了「${phase.name ?? phase.id}」阶段！`,
        'system',
      );
    }
  }

  /** 伙伴自动行动：复用通用自动战斗策略，把当前视角切换为伙伴 */
  private guestAction(guest: BattleCombatant): BattleAction {
    const view = this.getView();
    return chooseAutoBattleAction({
      ...view,
      actorId: guest.id,
      actorName: guest.name,
    });
  }

  private chooseEnemyAction(enemy: BattleCombatant): BattleAction {
    const def = enemy.enemyId ? this.content.getEnemy(enemy.enemyId) : undefined;
    const skillEntries = def ? enemyPhaseActions(def, enemy.phaseIndex ?? -1) : [];
    const available = skillEntries.filter((entry) => {
      const skill = this.content.getSkill(entry.skillId);
      return Boolean(skill) && (skill ? (enemy.cooldowns[skill.id] ?? 0) <= 0 : false);
    });
    let skill: SkillDef | null = null;
    if (
      available.length > 0 &&
      !statusPreventsSkills(enemy.statuses, this.statusRegistry) &&
      this.rng() > 0.4
    ) {
      const picked = pickWeighted(this.rng, available, (entry) => entry.weight);
      if (picked) {
        skill = this.content.getSkill(picked.skillId) ?? null;
      }
    }
    if (skill) {
      return {
        type: 'skill',
        skillId: skill.id,
        targetIndex: this.enemyTargetIndex(enemy, skill),
      };
    }
    return { type: 'attack', targetIndex: this.pickPartyTarget() };
  }

  private enemyTargetIndex(enemy: BattleCombatant, skill: SkillDef): number {
    if (skill.target === 'all-enemies') {
      return 0;
    }
    if (skill.target === 'ally' || skill.target === 'all-allies' || skill.target === 'self') {
      const allies = this.battle.enemies;
      return indexOf(allies, firstAlive(allies) ?? enemy);
    }
    return this.pickPartyTarget();
  }

  private pickPartyTarget(): number {
    const living = alive(this.battle.party);
    if (living.length === 0) {
      return 0;
    }
    const front = living.filter((member) => member.row !== 'back');
    const pool = front.length > 0 ? front : living;
    const target = pool[Math.min(pool.length - 1, Math.floor(this.rng() * pool.length))];
    return target ? this.battle.party.indexOf(target) : 0;
  }

  // ------------------------------------------------------------------
  // 行动结算
  // ------------------------------------------------------------------

  private resolveAction(actor: BattleCombatant, action: BattleAction): void {
    switch (action.type) {
      case 'attack': {
        const target = this.resolveOpponentTarget(actor, action.targetIndex);
        if (target) {
          this.dealDamage(actor, target, BASIC_ATTACK);
        }
        return;
      }
      case 'defend':
        actor.defending = true;
        return;
      case 'flee':
        this.tryFlee();
        return;
      case 'skill': {
        const skill = this.content.getSkill(action.skillId);
        if (!skill) {
          return;
        }
        if (actor.side === 'party' && actor.mp < skill.mpCost) {
          this.log(`${actor.name} 的 MP 不足，无法施展「${skill.name}」。`, 'info');
          return;
        }
        if (actor.side === 'party') {
          actor.mp = Math.max(0, actor.mp - skill.mpCost);
        }
        this.resolveSkill(actor, skill, action.targetIndex);
        return;
      }
      case 'item': {
        const item = this.content.getItem(action.itemId);
        this.pendingItems.delete(actor.id);
        if (!item) {
          return;
        }
        this.resolveItem(actor, item, action.targetIndex);
        return;
      }
    }
  }

  private tryFlee(): void {
    const partySpeed =
      alive(this.battle.party).reduce(
        (sum, member) => sum + this.combatantStats(member).speed,
        0,
      ) / Math.max(1, alive(this.battle.party).length);
    const enemySpeed =
      alive(this.battle.enemies).reduce(
        (sum, enemy) => sum + this.combatantStats(enemy).speed,
        0,
      ) / Math.max(1, alive(this.battle.enemies).length);
    const chance = Math.max(0.15, Math.min(0.85, 0.45 + (partySpeed - enemySpeed) * 0.01));
    const success = this.rng() < chance;
    this.emit({ type: 'escape', success });
    if (success) {
      this.log('成功逃跑了！', 'system');
      this.refundPendingItems();
      this.syncPartyToHost();
      this.battle.phase = 'fled';
      this.battle.actorId = null;
    } else {
      this.log('逃跑失败！', 'info');
    }
  }

  private resolveSkill(actor: BattleCombatant, skill: SkillDef, targetIndex?: number): void {
    this.log(`${actor.name} 使用了「${skill.name}」！`, 'info');
    this.applyCooldown(actor, skill);
    const targets = this.targetsForSkill(actor, skill, targetIndex);
    for (const target of targets) {
      if (!target) {
        continue;
      }
      let hit = true;
      if (skill.kind === 'heal') {
        this.healTarget(actor, target, skill);
      } else if (skill.kind === 'revive') {
        this.reviveTarget(actor, target, skill.power);
      } else if (skill.kind === 'guard') {
        target.defending = true;
        this.emit({
          type: 'status',
          actorId: actor.id,
          targetId: target.id,
          status: 'defend',
        });
      } else {
        hit = this.dealDamage(actor, target, skill);
      }
      if (hit) {
        this.applySkillStatuses(actor, target, skill);
      }
    }
  }

  private targetsForSkill(
    actor: BattleCombatant,
    skill: SkillDef,
    targetIndex?: number,
  ): BattleCombatant[] {
    const opponents = this.opponentsOf(actor);
    const allies = this.alliesOf(actor);
    switch (skill.target) {
      case 'enemy': {
        const target = this.resolveOpponentTarget(actor, targetIndex ?? 0);
        return target ? [target] : [];
      }
      case 'all-enemies':
        return alive(opponents);
      case 'ally': {
        if (skill.kind === 'revive') {
          const candidate = targetIndex === undefined ? undefined : allies[targetIndex];
          const target =
            candidate && !candidate.alive ? candidate : allies.find((member) => !member.alive);
          return target ? [target] : [];
        }
        const candidate = targetIndex === undefined ? undefined : allies[targetIndex];
        const target = candidate?.alive ? candidate : firstAlive(allies);
        return target ? [target] : [];
      }
      case 'all-allies':
        return alive(allies);
      case 'self':
        return [actor];
      default:
        return [];
    }
  }

  private dealDamage(actor: BattleCombatant, target: BattleCombatant, skill: SkillDef): boolean {
    if (!target.alive) {
      return false;
    }
    const accuracy = Math.max(
      0.05,
      Math.min(1, (skill.accuracy ?? 0.95) + (this.modifiers.accuracyModifier ?? 0)),
    );
    if (this.rng() > accuracy) {
      this.emit({
        type: 'attack',
        actorId: actor.id,
        targetId: target.id,
        amount: 0,
        crit: false,
        missed: true,
        element: skill.element,
      });
      this.log(`${target.name} 闪避了 ${actor.name} 的攻击。`, 'info');
      return false;
    }
    const actorStats = this.combatantStats(actor);
    const targetStats = this.combatantStats(target);
    const critChance = Math.min(
      0.5,
      0.05 + actorStats.luck * 0.004 + (skill.critBonus ?? 0),
    );
    const crit = this.rng() < critChance;
    const variance = 0.9 + this.rng() * 0.2;
    let raw =
      skill.kind === 'magic'
        ? actorStats.magic * skill.power - targetStats.spirit * 0.5
        : actorStats.attack * skill.power - targetStats.defense * 0.7;
    raw = Math.max(1, raw);
    raw *= variance;
    raw *= this.elementMultiplier(target, skill.element);
    raw *= this.environmentElementMultiplier(skill.element);
    raw *= this.rowDamageMultiplier(actor, target, skill);
    raw *= statusDamageMultiplier(target.statuses, this.statusRegistry);
    if (target.defending) {
      raw *= 0.5;
    }
    if (crit) {
      raw *= 1.6;
    }
    const amount = Math.max(1, Math.round(raw));
    target.hp = Math.max(0, target.hp - amount);
    if (target.hp <= 0) {
      target.alive = false;
    }
    this.emit({
      type: 'attack',
      actorId: actor.id,
      targetId: target.id,
      amount,
      crit,
      missed: false,
      element: skill.element,
    });
    this.log(
      `${actor.name} 攻击 ${target.name}，造成 ${amount} 点伤害${crit ? '（暴击！）' : ''}。`,
      'damage',
    );
    if (!target.alive) {
      this.log(`${target.name} 倒下了。`, 'system');
      this.emit({ type: 'defeat', targetId: target.id });
    }
    return true;
  }

  private healTarget(actor: BattleCombatant, target: BattleCombatant, skill: SkillDef): void {
    if (!target.alive) {
      return;
    }
    const variance = 0.9 + this.rng() * 0.2;
    const actorStats = this.combatantStats(actor);
    const raw = Math.max(
      1,
      actorStats.magic * skill.power + actorStats.spirit * 0.3 + 12,
    );
    const amount = Math.min(target.maxHp - target.hp, Math.round(raw * variance));
    if (amount <= 0) {
      this.log(`${target.name} 的 HP 已经满了。`, 'info');
      return;
    }
    target.hp = Math.min(target.maxHp, target.hp + amount);
    this.emit({
      type: 'heal',
      actorId: actor.id,
      targetId: target.id,
      amount,
      revived: false,
    });
    this.log(`${target.name} 回复了 ${amount} 点 HP。`, 'heal');
  }

  private reviveTarget(actor: BattleCombatant, target: BattleCombatant, ratio: number): void {
    if (target.alive) {
      return;
    }
    target.alive = true;
    target.hp = Math.max(1, Math.round(target.maxHp * ratio));
    this.emit({
      type: 'heal',
      actorId: actor.id,
      targetId: target.id,
      amount: target.hp,
      revived: true,
    });
    this.log(`${target.name} 重新站了起来！`, 'heal');
  }

  private resolveItem(actor: BattleCombatant, item: ItemDef, targetIndex?: number): void {
    this.log(`${actor.name} 使用了「${item.name}」。`, 'info');
    if (item.damage !== undefined) {
      const targets = item.damageAll
        ? alive(this.opponentsOf(actor))
        : [this.resolveOpponentTarget(actor, targetIndex ?? 0)].filter(
            (target): target is BattleCombatant => Boolean(target),
          );
      for (const target of targets) {
        const variance = 0.9 + this.rng() * 0.2;
        const actorStats = this.combatantStats(actor);
        const targetStats = this.combatantStats(target);
        let raw = Math.max(
          1,
          item.damage + actorStats.magic * 0.4 - targetStats.defense * 0.3,
        );
        raw *= variance * this.elementMultiplier(target, item.damageElement ?? 'physical');
        raw *= statusDamageMultiplier(target.statuses, this.statusRegistry);
        if (target.defending) {
          raw *= 0.5;
        }
        const amount = Math.max(1, Math.round(raw));
        target.hp = Math.max(0, target.hp - amount);
        if (target.hp <= 0) {
          target.alive = false;
        }
        this.emit({
          type: 'attack',
          actorId: actor.id,
          targetId: target.id,
          amount,
          crit: false,
          missed: false,
          element: item.damageElement ?? 'physical',
        });
        this.log(`${target.name} 受到了 ${amount} 点伤害。`, 'damage');
        if (!target.alive) {
          this.log(`${target.name} 倒下了。`, 'system');
          this.emit({ type: 'defeat', targetId: target.id });
        }
      }
      return;
    }

    const target = this.chooseItemTarget(actor, item, targetIndex);
    if (!target) {
      return;
    }
    if (!target.alive && (item.reviveRatio ?? 0) > 0) {
      target.alive = true;
      target.hp = Math.max(1, Math.round(target.maxHp * (item.reviveRatio ?? 0.5)));
      this.emit({
        type: 'heal',
        actorId: actor.id,
        targetId: target.id,
        amount: target.hp,
        revived: true,
      });
      this.log(`${target.name} 重新站了起来！`, 'heal');
    }
    if (!target.alive) {
      return;
    }
    const hpAmount = item.healHp ?? 0;
    if (hpAmount > 0) {
      const healed = Math.min(target.maxHp - target.hp, hpAmount);
      if (healed > 0) {
        target.hp += healed;
        this.emit({
          type: 'heal',
          actorId: actor.id,
          targetId: target.id,
          amount: healed,
          revived: false,
        });
        this.log(`${target.name} 回复了 ${healed} 点 HP。`, 'heal');
      }
    }
    const mpAmount = item.healMp ?? 0;
    if (mpAmount > 0) {
      const healed = Math.min(target.maxMp - target.mp, mpAmount);
      if (healed > 0) {
        target.mp += healed;
        this.log(`${target.name} 回复了 ${healed} 点 MP。`, 'heal');
      }
    }
    const cures = new Set(item.curesStatuses ?? []);
    if (item.curePoison) {
      cures.add('poison');
    }
    for (const statusId of cures) {
      if (hasActiveStatus(target.statuses, statusId)) {
        target.statuses = removeActiveStatus(target.statuses, statusId);
        this.log(`${target.name} 的「${this.statusDef(statusId).name}」状态解除了。`, 'heal');
      }
    }
  }

  /** 后排降低物理输出与承受；魔法/治疗不受影响 */
  private rowDamageMultiplier(
    actor: BattleCombatant,
    target: BattleCombatant,
    skill: SkillDef,
  ): number {
    if (skill.kind !== 'physical') {
      return 1;
    }
    const dealt = actor.row === 'back' ? 0.75 : 1;
    const taken = target.row === 'back' ? 0.8 : 1;
    return dealt * taken;
  }

  private applyCooldown(actor: BattleCombatant, skill: SkillDef): void {
    if (skill.cooldown && skill.cooldown > 0) {
      actor.cooldowns[skill.id] = Math.floor(skill.cooldown);
    }
  }

  private tickCooldowns(): void {
    for (const combatant of [...this.battle.party, ...this.battle.enemies]) {
      for (const [skillId, remaining] of Object.entries(combatant.cooldowns)) {
        if (remaining <= 1) {
          delete combatant.cooldowns[skillId];
        } else {
          combatant.cooldowns[skillId] = remaining - 1;
        }
      }
    }
  }

  private environmentElementMultiplier(element: Element): number {
    return Math.max(0, this.modifiers.elementDamage?.[element] ?? 1);
  }

  private elementMultiplier(target: BattleCombatant, element: Element): number {
    if (target.weakness === element) {
      return 1.5;
    }
    if (target.resist === element) {
      return 0.5;
    }
    return 1;
  }

  // ------------------------------------------------------------------
  // 胜负与奖励
  // ------------------------------------------------------------------

  private allEnemiesDead(): boolean {
    return this.battle.enemies.every((enemy) => !enemy.alive);
  }

  private allPartyDead(): boolean {
    return this.battle.party.every((member) => !member.alive);
  }

  private finishVictory(): void {
    if (this.battle.phase !== 'command') {
      return;
    }
    this.refundPendingItems();
    this.battle.phase = 'victory';
    this.battle.actorId = null;
    this.syncPartyToHost();

    const enemies = this.battle.enemies;
    const exp = enemies.reduce((sum, enemy) => sum + enemy.exp, 0);
    const gold = enemies.reduce((sum, enemy) => sum + enemy.gold, 0);

    this.hooks.addGold(gold);
    for (const enemy of enemies) {
      if (enemy.enemyId) {
        this.hooks.recordKill(enemy.enemyId);
      }
    }

    const dropped = new Map<string, number>();
    for (const enemy of enemies) {
      const def = enemy.enemyId ? this.content.getEnemy(enemy.enemyId) : undefined;
      for (const itemId of rollDrops(this.rng, def?.drops)) {
        this.hooks.grantDrop(itemId, 1);
        dropped.set(itemId, (dropped.get(itemId) ?? 0) + 1);
      }
    }

    const expUpdate = this.hooks.grantExperience(exp);
    const levelUps: BattleRewardView['levelUps'] = [];
    for (const update of expUpdate.levelUps) {
      levelUps.push({ name: update.name, level: update.level });
      this.emit({ type: 'levelup', memberId: update.memberId, level: update.level });
      this.log(`${update.name} 升到了 Lv.${update.level}！`, 'reward');
    }
    this.refreshPartyFromMembers(expUpdate.party);

    const items = [...dropped.entries()].map(([itemId, count]) => {
      const item = this.content.getItem(itemId);
      return {
        itemId,
        name: item?.name ?? itemId,
        count,
        icon: item?.icon ?? 'herb',
      };
    });

    this.battle.rewards = { exp, gold, items, levelUps };
    this.log(`战斗胜利！获得 ${exp} 点经验、${gold} 金币。`, 'reward');
    if (items.length > 0) {
      this.log(
        `获得道具：${items.map((entry) => `${entry.name}×${entry.count}`).join('、')}。`,
        'reward',
      );
    }

    if (this.battle.encounter.victoryFlag) {
      this.hooks.setFlag(this.battle.encounter.victoryFlag);
    }
    const effects = this.battle.encounter.victoryEffects;
    if (effects && effects.length > 0) {
      this.hooks.applyEffects(effects);
    }
    this.emit({ type: 'message', text: '战斗胜利！' });
  }

  private finishDefeat(): void {
    if (this.battle.phase !== 'command') {
      return;
    }
    this.refundPendingItems();
    this.battle.phase = 'defeat';
    this.battle.actorId = null;
    for (const member of this.battle.party) {
      member.hp = 0;
      member.alive = false;
    }
    this.syncPartyToHost();
    this.log('队伍全灭……', 'system');
    this.emit({ type: 'message', text: '队伍全灭……' });
  }

  private refundPendingItems(): void {
    for (const itemId of this.pendingItems.values()) {
      this.hooks.refundItem(itemId);
    }
    this.pendingItems.clear();
  }

  private syncPartyToHost(): void {
    this.hooks.syncParty(
      this.battle.party
        .filter((combatant) => Boolean(combatant.memberId))
        .map((combatant) => ({
          id: combatant.memberId ?? combatant.id,
          hp: combatant.hp,
          mp: combatant.mp,
        })),
    );
  }

  private refreshPartyFromMembers(members: BattlePartyMember[]): void {
    const byId = new Map(members.map((member) => [member.id, member]));
    for (const combatant of this.battle.party) {
      const member = byId.get(combatant.id);
      if (!member) {
        continue;
      }
      combatant.level = member.level;
      combatant.stats = member.stats;
      combatant.maxHp = member.stats.maxHp;
      combatant.maxMp = member.stats.maxMp;
      combatant.hp = Math.min(member.hp, member.stats.maxHp);
      combatant.mp = Math.min(member.mp, member.stats.maxMp);
      combatant.alive = combatant.hp > 0;
    }
  }

  // ------------------------------------------------------------------
  // 日志 / 事件
  // ------------------------------------------------------------------

  private log(text: string, tone: BattleLogTone): void {
    this.battle.log.push({ id: this.battle.logSeq++, text, tone });
    if (this.battle.log.length > 100) {
      this.battle.log.splice(0, this.battle.log.length - 100);
    }
  }

  private emit(event: BattleEvent): void {
    this.events.push(event);
  }
}
