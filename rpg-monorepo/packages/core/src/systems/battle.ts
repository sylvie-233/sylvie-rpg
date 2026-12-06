import type {
  BattleAction,
  BattleEnemyView,
  BattleEvent,
  BattleLogEntry,
  BattleLogTone,
  BattlePartyView,
  BattlePhase,
  BattleRewardView,
  BattleView,
  Element,
  EncounterDef,
  GameEffect,
  GameState,
  ItemDef,
  SkillDef,
  Stats,
} from '@sylvie/types';

import { getCharacter } from '../data/characters';
import { getEnemy } from '../data/enemies';
import { getItem } from '../data/items';
import { getSkill } from '../data/skills';
import { createRng, pickWeighted } from '../rng';
import { addItem, countItem, removeItem } from './inventory';
import { addExpToMember, getLearnedSkills, memberStats } from './stats';

type Tone = 'info' | 'success' | 'warning';
type EffectApplier = (effects: GameEffect[]) => void;
type Notifier = (text: string, tone?: Tone) => void;

export interface BattleCombatant {
  id: string;
  side: 'party' | 'enemy';
  memberId?: string;
  enemyId?: string;
  name: string;
  portrait: string;
  sprite: string;
  level: number;
  stats: Stats;
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
  alive: boolean;
  defending: boolean;
  poisonTurns: number;
  skills: SkillDef[];
  weakness?: Element;
  resist?: Element;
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

function alive(list: BattleCombatant[]): BattleCombatant[] {
  return list.filter((combatant) => combatant.alive);
}

function firstAlive(list: BattleCombatant[]): BattleCombatant | null {
  return list.find((combatant) => combatant.alive) ?? null;
}

function indexOf(list: BattleCombatant[], target: BattleCombatant | null): number {
  return target ? list.indexOf(target) : -1;
}

/**
 * 回合制战斗系统。
 *
 * 流程：每名存活角色依次选择指令 → 按速度排序结算整回合 → 检查胜负。
 * 直接读写 GameState（背包、HP/MP、金币、击杀数、旗帜），胜利时通过回调应用剧情效果。
 */
export class BattleSystem {
  readonly battle: BattleRuntime;
  private readonly state: GameState;
  private readonly rng: () => number;
  private readonly applyEffects: EffectApplier;
  private readonly notify: Notifier;
  private readonly pendingItems = new Map<string, string>();
  private events: BattleEvent[] = [];

  constructor(options: {
    state: GameState;
    encounter: EncounterDef;
    seed: number;
    applyEffects?: EffectApplier;
    notify?: Notifier;
  }) {
    this.state = options.state;
    this.rng = createRng(options.seed >>> 0);
    this.applyEffects = options.applyEffects ?? (() => undefined);
    this.notify = options.notify ?? (() => undefined);

    const party = this.buildParty();
    const enemies = this.buildEnemies(options.encounter);
    this.battle = {
      encounterId: options.encounter.id,
      encounter: options.encounter,
      round: 1,
      phase: 'command',
      party,
      enemies,
      commands: new Map(),
      actorId: firstAlive(party)?.id ?? null,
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
    if (!this.battle.actorId) {
      this.finishDefeat();
    }
  }

  // ------------------------------------------------------------------
  // 初始化
  // ------------------------------------------------------------------

  private buildParty(): BattleCombatant[] {
    return this.state.party.map((member) => {
      const character = getCharacter(member.id);
      const stats = memberStats(member);
      const skills = getLearnedSkills(member);
      return {
        id: member.id,
        side: 'party',
        memberId: member.id,
        name: character?.name ?? member.id,
        portrait: character?.portrait ?? 'hero',
        sprite: character?.sprite ?? 'hero',
        level: member.level,
        stats,
        hp: Math.max(0, Math.min(member.hp, stats.maxHp)),
        mp: Math.max(0, Math.min(member.mp, stats.maxMp)),
        maxHp: stats.maxHp,
        maxMp: stats.maxMp,
        alive: member.hp > 0,
        defending: false,
        poisonTurns: 0,
        skills,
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
      const def = getEnemy(enemyId);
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
        poisonTurns: 0,
        skills: (def?.actions ?? [])
          .map((action) => getSkill(action.skillId))
          .filter((skill): skill is SkillDef => Boolean(skill)),
        weakness: def?.weakness,
        resist: def?.resist,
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
        if (actor.mp < skill.mpCost) {
          this.notify(`${actor.name} 的 MP 不足。`, 'warning');
          return [];
        }
        if (skill.kind === 'guard') {
          this.useGuardSkill(actor, skill);
          this.advanceActor();
          return this.takeEvents();
        }
        const targetIndex = this.normalizeSkillTarget(actor, skill, action.targetIndex);
        if (targetIndex === null && skill.target !== 'all-enemies' && skill.target !== 'all-allies') {
          this.notify('没有合适的目标。', 'warning');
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
        const item = getItem(action.itemId);
        if (!item || !item.usableInBattle || countItem(this.state, item.id) <= 0) {
          this.notify('无法使用该道具。', 'warning');
          return [];
        }
        const targetIndex = this.normalizeItemTarget(actor, item, action.targetIndex);
        if (targetIndex === null) {
          this.notify('没有合适的目标。', 'warning');
          return [];
        }
        if (!removeItem(this.state, item.id, 1)) {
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
        this.emit({ type: 'status', actorId: actor.id, targetId: actor.id, status: 'defend' });
        break;
      }
      case 'flee': {
        if (!this.battle.canFlee) {
          this.notify('这场战斗无法逃跑！', 'warning');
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
    }));
    const party: BattlePartyView[] = this.battle.party.map((member) => ({
      id: member.id,
      name: member.name,
      portrait: member.portrait,
      level: member.level,
      hp: member.hp,
      maxHp: member.maxHp,
      mp: member.mp,
      maxMp: member.maxMp,
      alive: member.alive,
      defending: member.defending,
      poison: member.poisonTurns > 0,
      skills: member.skills,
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
    };
  }

  // ------------------------------------------------------------------
  // 指令目标校验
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

  private resolveOpponentTarget(actor: BattleCombatant, index: number): BattleCombatant | null {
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
      return indexOf(opponents, this.resolveOpponentTarget(actor, targetIndex ?? 0));
    }
    if (skill.target === 'ally') {
      const candidate = targetIndex === undefined ? undefined : allies[targetIndex];
      const target =
        skill.kind === 'revive'
          ? candidate ?? allies.find((member) => !member.alive) ?? null
          : candidate?.alive
            ? candidate
            : firstAlive(allies);
      return indexOf(allies, target);
    }
    if (skill.target === 'self') {
      return indexOf(allies, actor);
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
      return indexOf(opponents, this.resolveOpponentTarget(actor, targetIndex ?? 0));
    }
    const allies = this.alliesOf(actor);
    return indexOf(allies, this.chooseItemTarget(actor, item, targetIndex));
  }

  private chooseItemTarget(
    actor: BattleCombatant,
    item: ItemDef,
    targetIndex: number | undefined,
  ): BattleCombatant | null {
    const allies = this.alliesOf(actor);
    const candidate = targetIndex === undefined ? undefined : allies[targetIndex];
    const hasHeal = item.healHp !== undefined || item.healMp !== undefined || item.curePoison === true;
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
    const targets = this.alliesOf(actor).filter((target) => target.alive);
    for (const target of targets) {
      target.defending = true;
      this.emit({
        type: 'status',
        actorId: actor.id,
        targetId: target.id,
        status: 'defend',
      });
    }
    this.log(`${actor.name} 使用了「${skill.name}」，守护了全体队友。`, 'info');
  }

  // ------------------------------------------------------------------
  // 命令推进与整回合结算
  // ------------------------------------------------------------------

  private advanceActor(): void {
    if (this.battle.phase !== 'command') {
      return;
    }
    const living = alive(this.battle.party);
    const next = living.find((member) => !this.battle.commands.has(member.id));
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

    interface OrderedAction {
      actor: BattleCombatant;
      action: BattleAction;
      speed: number;
    }

    const actions: OrderedAction[] = [];
    for (const member of this.battle.party) {
      if (!member.alive) {
        continue;
      }
      const action = this.battle.commands.get(member.id);
      if (!action) {
        continue;
      }
      actions.push({
        actor: member,
        action,
        speed: member.stats.speed + this.rng() * 4,
      });
    }
    for (const enemy of this.battle.enemies) {
      if (!enemy.alive) {
        continue;
      }
      actions.push({
        actor: enemy,
        action: this.chooseEnemyAction(enemy),
        speed: enemy.stats.speed + this.rng() * 4,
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
    this.applyPoison();
    if (this.allEnemiesDead()) {
      this.finishVictory();
      return;
    }
    if (this.allPartyDead()) {
      this.finishDefeat();
      return;
    }
    this.refundPendingItems();
    this.beginNextRound();
  }

  private beginNextRound(): void {
    this.battle.commands.clear();
    for (const combatant of [...this.battle.party, ...this.battle.enemies]) {
      combatant.defending = false;
    }
    this.battle.round += 1;
    const next = firstAlive(this.battle.party);
    this.battle.actorId = next?.id ?? null;
    if (!next) {
      this.finishDefeat();
    }
  }

  // ------------------------------------------------------------------
  // 敌方 AI
  // ------------------------------------------------------------------

  private chooseEnemyAction(enemy: BattleCombatant): BattleAction {
    const def = enemy.enemyId ? getEnemy(enemy.enemyId) : undefined;
    const skillEntries = def?.actions ?? [];
    let skill: SkillDef | null = null;
    if (skillEntries.length > 0 && this.rng() > 0.4) {
      const picked = pickWeighted(this.rng, skillEntries, (entry) => entry.weight);
      if (picked) {
        skill = getSkill(picked.skillId) ?? null;
      }
    }
    if (skill) {
      return {
        type: 'skill',
        skillId: skill.id,
        targetIndex: this.enemyTargetIndex(enemy, skill),
      };
    }
    const target = this.pickPartyTarget();
    return { type: 'attack', targetIndex: target };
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
    const target = living[Math.min(living.length - 1, Math.floor(this.rng() * living.length))];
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
      case 'defend': {
        actor.defending = true;
        return;
      }
      case 'flee': {
        this.tryFlee();
        return;
      }
      case 'skill': {
        const skill = getSkill(action.skillId);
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
        const item = getItem(action.itemId);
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
      alive(this.battle.party).reduce((sum, member) => sum + member.stats.speed, 0) /
      Math.max(1, alive(this.battle.party).length);
    const enemySpeed =
      alive(this.battle.enemies).reduce((sum, enemy) => sum + enemy.stats.speed, 0) /
      Math.max(1, alive(this.battle.enemies).length);
    const chance = Math.max(0.15, Math.min(0.85, 0.45 + (partySpeed - enemySpeed) * 0.01));
    const success = this.rng() < chance;
    this.emit({ type: 'escape', success });
    if (success) {
      this.log('成功逃跑了！', 'system');
      this.refundPendingItems();
      this.syncPartyToState();
      this.battle.phase = 'fled';
      this.battle.actorId = null;
    } else {
      this.log('逃跑失败！', 'info');
    }
  }

  private resolveSkill(actor: BattleCombatant, skill: SkillDef, targetIndex?: number): void {
    this.log(`${actor.name} 使用了「${skill.name}」！`, 'info');
    const targets = this.targetsForSkill(actor, skill, targetIndex);
    for (const target of targets) {
      if (!target) {
        continue;
      }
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
        this.dealDamage(actor, target, skill);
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
            candidate && !candidate.alive
              ? candidate
              : allies.find((member) => !member.alive);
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

  private dealDamage(actor: BattleCombatant, target: BattleCombatant, skill: SkillDef): void {
    if (!target.alive) {
      return;
    }
    const accuracy = skill.accuracy ?? 0.95;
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
      return;
    }
    const critChance = Math.min(0.5, 0.05 + actor.stats.luck * 0.004 + (skill.critBonus ?? 0));
    const crit = this.rng() < critChance;
    const variance = 0.9 + this.rng() * 0.2;
    let raw =
      skill.kind === 'magic'
        ? actor.stats.magic * skill.power - target.stats.spirit * 0.5
        : actor.stats.attack * skill.power - target.stats.defense * 0.7;
    raw = Math.max(1, raw);
    raw *= variance;
    raw *= this.elementMultiplier(target, skill.element);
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
      `${actor.name} 对 ${target.name} 造成 ${amount} 点伤害${crit ? '（暴击！）' : ''}。`,
      'damage',
    );
    if (!target.alive) {
      this.log(`${target.name} 倒下了。`, 'system');
      this.emit({ type: 'defeat', targetId: target.id });
      return;
    }
    if (skill.poisonChance !== undefined && this.rng() < skill.poisonChance) {
      target.poisonTurns = Math.max(target.poisonTurns, 3);
      this.emit({
        type: 'status',
        actorId: actor.id,
        targetId: target.id,
        status: 'poison',
      });
      this.log(`${target.name} 中毒了！`, 'system');
    }
  }

  private healTarget(actor: BattleCombatant, target: BattleCombatant, skill: SkillDef): void {
    if (!target.alive) {
      return;
    }
    const variance = 0.9 + this.rng() * 0.2;
    const raw = Math.max(
      1,
      actor.stats.magic * skill.power + actor.stats.spirit * 0.3 + 12,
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
        let raw = Math.max(1, item.damage + actor.stats.magic * 0.4 - target.stats.defense * 0.3);
        raw *= variance * this.elementMultiplier(target, item.damageElement ?? 'physical');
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
    if (item.curePoison && target.poisonTurns > 0) {
      target.poisonTurns = 0;
      this.log(`${target.name} 的毒被解除了。`, 'heal');
    }
  }

  private applyPoison(): void {
    for (const combatant of [...this.battle.party, ...this.battle.enemies]) {
      if (!combatant.alive || combatant.poisonTurns <= 0) {
        continue;
      }
      const amount = Math.max(1, Math.round(combatant.maxHp * 0.06));
      combatant.hp = Math.max(0, combatant.hp - amount);
      combatant.poisonTurns -= 1;
      this.emit({
        type: 'status-damage',
        targetId: combatant.id,
        amount,
        status: 'poison',
      });
      this.log(`${combatant.name} 受到 ${amount} 点毒素伤害。`, 'damage');
      if (combatant.hp <= 0) {
        combatant.alive = false;
        this.log(`${combatant.name} 倒下了。`, 'system');
        this.emit({ type: 'defeat', targetId: combatant.id });
      }
    }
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
    this.syncPartyToState();

    const enemies = this.battle.enemies;
    const exp = enemies.reduce((sum, enemy) => sum + enemy.exp, 0);
    const gold = enemies.reduce((sum, enemy) => sum + enemy.gold, 0);

    this.state.gold += gold;
    for (const enemy of enemies) {
      if (enemy.enemyId) {
        this.state.kills[enemy.enemyId] = (this.state.kills[enemy.enemyId] ?? 0) + 1;
      }
    }

    const dropped = new Map<string, number>();
    for (const enemy of enemies) {
      const def = enemy.enemyId ? getEnemy(enemy.enemyId) : undefined;
      for (const drop of def?.drops ?? []) {
        if (this.rng() < drop.chance) {
          addItem(this.state, drop.itemId, 1);
          dropped.set(drop.itemId, (dropped.get(drop.itemId) ?? 0) + 1);
        }
      }
    }

    const levelUps: BattleRewardView['levelUps'] = [];
    for (const member of this.state.party) {
      const expResult = addExpToMember(member, exp);
      for (const level of expResult.levels) {
        const name = getCharacter(member.id)?.name ?? member.id;
        levelUps.push({ name, level });
        this.emit({ type: 'levelup', memberId: member.id, level });
        this.log(`${name} 升到了 Lv.${level}！`, 'reward');
      }
    }

    this.syncPartyFromState();

    const items = [...dropped.entries()].map(([itemId, count]) => {
      const item = getItem(itemId);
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
      this.log(`获得道具：${items.map((entry) => `${entry.name}×${entry.count}`).join('、')}。`, 'reward');
    }

    if (this.battle.encounter.victoryFlag) {
      this.state.flags[this.battle.encounter.victoryFlag] = true;
    }
    const effects = this.battle.encounter.victoryEffects;
    if (effects && effects.length > 0) {
      this.applyEffects(effects);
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
    this.syncPartyToState();
    this.log('队伍全灭……', 'system');
    this.emit({ type: 'message', text: '队伍全灭……' });
  }

  private refundPendingItems(): void {
    for (const itemId of this.pendingItems.values()) {
      addItem(this.state, itemId, 1);
    }
    this.pendingItems.clear();
  }

  private syncPartyToState(): void {
    for (const combatant of this.battle.party) {
      if (!combatant.memberId) {
        continue;
      }
      const member = this.state.party.find((entry) => entry.id === combatant.memberId);
      if (member) {
        member.hp = combatant.hp;
        member.mp = combatant.mp;
      }
    }
  }

  private syncPartyFromState(): void {
    for (const combatant of this.battle.party) {
      if (!combatant.memberId) {
        continue;
      }
      const member = this.state.party.find((entry) => entry.id === combatant.memberId);
      if (!member) {
        continue;
      }
      const stats = memberStats(member);
      combatant.level = member.level;
      combatant.stats = stats;
      combatant.maxHp = stats.maxHp;
      combatant.maxMp = stats.maxMp;
      combatant.hp = Math.min(member.hp, stats.maxHp);
      combatant.mp = Math.min(member.mp, stats.maxMp);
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
