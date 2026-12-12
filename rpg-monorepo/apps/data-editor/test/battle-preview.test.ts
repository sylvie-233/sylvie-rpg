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
