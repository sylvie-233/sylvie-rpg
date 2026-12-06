import type {
  BattleAction,
  BattleEvent,
  BattleView,
  EncounterDef,
  GameEffect,
  GameState,
} from '@sylvie/types';
import { markEnemyDefeated, TurnBattle } from '@sylvie/rpg-core';
import type {
  BattleContent,
  BattleHooks,
  BattlePartyMember,
  BattleRuntime,
} from '@sylvie/rpg-core';

import { getCharacter } from '../data/characters';
import { getEnemy } from '../data/enemies';
import { getItem } from '../data/items';
import { getSkill } from '../data/skills';
import { addItem, countItem, removeItem } from './inventory';
import { addExpToMember, getLearnedSkills, memberStats } from './stats';

/** 《月影物语》的战斗内容表；替换此对象即可复用通用战斗引擎 */
export const BATTLE_CONTENT: BattleContent = {
  getSkill,
  getItem,
  getEnemy,
};

/** 把存档中的队伍转换为通用战斗输入 */
export function buildBattleParty(state: GameState): BattlePartyMember[] {
  return state.party.map((member) => {
    const character = getCharacter(member.id);
    const stats = memberStats(member);
    return {
      id: member.id,
      name: character?.name ?? member.id,
      portrait: character?.portrait ?? 'hero',
      sprite: character?.sprite ?? 'hero',
      level: member.level,
      stats,
      hp: member.hp,
      mp: member.mp,
      skills: getLearnedSkills(member),
    };
  });
}

export interface BattleSystemOptions {
  state: GameState;
  encounter: EncounterDef;
  seed: number;
  applyEffects?: (effects: GameEffect[]) => void;
  notify?: (text: string, tone?: 'info' | 'success' | 'warning') => void;
}

/**
 * 本作的战斗适配器。
 * 真正的回合制规则在 @sylvie/rpg-core 的 TurnBattle；
 * 这里只负责把 GameState 接上内容表与副作用钩子。
 */
export class BattleSystem {
  private readonly turnBattle: TurnBattle;

  constructor(private readonly options: BattleSystemOptions) {
    const state = options.state;
    const hooks: BattleHooks = {
      countItem: (itemId) => countItem(state, itemId),
      consumeItem: (itemId) => removeItem(state, itemId, 1),
      refundItem: (itemId) => {
        addItem(state, itemId, 1);
      },
      addGold: (amount) => {
        state.gold += amount;
      },
      recordKill: (enemyId) => {
        state.kills[enemyId] = (state.kills[enemyId] ?? 0) + 1;
        markEnemyDefeated(state.bestiary, enemyId);
      },
      grantDrop: (itemId, count) => {
        addItem(state, itemId, count);
      },
      grantExperience: (amount) => {
        const levelUps: { memberId: string; name: string; level: number }[] = [];
        for (const member of state.party) {
          const result = addExpToMember(member, amount);
          for (const level of result.levels) {
            levelUps.push({
              memberId: member.id,
              name: getCharacter(member.id)?.name ?? member.id,
              level,
            });
          }
        }
        return { party: buildBattleParty(state), levelUps };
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
      party: buildBattleParty(state),
      seed: options.seed,
      content: BATTLE_CONTENT,
      hooks,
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

  /** 兼容旧测试/调用方：用于观察当前状态 */
  get state(): GameState {
    return this.options.state;
  }
}
