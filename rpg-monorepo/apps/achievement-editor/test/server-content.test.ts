import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { getFileVersion } from '@sylvie/rpg-content-tools/editor-io';

import { achievementsByEnemy } from '../src/lib/achievement-model';
import { analyzeConditionProvenance } from '../src/lib/achievement-provenance';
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

  it('按请求构建条件来源索引、演出关联与缺失来源提示', async () => {
    const data = await loadEditorData();
    const { provenance } = data;

    const metElder = provenance.flagSources.met_elder ?? [];
    expect(
      metElder.some(
        (source) =>
          source.role === 'producer' &&
          source.kind === 'dialogue' &&
          source.location?.dialogueId === 'elder' &&
          source.location?.nodeId === 'first_3' &&
          source.href?.includes('/?dialogue=elder&node=first_3'),
      ),
    ).toBe(true);
    expect(
      metElder.some(
        (source) =>
          source.role === 'consumer' &&
          source.kind === 'achievement' &&
          source.location?.achievementId === 'first_elder',
      ),
    ).toBe(true);

    const treantDefeated = provenance.flagSources.treant_defeated ?? [];
    expect(
      treantDefeated.some(
        (source) =>
          source.role === 'producer' &&
          source.kind === 'encounter' &&
          source.location?.encounterId === 'boss_treant',
      ),
    ).toBe(true);
    expect(
      treantDefeated.some(
        (source) =>
          source.role === 'consumer' &&
          source.kind === 'cutscene' &&
          source.location?.cutsceneId === 'treant_falls' &&
          source.href?.includes('/?id=treant_falls'),
      ),
    ).toBe(true);
    expect(
      treantDefeated.some(
        (source) =>
          source.role === 'consumer' &&
          source.kind === 'map' &&
          source.location?.mapId === 'forest' &&
          source.location?.objectName === 'npc_treant' &&
          source.href?.includes('/?map=forest&object=npc_treant'),
      ),
    ).toBe(true);
    expect(
      treantDefeated.some(
        (source) =>
          source.role === 'consumer' &&
          source.kind === 'map' &&
          source.location?.objectName === 'to_cave',
      ),
    ).toBe(true);

    const forestHerb = provenance.itemSources['forest-herb'] ?? [];
    expect(
      forestHerb.some(
        (source) =>
          source.role !== 'consumer' &&
          source.kind === 'map' &&
          source.location?.mapId === 'forest' &&
          source.location?.objectName === 'chest_forest_herb' &&
          source.href?.includes('/?map=forest&object=chest_forest_herb'),
      ),
    ).toBe(true);
    expect(
      forestHerb.some(
        (source) =>
          source.role !== 'consumer' &&
          source.kind === 'enemy' &&
          source.location?.enemyId === 'mushroom',
      ),
    ).toBe(true);

    const potion = provenance.itemSources.potion ?? [];
    expect(
      potion.some(
        (source) =>
          source.kind === 'shop' &&
          source.location?.shopId === 'village_shop' &&
          source.href?.includes('kind=shops&id=village_shop'),
      ),
    ).toBe(true);
    expect(
      potion.some(
        (source) =>
          source.kind === 'recipe' &&
          source.location?.recipeId === 'potion' &&
          source.href?.includes('kind=recipes&id=potion'),
      ),
    ).toBe(true);
    expect(
      potion.some(
        (source) =>
          source.kind === 'map' && source.location?.objectName === 'chest_plains_1',
      ),
    ).toBe(true);
    expect(
      potion.some(
        (source) => source.kind === 'quest' && source.location?.questId === 'herb_quest',
      ),
    ).toBe(true);

    const wolf = provenance.enemySources.wolf ?? [];
    expect(
      wolf.some(
        (source) =>
          source.kind === 'encounter' && source.location?.encounterId === 'plains_wolves',
      ),
    ).toBe(true);
    expect(
      wolf.some(
        (source) =>
          source.kind === 'map' &&
          source.location?.mapId === 'plains' &&
          source.href?.includes('/?map=plains'),
      ),
    ).toBe(true);

    const treant = provenance.enemySources.treant ?? [];
    expect(
      treant.some(
        (source) => source.kind === 'encounter' && source.location?.encounterId === 'boss_treant',
      ),
    ).toBe(true);
    expect(
      treant.some(
        (source) =>
          source.kind === 'dialogue' &&
          source.location?.dialogueId === 'treant_boss' &&
          source.location?.nodeId === 'line_3',
      ),
    ).toBe(true);

    const mainMoon = provenance.questSources.main_moon ?? [];
    expect(
      mainMoon.some(
        (source) => source.kind === 'initial' && source.label === '初始任务 · initial.quests',
      ),
    ).toBe(true);
    expect(
      mainMoon.some(
        (source) => source.kind === 'initial' && source.label === '规则 · mainQuestId',
      ),
    ).toBe(true);
    expect(
      mainMoon.some(
        (source) =>
          source.kind === 'dialogue' &&
          source.location?.dialogueId === 'elder' &&
          source.location?.nodeId === 'first_3' &&
          source.detail?.includes('开始任务'),
      ),
    ).toBe(true);
    expect(
      mainMoon.some(
        (source) =>
          source.kind === 'encounter' && source.location?.encounterId === 'boss_treant',
      ),
    ).toBe(true);
    expect(
      mainMoon.some(
        (source) =>
          source.role === 'consumer' &&
          source.kind === 'achievement' &&
          source.location?.achievementId === 'moon_savior',
      ),
    ).toBe(true);

    expect(
      provenance.cutscenesByAchievement.star_sanctum_found?.some(
        (cutscene) => cutscene.id === 'star_sanctum_found' && cutscene.title === '星见之间',
      ),
    ).toBe(true);

    const starAchievement = data.achievements.find(
      (achievement) => achievement.id === 'star_sanctum_found',
    );
    expect(starAchievement).toBeTruthy();
    if (starAchievement) {
      const analysis = analyzeConditionProvenance(starAchievement.condition, provenance, {
        questIds: data.references.quests.map((quest) => quest.id),
      });
      expect(analysis.missingCount).toBe(0);
      expect(
        analysis.leaves[0]?.sources.some(
          (source) =>
            source.kind === 'dialogue' &&
            source.location?.dialogueId === 'star_sanctum_keeper',
        ),
      ).toBe(true);
    }

    const missing = analyzeConditionProvenance(
      { type: 'flag', flag: 'never_defined_flag' },
      provenance,
    );
    expect(missing.missingCount).toBe(1);
    expect(missing.warnings[0]).toContain('never_defined_flag');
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
