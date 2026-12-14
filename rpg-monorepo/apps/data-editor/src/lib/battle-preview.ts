import type { EncounterDef, PartyMemberState, RpgContentPack } from '@sylvie/types';
import { chooseAutoBattleAction, TurnBattle } from '@sylvie/rpg-combat';
import type { BattleHooks, BattlePartyMember } from '@sylvie/rpg-combat';
import {
  addExpToMember,
  createBattleContent,
  getLearnedSkills,
  memberStats,
} from '@sylvie/rpg-session';

import { MAX_PREVIEW_ENEMIES, PREVIEW_BACKGROUNDS } from './battle-preview-types';
import type { BattlePreviewInput, BattlePreviewResult } from './battle-preview-types';

const MAX_STEPS = 500;

function buildPreviewMemberStates(
  content: RpgContentPack,
  level: number,
): PartyMemberState[] {
  const safeLevel = Math.max(1, Math.min(content.rules.maxLevel, Math.round(level) || 1));
  return Object.values(content.characters)
    .slice(0, content.rules.maxParty)
    .map((character) => {
      const member: PartyMemberState = {
        id: character.id,
        level: safeLevel,
        exp: 0,
        hp: 0,
        mp: 0,
        equipment: {
          weapon: character.initialEquipment.weapon ?? null,
          armor: character.initialEquipment.armor ?? null,
          accessory: character.initialEquipment.accessory ?? null,
        },
      };
      const stats = memberStats(content, member);
      return { ...member, hp: stats.maxHp, mp: stats.maxMp };
    });
}

function buildPreviewMembers(
  content: RpgContentPack,
  members: PartyMemberState[],
): BattlePartyMember[] {
  return members.map((member) => {
    const character = content.characters[member.id];
    const stats = memberStats(content, member);
    return {
      id: member.id,
      name: character?.name ?? member.id,
      portrait: character?.portrait ?? 'hero',
      sprite: character?.sprite ?? 'hero',
      level: member.level,
      stats,
      hp: Math.min(member.hp, stats.maxHp),
      mp: Math.min(member.mp, stats.maxMp),
      skills: getLearnedSkills(content, member),
    };
  });
}

export function buildPreviewParty(
  content: RpgContentPack,
  level: number,
): BattlePartyMember[] {
  return buildPreviewMembers(content, buildPreviewMemberStates(content, level));
}

function buildEncounter(
  content: RpgContentPack,
  input: BattlePreviewInput,
): EncounterDef | { error: string } {
  const selections = (input.enemies ?? [])
    .map((entry) => ({
      enemyId: typeof entry.enemyId === 'string' ? entry.enemyId : '',
      count: Number(entry.count),
    }))
    .filter((entry) => entry.enemyId && Number.isFinite(entry.count) && entry.count > 0);
  if (selections.length === 0) {
    return { error: '至少选择一种敌人' };
  }
  const ids: string[] = [];
  for (const selection of selections) {
    if (!content.enemies[selection.enemyId]) {
      return { error: `敌人不存在：${selection.enemyId}` };
    }
    const count = Math.min(MAX_PREVIEW_ENEMIES, Math.max(1, Math.floor(selection.count)));
    for (let index = 0; index < count; index += 1) {
      ids.push(selection.enemyId);
    }
  }
  if (ids.length > MAX_PREVIEW_ENEMIES) {
    return { error: `预览最多支持 ${MAX_PREVIEW_ENEMIES} 名敌人` };
  }
  const boss = ids.some((id) => content.enemies[id]?.boss);
  const background = PREVIEW_BACKGROUNDS.includes(input.background)
    ? input.background
    : 'plains';
  return {
    id: 'battle_preview',
    enemies: ids,
    background,
    boss,
    noFlee: boss,
    intro: `战斗预览：${ids
      .map((id) => content.enemies[id]?.name ?? id)
      .join('、')}！`,
  };
}

/**
 * 用当前编辑中的内容表跑一场自动战斗。
 * 不写存档、不发奖励，只返回战斗日志与双方状态，供内容作者快速校验数值。
 */
export function runBattlePreview(
  content: RpgContentPack,
  input: BattlePreviewInput,
): BattlePreviewResult | { error: string } {
  const encounter = buildEncounter(content, input);
  if ('error' in encounter) {
    return encounter;
  }
  const memberStates = buildPreviewMemberStates(content, input.level);
  if (memberStates.length === 0) {
    return { error: '内容包中没有可用角色' };
  }
  const party = buildPreviewMembers(content, memberStates);
  const seed = Number.isFinite(input.seed) ? Math.abs(Math.floor(input.seed)) : 1;
  const inventory = new Map(
    (content.initial.inventory ?? []).map((stack) => [stack.itemId, stack.count]),
  );
  const hooks: BattleHooks = {
    countItem: (itemId) => inventory.get(itemId) ?? 0,
    consumeItem: (itemId) => {
      const count = inventory.get(itemId) ?? 0;
      if (count <= 0) {
        return false;
      }
      inventory.set(itemId, count - 1);
      return true;
    },
    refundItem: (itemId) => {
      inventory.set(itemId, (inventory.get(itemId) ?? 0) + 1);
    },
    addGold: () => undefined,
    recordKill: () => undefined,
    grantDrop: () => undefined,
    grantExperience: (amount) => {
      const levelUps: { memberId: string; name: string; level: number }[] = [];
      for (const member of memberStates) {
        const result = addExpToMember(content, member, amount);
        for (const level of result.levels) {
          levelUps.push({
            memberId: member.id,
            name: content.characters[member.id]?.name ?? member.id,
            level,
          });
        }
      }
      return { party: buildPreviewMembers(content, memberStates), levelUps };
    },
    syncParty: (members) => {
      for (const update of members) {
        const member = memberStates.find((entry) => entry.id === update.id);
        if (member) {
          member.hp = update.hp;
          member.mp = update.mp;
        }
      }
    },
    applyEffects: () => undefined,
    setFlag: () => undefined,
    notify: () => undefined,
  };

  const battle = new TurnBattle({
    encounter,
    party,
    seed,
    content: createBattleContent(content),
    hooks,
  });

  let steps = 0;
  while (battle.battle.phase === 'command' && steps < MAX_STEPS) {
    const view = battle.getView();
    if (!view.actorId) {
      battle.choose({ type: 'defend' });
      steps += 1;
      continue;
    }
    const before = `${view.round}:${view.actorId}`;
    battle.choose(chooseAutoBattleAction(view));
    steps += 1;
    const after = battle.getView();
    if (
      battle.battle.phase === 'command' &&
      `${after.round}:${after.actorId}` === before
    ) {
      battle.choose({ type: 'defend' });
      steps += 1;
    }
  }

  const view = battle.getView();
  return {
    outcome: view.phase,
    finished: view.phase !== 'command',
    rounds: view.round,
    steps,
    log: view.log,
    rewards: view.rewards,
    party: view.party,
    enemies: view.enemies,
  };
}
