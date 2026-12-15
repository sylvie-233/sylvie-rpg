import { describe, expect, it } from 'vitest';

import { validateContentPack } from '@sylvie/rpg-content-tools';
import { parseContentPack } from '@sylvie/rpg-content-tools/schema';
import { validateFishingConfig } from '@sylvie/rpg-minigame-fishing';

import { CONTENT } from '../src';

describe('内容包', () => {
  it('没有引用错误', () => {
    const issues = validateContentPack(CONTENT, {
      miniGameConfigValidators: {
        fishing: (config, context) => validateFishingConfig(config, context),
      },
    });
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('通过 JSON Schema', () => {
    const parsed = parseContentPack(JSON.parse(JSON.stringify(CONTENT)));
    expect(parsed.issues).toEqual([]);
    expect(parsed.content).not.toBeNull();
  });

  it('示例小游戏引用的鱼类物品存在且可出售', () => {
    const game = CONTENT.miniGames?.starter_fishing;
    expect(game?.kind).toBe('fishing');
    const config = game?.config as { fish?: { itemId: string }[] } | undefined;
    expect(config?.fish?.length).toBeGreaterThan(0);
    for (const fish of config?.fish ?? []) {
      const item = CONTENT.items[fish.itemId];
      expect(item?.kind).toBe('fish');
      expect(item?.sellable).not.toBe(false);
    }
  });
});
