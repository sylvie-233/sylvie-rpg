import { describe, expect, it } from 'vitest';

import { MOONLIT_CONTENT } from '../src';

describe('月影物语内容包完整性', () => {
  it('初始队伍、物品、金币、地图与任务引用有效', () => {
    const { initial, characters, items, maps, quests } = MOONLIT_CONTENT;
    expect(initial.party.length).toBeGreaterThan(0);
    for (const member of initial.party) {
      expect(characters[member.characterId]).toBeDefined();
    }
    for (const entry of initial.inventory) {
      expect(items[entry.itemId]).toBeDefined();
    }
    expect(maps[initial.mapId]).toBeDefined();
    for (const questId of initial.quests) {
      expect(quests[questId]).toBeDefined();
    }
  });

  it('角色初始装备、技能与成长数据有效', () => {
    for (const character of Object.values(MOONLIT_CONTENT.characters)) {
      for (const itemId of [
        character.initialEquipment.weapon,
        character.initialEquipment.armor,
        character.initialEquipment.accessory,
      ]) {
        if (itemId) {
          expect(MOONLIT_CONTENT.items[itemId]).toBeDefined();
        }
      }
      for (const skill of character.skills) {
        expect(MOONLIT_CONTENT.skills[skill.skillId]).toBeDefined();
      }
    }
  });

  it('遭遇、敌人技能、掉落与地图遭遇表引用有效', () => {
    for (const encounter of Object.values(MOONLIT_CONTENT.encounters)) {
      for (const enemyId of encounter.enemies) {
        expect(MOONLIT_CONTENT.enemies[enemyId]).toBeDefined();
      }
    }
    for (const enemy of Object.values(MOONLIT_CONTENT.enemies)) {
      for (const action of enemy.actions) {
        expect(MOONLIT_CONTENT.skills[action.skillId]).toBeDefined();
      }
      for (const drop of enemy.drops ?? []) {
        expect(MOONLIT_CONTENT.items[drop.itemId]).toBeDefined();
      }
    }
    for (const map of Object.values(MOONLIT_CONTENT.maps)) {
      for (const entry of map.encounters) {
        expect(MOONLIT_CONTENT.encounters[entry.encounterId]).toBeDefined();
      }
    }
  });

  it('商店、任务奖励与对话效果引用有效', () => {
    for (const shop of Object.values(MOONLIT_CONTENT.shops)) {
      const entries = shop.items?.length
        ? shop.items
        : (shop.itemIds ?? []).map((itemId) => ({ itemId }));
      for (const entry of entries) {
        expect(MOONLIT_CONTENT.items[entry.itemId]).toBeDefined();
      }
      if (shop.currencyItemId) {
        expect(MOONLIT_CONTENT.items[shop.currencyItemId]).toBeDefined();
      }
    }
    for (const enhancement of Object.values(MOONLIT_CONTENT.enhancements ?? {})) {
      expect(MOONLIT_CONTENT.items[enhancement.sourceItemId]).toBeDefined();
      expect(MOONLIT_CONTENT.items[enhancement.resultItemId]).toBeDefined();
      for (const material of enhancement.materials) {
        expect(MOONLIT_CONTENT.items[material.itemId]).toBeDefined();
      }
    }
    for (const quest of Object.values(MOONLIT_CONTENT.quests)) {
      for (const item of quest.rewards?.items ?? []) {
        expect(MOONLIT_CONTENT.items[item.itemId]).toBeDefined();
      }
    }
    for (const dialogue of Object.values(MOONLIT_CONTENT.dialogues)) {
      expect(dialogue.nodes[dialogue.entry]).toBeDefined();
      for (const node of Object.values(dialogue.nodes)) {
        if (node.next) {
          expect(dialogue.nodes[node.next]).toBeDefined();
        }
        if (node.fallback) {
          expect(dialogue.nodes[node.fallback]).toBeDefined();
        }
        for (const choice of node.choices ?? []) {
          if (choice.next) {
            expect(dialogue.nodes[choice.next]).toBeDefined();
          }
          for (const effect of choice.effects ?? []) {
            if (effect.type === 'giveItem' || effect.type === 'takeItem') {
              expect(MOONLIT_CONTENT.items[effect.itemId]).toBeDefined();
            }
            if (effect.type === 'startBattle') {
              expect(MOONLIT_CONTENT.encounters[effect.encounterId]).toBeDefined();
            }
            if (effect.type === 'openShop') {
              expect(MOONLIT_CONTENT.shops[effect.shopId]).toBeDefined();
            }
          }
        }
        for (const effect of node.effects ?? []) {
          if (effect.type === 'giveItem' || effect.type === 'takeItem') {
            expect(MOONLIT_CONTENT.items[effect.itemId]).toBeDefined();
          }
          if (effect.type === 'joinParty') {
            expect(MOONLIT_CONTENT.characters[effect.memberId]).toBeDefined();
          }
          if (effect.type === 'startBattle') {
            expect(MOONLIT_CONTENT.encounters[effect.encounterId]).toBeDefined();
          }
          if (effect.type === 'openShop') {
            expect(MOONLIT_CONTENT.shops[effect.shopId]).toBeDefined();
          }
          if (effect.type === 'startQuest' || effect.type === 'advanceQuest' || effect.type === 'completeQuest') {
            expect(MOONLIT_CONTENT.quests[effect.questId]).toBeDefined();
          }
        }
      }
    }
  });

  it('任务目标与成就条件引用有效', () => {
    for (const quest of Object.values(MOONLIT_CONTENT.quests)) {
      for (const stage of quest.stages) {
        const requirement = stage.requirement;
        if (requirement?.type === 'item') {
          expect(MOONLIT_CONTENT.items[requirement.itemId]).toBeDefined();
        }
        if (requirement?.type === 'kill') {
          expect(MOONLIT_CONTENT.enemies[requirement.enemyId]).toBeDefined();
        }
      }
    }
    for (const achievement of MOONLIT_CONTENT.achievements) {
      const check = (condition: typeof achievement.condition): void => {
        if (condition.type === 'item') {
          expect(MOONLIT_CONTENT.items[condition.itemId]).toBeDefined();
        } else if (condition.type === 'kill') {
          expect(MOONLIT_CONTENT.enemies[condition.enemyId]).toBeDefined();
        } else if (condition.type === 'quest') {
          expect(MOONLIT_CONTENT.quests[condition.questId]).toBeDefined();
        } else if (condition.type === 'all' || condition.type === 'any') {
          condition.conditions.forEach(check);
        }
      };
      check(achievement.condition);
    }
  });

  it('规则数值合法', () => {
    const rules = MOONLIT_CONTENT.rules;
    expect(rules.maxParty).toBeGreaterThan(0);
    expect(rules.maxLevel).toBeGreaterThan(0);
    expect(rules.expCurve.base).toBeGreaterThan(0);
    expect(rules.display.width).toBeGreaterThan(0);
    expect(rules.display.height).toBeGreaterThan(0);
    expect(rules.display.tileSize).toBeGreaterThan(0);
  });
});
