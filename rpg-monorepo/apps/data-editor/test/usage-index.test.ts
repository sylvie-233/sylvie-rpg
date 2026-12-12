import { describe, expect, it } from 'vitest';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';

import { buildDataUsageIndex } from '../src/lib/usage-index';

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
