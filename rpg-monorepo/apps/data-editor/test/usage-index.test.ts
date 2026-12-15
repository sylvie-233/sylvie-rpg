import { describe, expect, it } from 'vitest';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import type { RpgContentPack } from '@sylvie/types';

import { usageHref } from '../src/lib/editor-links';
import { buildDataUsageIndex } from '../src/lib/usage-index';

const TEST_STATS = {
  maxHp: 10,
  maxMp: 0,
  attack: 1,
  defense: 1,
  magic: 1,
  spirit: 1,
  speed: 1,
  luck: 1,
};

describe('buildDataUsageIndex', () => {
  it('汇总物品、技能与敌人的内容包引用', () => {
    const index = buildDataUsageIndex(MOONLIT_CONTENT);

    expect(index.items.herb?.some((usage) => usage.label.includes('初始背包'))).toBe(true);
    expect(index.items['forest-herb']?.some((usage) => usage.editor === 'quest')).toBe(true);
    expect(index.items.herb?.some((usage) => usage.label.includes('掉落'))).toBe(true);

    expect(index.skills.power_slash?.some((usage) => usage.label.includes('Lv.'))).toBe(true);
    expect(index.skills.curse?.some((usage) => usage.label.includes('阶段'))).toBe(true);

    expect(index.enemies.wolf?.some((usage) => usage.editor === 'quest')).toBe(true);
    expect(index.enemies.slime?.some((usage) => usage.label.includes('遭遇'))).toBe(true);
  });

  it('汇总伙伴、装备套装、商店特殊货币与遭遇胜利效果', () => {
    const index = buildDataUsageIndex(MOONLIT_CONTENT);

    expect(index.items.ether?.some((usage) => usage.label.includes('偏好物品'))).toBe(true);
    expect(index.skills.heal?.some((usage) => usage.label.includes('参战技能'))).toBe(true);
    expect(
      index.items['knight-lance']?.some((usage) => usage.label.includes('骑士誓约')),
    ).toBe(true);
    expect(
      index.items['silver-coin']?.some((usage) => usage.label.includes('特殊货币')),
    ).toBe(true);
    expect(
      index.items['ancient-key']?.some((usage) => usage.label.includes('胜利奖励')),
    ).toBe(true);
  });

  it('汇总旧版商店 itemIds、伙伴解锁物品、对话节点引用与击杀条件', () => {
    const content: RpgContentPack = {
      ...MOONLIT_CONTENT,
      shops: {
        ...MOONLIT_CONTENT.shops,
        legacy_shop: {
          id: 'legacy_shop',
          name: '旧货摊',
          itemIds: ['legacy-item'],
        },
      },
      companions: {
        ...MOONLIT_CONTENT.companions,
        tester: {
          id: 'tester',
          name: '测试伙伴',
          description: '',
          icon: 'cat-bell',
          unlockItemId: 'unlock-item',
          favoriteItemId: 'favorite-item',
          battle: { stats: TEST_STATS, skills: ['test-skill'] },
        },
      },
      itemSets: {
        ...MOONLIT_CONTENT.itemSets,
        test_set: {
          id: 'test_set',
          name: '测试套装',
          members: ['set-item'],
          bonuses: [],
        },
      },
      encounters: {
        ...MOONLIT_CONTENT.encounters,
        test_encounter: {
          id: 'test_encounter',
          enemies: [],
          background: 'plains',
          victoryEffects: [
            { type: 'giveItem', itemId: 'reward-item', count: 1 },
            { type: 'takeItem', itemId: 'cost-item', count: 1 },
          ],
        },
      },
      dialogues: {
        ...MOONLIT_CONTENT.dialogues,
        test_dialogue: {
          id: 'test_dialogue',
          entry: 'start',
          nodes: {
            start: {
              text: '测试对话',
              condition: { itemId: 'cond-item', killEnemyId: 'cond-enemy' },
              effects: [{ type: 'giveItem', itemId: 'effect-item', count: 1 }],
              choices: [
                {
                  label: '继续',
                  condition: { itemId: 'choice-cond-item', killEnemyId: 'choice-enemy' },
                  effects: [{ type: 'takeItem', itemId: 'choice-effect-item', count: 1 }],
                },
              ],
            },
          },
        },
      },
    };
    const index = buildDataUsageIndex(content);

    expect(index.items['legacy-item']?.some((usage) => usage.label.includes('旧货摊'))).toBe(true);
    expect(index.items['unlock-item']?.some((usage) => usage.label.includes('解锁条件'))).toBe(true);
    expect(index.items['favorite-item']?.some((usage) => usage.label.includes('偏好物品'))).toBe(
      true,
    );
    expect(index.skills['test-skill']?.some((usage) => usage.label.includes('参战技能'))).toBe(
      true,
    );
    expect(index.items['set-item']?.some((usage) => usage.label.includes('测试套装'))).toBe(true);
    expect(index.items['reward-item']?.some((usage) => usage.label.includes('胜利奖励'))).toBe(
      true,
    );
    expect(index.items['cost-item']?.some((usage) => usage.label.includes('胜利扣除'))).toBe(true);

    for (const [kind, id] of [
      ['items', 'cond-item'],
      ['items', 'effect-item'],
      ['items', 'choice-cond-item'],
      ['items', 'choice-effect-item'],
      ['enemies', 'cond-enemy'],
      ['enemies', 'choice-enemy'],
    ] as const) {
      const usage = index[kind][id]?.find((entry) => entry.targetId === 'test_dialogue');
      expect(usage).toMatchObject({
        editor: 'dialogue',
        targetId: 'test_dialogue',
        nodeId: 'start',
      });
    }
  });

  it('汇总对话 openShop 的商店引用', () => {
    const index = buildDataUsageIndex(MOONLIT_CONTENT);
    const shopUsage = index.shops.blacksmith_shop?.find((usage) => usage.editor === 'dialogue');
    expect(shopUsage).toMatchObject({ targetId: 'blacksmith' });
    expect(shopUsage?.nodeId).toBeTruthy();
    expect(index.recipes).toEqual({});
  });

  it('加入地图宝箱引用并携带地图跳转参数', () => {
    const index = buildDataUsageIndex(MOONLIT_CONTENT, [
      { mapId: 'village', mapName: '风见村', objectName: 'chest_1', itemId: 'herb' },
    ]);
    const chest = index.items.herb?.find((usage) => usage.editor === 'map');
    expect(chest).toMatchObject({
      targetId: 'chest_1',
      mapId: 'village',
    });
    expect(chest?.label).toContain('宝箱');
  });
});

describe('usageHref', () => {
  it('对话引用带节点参数，其余编辑器保持既有深链', () => {
    expect(
      usageHref({
        label: '对话条件',
        editor: 'dialogue',
        targetId: 'villager',
        nodeId: 'first_1',
      }),
    ).toContain('/?dialogue=villager&node=first_1');
    expect(
      usageHref({ label: '对话条件', editor: 'dialogue', targetId: 'villager' }),
    ).toContain('/?dialogue=villager');
    expect(usageHref({ label: '任务目标', editor: 'quest', targetId: 'main_moon' })).toContain(
      '/?id=main_moon',
    );
    expect(
      usageHref({
        label: '宝箱',
        editor: 'map',
        mapId: 'village',
        targetId: 'chest_1',
      }),
    ).toContain('/?map=village&object=chest_1');
    expect(usageHref({ label: '初始背包' })).toBeUndefined();
  });
});

describe('anyOf 条件与剧情演出引用', () => {
  it('递归收集对话 anyOf 子条件与演出步骤效果并支持演出深链', () => {
    const content = structuredClone(MOONLIT_CONTENT);
    content.dialogues.test_any = {
      id: 'test_any',
      entry: 'start',
      nodes: {
        start: {
          text: '任意条件',
          condition: {
            anyOf: [{ itemId: 'herb' }, { killEnemyId: 'wolf' }],
          },
        },
      },
    };
    content.cutscenes = {
      ...(content.cutscenes ?? {}),
      test_cut: {
        id: 'test_cut',
        triggers: [{ type: 'manual' }],
        steps: [
          {
            type: 'command',
            command: 'world.refresh',
            effects: [
              { type: 'giveItem', itemId: 'herb', count: 1 },
              { type: 'openShop', shopId: 'village_shop' },
            ],
          },
        ],
      },
    };
    const index = buildDataUsageIndex(content);
    expect(
      index.items.herb?.some(
        (usage) => usage.editor === 'dialogue' && usage.targetId === 'test_any',
      ),
    ).toBe(true);
    expect(
      index.enemies.wolf?.some(
        (usage) => usage.editor === 'dialogue' && usage.targetId === 'test_any',
      ),
    ).toBe(true);
    expect(
      index.items.herb?.some(
        (usage) => usage.editor === 'cutscene' && usage.targetId === 'test_cut',
      ),
    ).toBe(true);
    expect(
      index.shops.village_shop?.some(
        (usage) => usage.editor === 'cutscene' && usage.targetId === 'test_cut',
      ),
    ).toBe(true);
    expect(
      usageHref({ label: '演出', editor: 'cutscene', targetId: 'test_cut' }),
    ).toContain('/?id=test_cut');
  });
});
