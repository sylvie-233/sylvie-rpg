import { describe, expect, it } from 'vitest';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import type { RpgContentPack } from '@sylvie/types';

import { runBattlePreview } from '../src/lib/battle-preview';
import type { BattlePreviewInput } from '../src/lib/battle-preview-types';

function input(overrides: Partial<BattlePreviewInput> = {}): BattlePreviewInput {
  return {
    enemies: [{ enemyId: 'slime', count: 1 }],
    level: 5,
    seed: 42,
    background: 'plains',
    ...overrides,
  };
}

describe('runBattlePreview', () => {
  it('用内容包自动跑完一场战斗', () => {
    const result = runBattlePreview(MOONLIT_CONTENT, input());
    expect('error' in result).toBe(false);
    if ('error' in result) {
      return;
    }
    expect(result.finished).toBe(true);
    expect(result.outcome).toBe('victory');
    expect(result.party).toHaveLength(3);
    expect(result.enemies[0]?.enemyId).toBe('slime');
    expect(result.log.length).toBeGreaterThan(0);
    expect(result.rewards?.exp).toBeGreaterThan(0);
  });

  it('相同种子得到相同的战斗日志', () => {
    const first = runBattlePreview(MOONLIT_CONTENT, input({ seed: 7 }));
    const second = runBattlePreview(MOONLIT_CONTENT, input({ seed: 7 }));
    if ('error' in first || 'error' in second) {
      throw new Error('预览不应失败');
    }
    expect(first.log.map((entry) => entry.text)).toEqual(
      second.log.map((entry) => entry.text),
    );
    expect(first.rounds).toBe(second.rounds);
  });

  it('使用传入的内容表，便于预览未保存的修改', () => {
    const enemy = MOONLIT_CONTENT.enemies.slime;
    if (!enemy) {
      throw new Error('缺少史莱姆');
    }
    const content: RpgContentPack = {
      ...MOONLIT_CONTENT,
      enemies: {
        ...MOONLIT_CONTENT.enemies,
        slime: { ...enemy, name: '测试史莱姆', stats: { ...enemy.stats, maxHp: 1 } },
      },
    };
    const result = runBattlePreview(content, input());
    if ('error' in result) {
      throw new Error(result.error);
    }
    expect(result.enemies[0]?.name).toBe('测试史莱姆');
    expect(result.outcome).toBe('victory');
  });

  it('拒绝未知敌人与空敌人列表', () => {
    const unknown = runBattlePreview(
      MOONLIT_CONTENT,
      input({ enemies: [{ enemyId: 'missing', count: 1 }] }),
    );
    expect(unknown).toEqual({ error: '敌人不存在：missing' });

    const empty = runBattlePreview(MOONLIT_CONTENT, input({ enemies: [] }));
    expect(empty).toEqual({ error: '至少选择一种敌人' });
  });

  it('把队伍等级限制在内容包上限', () => {
    const result = runBattlePreview(MOONLIT_CONTENT, input({ level: 999 }));
    if ('error' in result) {
      throw new Error(result.error);
    }
    expect(result.party.every((member) => member.level === MOONLIT_CONTENT.rules.maxLevel)).toBe(
      true,
    );
  });
});

describe('runBattlePreview 结束状态', () => {
  function lethalSlime() {
    const slime = MOONLIT_CONTENT.enemies.slime;
    if (!slime) {
      throw new Error('缺少史莱姆');
    }
    return {
      ...slime,
      name: '致命史莱姆',
      stats: {
        ...slime.stats,
        maxHp: 1,
        maxMp: 0,
        attack: 999,
        defense: 0,
        speed: 999,
      },
      exp: 1,
      gold: 1,
      actions: [],
      drops: [],
    };
  }

  it('胜利后保留最终 HP/MP 与阵亡状态，不被初始满血覆盖', () => {
    const content: RpgContentPack = {
      ...MOONLIT_CONTENT,
      enemies: {
        ...MOONLIT_CONTENT.enemies,
        slime: lethalSlime(),
      },
    };
    const result = runBattlePreview(content, input({ seed: 42 }));
    if ('error' in result) {
      throw new Error(result.error);
    }
    expect(result.outcome).toBe('victory');
    const fallen = result.party.filter((member) => !member.alive);
    expect(fallen.length).toBeGreaterThan(0);
    expect(fallen[0]?.hp).toBe(0);
    expect(result.party.some((member) => member.hp < member.maxHp)).toBe(true);
  });

  it('胜利结算升级后仍保留阵亡成员与真实升级结果', () => {
    const content: RpgContentPack = {
      ...MOONLIT_CONTENT,
      rules: {
        ...MOONLIT_CONTENT.rules,
        expCurve: { base: 1, exponent: 0, maxLevel: 30 },
      },
      enemies: {
        ...MOONLIT_CONTENT.enemies,
        slime: lethalSlime(),
      },
    };
    const result = runBattlePreview(content, input({ level: 5, seed: 42 }));
    if ('error' in result) {
      throw new Error(result.error);
    }
    expect(result.outcome).toBe('victory');
    expect(result.rewards?.levelUps).toHaveLength(3);
    expect(result.party.every((member) => member.level === 6)).toBe(true);
    const fallen = result.party.filter((member) => !member.alive);
    expect(fallen.length).toBeGreaterThan(0);
    expect(fallen.every((member) => member.hp === 0)).toBe(true);
  });
});
