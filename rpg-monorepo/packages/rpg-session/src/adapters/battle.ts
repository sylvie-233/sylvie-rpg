import type {
  ActiveStatusState,
  BattleAction,
  BattleModifiers,
  BattleEvent,
  BattleView,
  EncounterDef,
  EnemyDef,
  GameEffect,
  GameState,
  RpgContentPack,
  Stats,
} from '@sylvie/types';
import {
  activeCompanionDef,
  companionAffection,
  companionStatBonuses,
} from '@sylvie/rpg-companion';
import { TurnBattle } from '@sylvie/rpg-combat';
import { markEnemyDefeated } from '@sylvie/rpg-progression';
import type {
  BattleContent,
  BattleHooks,
  BattlePartyMember,
  BattleRuntime,
} from '@sylvie/rpg-combat';

import { addItem, countItem, removeItem } from './inventory';
import { addExpToMember, getLearnedSkills, memberStats } from './stats';

export interface BattleContentOptions {
  /** 二周目等场景下的敌人属性倍率 */
  enemyStatsMultiplier?: number;
  expMultiplier?: number;
  goldMultiplier?: number;
}

function scaledEnemy(def: EnemyDef, options: BattleContentOptions): EnemyDef {
  const statMultiplier = options.enemyStatsMultiplier ?? 1;
  const expMultiplier = options.expMultiplier ?? 1;
  const goldMultiplier = options.goldMultiplier ?? 1;
  if (statMultiplier === 1 && expMultiplier === 1 && goldMultiplier === 1) {
    return def;
  }
  const stats = { ...def.stats } as Stats;
  for (const key of Object.keys(stats) as (keyof Stats)[]) {
    if (statMultiplier !== 1) {
      stats[key] = Math.max(0, Math.round(stats[key] * statMultiplier));
    }
  }
  return {
    ...def,
    stats,
    exp: Math.max(0, Math.round(def.exp * expMultiplier)),
    gold: Math.max(0, Math.round(def.gold * goldMultiplier)),
  };
}

/** 把内容包映射为通用战斗内容表 */
export function createBattleContent(
  content: RpgContentPack,
  options: BattleContentOptions = {},
): BattleContent {
  return {
    getSkill: (id: string) => content.skills[id],
    getItem: (id: string) => content.items[id],
    getEnemy: (id: string) => {
      const def = content.enemies[id];
      return def ? scaledEnemy(def, options) : undefined;
    },
    getStatusEffect: (id: string) => content.statusEffects?.[id],
  };
}

/** 把存档中的队伍转换为通用战斗输入 */
export function buildBattleParty(
  content: RpgContentPack,
  state: GameState,
): BattlePartyMember[] {
  const companionContext = {
    hasFlag: (flag: string) => Boolean(state.flags[flag]),
    isQuestCompleted: (questId: string) => state.quests[questId]?.status === 'completed',
    countItem: (itemId: string) => countItem(state, itemId),
  };
  const companion = activeCompanionDef(
    content.companions,
    state.companions,
    companionContext,
  );
  const aura = companionStatBonuses(
    companion,
    companion ? companionAffection(state.companions, companion.id) : 0,
  );
  const members: BattlePartyMember[] = state.party.map(
    (member: GameState['party'][number]) => {
      const character = content.characters[member.id];
      return {
        id: member.id,
        name: character?.name ?? member.id,
        portrait: character?.portrait ?? 'hero',
        sprite: character?.sprite ?? 'hero',
        row: member.row ?? 'front',
        level: member.level,
        stats: memberStats(content, member, aura),
        hp: member.hp,
        mp: member.mp,
        skills: getLearnedSkills(content, member),
      };
    },
  );
  if (companion?.battle) {
    const skills = (companion.battle.skills ?? [])
      .map((skillId) => content.skills[skillId])
      .filter((skill): skill is NonNullable<typeof skill> => Boolean(skill));
    members.push({
      id: `companion:${companion.id}`,
      name: companion.name,
      portrait: companion.portrait ?? 'hero',
      sprite: companion.icon,
      row: 'front',
      level: state.party[0]?.level ?? 1,
      stats: { ...companion.battle.stats },
      hp: companion.battle.stats.maxHp,
      mp: companion.battle.stats.maxMp,
      skills,
      guest: true,
    });
  }
  return members;
}

export interface BattleSystemOptions {
  content: RpgContentPack;
  state: GameState;
  encounter: EncounterDef;
  seed: number;
  applyEffects?: (effects: GameEffect[]) => void;
  notify?: (text: string, tone?: 'info' | 'success' | 'warning') => void;
  modifiers?: BattleModifiers;
}

/**
 * 战斗适配器：把 GameState 与 RpgContentPack 接到通用 TurnBattle。
 * 真正的回合制规则在 @sylvie/rpg-core，不依赖任何具体游戏内容。
 */
export class BattleSystem {
  private readonly turnBattle: TurnBattle;

  constructor(private readonly options: BattleSystemOptions) {
    const { content, state } = options;
    const difficulties = content.rules.difficulties;
    const difficultyId =
      state.settings.difficultyId ||
      content.rules.defaultDifficultyId ||
      (difficulties?.normal ? 'normal' : Object.keys(difficulties ?? {})[0]);
    const difficulty = difficultyId ? difficulties?.[difficultyId] : undefined;
    const ngPlus = state.flags.new_game_plus ? content.rules.newGamePlus : undefined;
    const hooks: BattleHooks = {
      countItem: (itemId) => countItem(state, itemId),
      consumeItem: (itemId) => removeItem(state, itemId, 1),
      refundItem: (itemId) => {
        addItem(state, content, itemId, 1);
      },
      addGold: (amount) => {
        state.gold += amount;
      },
      recordKill: (enemyId) => {
        state.kills[enemyId] = (state.kills[enemyId] ?? 0) + 1;
        markEnemyDefeated(state.bestiary, enemyId);
      },
      grantDrop: (itemId, count) => {
        addItem(state, content, itemId, count);
      },
      grantExperience: (amount) => {
        const levelUps: { memberId: string; name: string; level: number }[] = [];
        for (const member of state.party) {
          const result = addExpToMember(content, member, amount);
          for (const level of result.levels) {
            levelUps.push({
              memberId: member.id,
              name: content.characters[member.id]?.name ?? member.id,
              level,
            });
          }
        }
        return { party: buildBattleParty(content, state), levelUps };
      },
      syncParty: (members) => {
        for (const update of members) {
          const member = state.party.find((entry) => entry.id === update.id);
          if (member) {
            member.hp = update.hp;
            member.mp = update.mp;
          }
        }
      },
      applyEffects: (effects) => {
        options.applyEffects?.(effects);
      },
      setFlag: (flag) => {
        state.flags[flag] = true;
      },
      notify: (text, tone) => {
        options.notify?.(text, tone);
      },
    };

    this.turnBattle = new TurnBattle({
      encounter: options.encounter,
      party: buildBattleParty(content, state),
      seed: options.seed,
      content: createBattleContent(content, {
        enemyStatsMultiplier:
          (difficulty?.enemyStatsMultiplier ?? 1) *
          (ngPlus?.enemyStatsMultiplier ?? 1),
        expMultiplier:
          (difficulty?.expMultiplier ?? 1) * (ngPlus?.expMultiplier ?? 1),
        goldMultiplier:
          (difficulty?.goldMultiplier ?? 1) * (ngPlus?.goldMultiplier ?? 1),
      }),
      hooks,
      modifiers: options.modifiers,
    });
  }

  get battle(): BattleRuntime {
    return this.turnBattle.battle;
  }

  takeEvents(): BattleEvent[] {
    return this.turnBattle.takeEvents();
  }

  choose(action: BattleAction): BattleEvent[] {
    return this.turnBattle.choose(action);
  }

  getView(): BattleView {
    return this.turnBattle.getView();
  }

  /** 战斗结束时导出存活队伍成员的持续状态，供场景继续结算 */
  getPartyStatuses(): Record<string, ActiveStatusState[]> {
    return Object.fromEntries(
      this.battle.party.map((member) => [
        member.id,
        member.statuses.map((status) => ({ ...status })),
      ]),
    );
  }

  /** 兼容旧测试/调用方：用于观察当前状态 */
  get state(): GameState {
    return this.options.state;
  }
}
