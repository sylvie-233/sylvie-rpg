import type { GameState, RpgContentPack } from '@sylvie/types';
import { createRng } from '@sylvie/rpg-random';
import { createGameTime, createWeatherState } from '@sylvie/rpg-world';

import { createPartyMember } from './adapters/stats';

/**
 * 二周目继承：保留等级、装备、背包、金币、成就与图鉴；
 * 重置主线/支线、旗帜、地图、时间与商店库存。
 */
export function createNewGamePlusState(
  content: RpgContentPack,
  previous: GameState,
  now = Date.now(),
): GameState {
  const previousMembers = [...previous.party, ...previous.reserve];
  const members = previousMembers.flatMap((member) => {
    const created = createPartyMember(content, member.id, member.level);
    if (!created) {
      return [];
    }
    created.exp = member.exp;
    created.equipment = { ...member.equipment };
    created.skillTree = member.skillTree
      ? {
          points: member.skillTree.points,
          ranks: { ...member.skillTree.ranks },
        }
      : undefined;
    return [created];
  });
  const activeCount = previous.party.length;
  const party = members.slice(0, activeCount);
  const reserve = members.slice(activeCount);

  const flags: Record<string, boolean> = {
    ...content.initial.flags,
    new_game_plus: true,
  };
  for (const member of members) {
    flags[`joined_${member.id}`] = true;
  }

  const quests: GameState['quests'] = {};
  for (const questId of content.initial.quests) {
    if (content.quests[questId]) {
      quests[questId] = { status: 'active', stage: 0 };
    }
  }

  return {
    version: content.rules.saveVersion,
    party,
    reserve,
    inventory: previous.inventory.map((entry) => ({ ...entry })),
    gold: previous.gold,
    flags,
    kills: {},
    quests,
    affinity: { ...(previous.affinity ?? {}) },
    custom: {},
    achievements: { ...previous.achievements },
    playedCutscenes: { ...(previous.playedCutscenes ?? {}) },
    bestiary: Object.fromEntries(
      Object.entries(previous.bestiary).map(([enemyId, record]) => [
        enemyId,
        { ...record },
      ]),
    ),
    shopStocks: {},
    puzzles: {},
    companions: {},
    worldObjects: {},
    visitedMaps: { [content.initial.mapId]: true },
    currentMap: content.initial.mapId,
    playerX: 1,
    playerY: 1,
    facing: 'down',
    time: createGameTime(content.rules.time),
    weather:
      createWeatherState(content.rules.weather, createRng(now >>> 0)) ?? undefined,
    playtime: 0,
    settings: { ...previous.settings },
    createdAt: now,
    updatedAt: now,
  };
}
