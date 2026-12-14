import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { getFileVersion } from '@sylvie/rpg-content-tools/editor-io';

import { achievementsByEnemy } from '../src/lib/achievement-model';
import { loadEditorData, saveAchievements } from '../src/lib/server-content';

const achievementsPath = fileURLToPath(
  new URL('../../../contents/moonlit/content/src/data/achievements.json', import.meta.url),
);

describe('server-content', () => {
  it('按请求从磁盘构建引用、图鉴、敌人旗帜映射与初始模拟状态', async () => {
    const data = await loadEditorData();
    expect(data.achievements.length).toBeGreaterThan(0);
    expect(data.version).toMatch(/^[a-f0-9]{64}$/);
    expect(data.version).toBe(await getFileVersion(achievementsPath));
    expect(data.references.items.some((item) => item.id === 'herb')).toBe(true);
    expect(data.references.enemies.some((enemy) => enemy.id === 'treant')).toBe(true);
    expect(data.references.quests.some((quest) => quest.id === 'main_moon')).toBe(true);
    expect(data.references.skills.some((skill) => skill.id === 'fire')).toBe(true);
    expect(data.references.flags).toEqual(
      expect.arrayContaining([
        'met_elder',
        'moon_gate_solved',
        'treant_defeated',
        'star_echo_cleared',
      ]),
    );
    const treant = data.enemies.find((enemy) => enemy.id === 'treant');
    expect(treant?.phases?.[0]?.name).toBe('狂怒');
    expect(data.enemyVictoryFlags.treant).toContain('treant_defeated');
    expect(data.enemyVictoryFlags.crystal_golem).toContain('golem_defeated');
    const index = achievementsByEnemy(data.achievements, data.enemyVictoryFlags);
    expect(index.get('treant')?.some((entry) => entry.id === 'treant_defeated')).toBe(true);
    expect(index.get('crystal_golem')?.some((entry) => entry.id === 'golem_defeated')).toBe(true);
    expect(
      index.get('eclipse_guardian')?.some((entry) => entry.id === 'eclipse_guardian_defeated'),
    ).toBe(true);
    expect(index.get('moon_echo')?.some((entry) => entry.id === 'trial_moon_cleared')).toBe(true);
    expect(index.get('star_echo')?.some((entry) => entry.id === 'star_echo_cleared')).toBe(true);
    expect(data.initialSimState.items.herb).toBe(3);
    expect(data.initialSimState.quests.main_moon).toBe('active');
    expect(data.initialSimState.flags).toEqual({});
  });

  it('畸形载荷与版本冲突返回可读结果且不覆盖文件', async () => {
    const data = await loadEditorData();
    const actualVersion = await getFileVersion(achievementsPath);
    expect(data.version).toBe(actualVersion);

    const badShape = await saveAchievements(null, data.version);
    expect(badShape.ok).toBe(false);
    if (!badShape.ok) {
      expect(badShape.issues.length).toBeGreaterThan(0);
    }

    const missingVersion = await saveAchievements(data.achievements, '');
    expect(missingVersion.ok).toBe(false);

    const malformed = await saveAchievements(
      [null, { id: 'broken', title: '坏数据', description: '描述', condition: null }],
      data.version,
    );
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(
        malformed.issues.some(
          (issue) => issue.includes('格式无效') || issue.includes('缺少'),
        ),
      ).toBe(true);
    }

    const conflict = await saveAchievements(data.achievements, 'stale-version');
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.conflict).toBe(true);
      if (conflict.conflict) {
        expect(conflict.currentVersion).toBe(actualVersion);
      }
    }
    expect(await getFileVersion(achievementsPath)).toBe(actualVersion);
  });
});
