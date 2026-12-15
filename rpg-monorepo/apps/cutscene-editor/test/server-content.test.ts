import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { getFileVersion } from '@sylvie/rpg-content-tools/editor-io';
import type { CutsceneDef } from '@sylvie/types';

import {
  buildCutsceneReferences,
  loadCutscenesState,
  loadEditorData,
  resolveCutsceneMediaPath,
  saveCutscenes,
  scanCutsceneMedia,
} from '../src/lib/server-content';
import { resolveEditorLinks } from '../src/lib/editor-links';

const cutscenesPath = fileURLToPath(
  new URL(
    '../../../contents/moonlit/content/src/data/cutscenes.json',
    import.meta.url,
  ),
);

function cloneCutscenes(
  cutscenes: Record<string, CutsceneDef>,
): Record<string, CutsceneDef> {
  return structuredClone(cutscenes);
}

describe('剧情演出编辑器服务端内容', () => {
  it('读取 cutscenes.json、引用与媒体目录，顺序保持且当前内容无错误', async () => {
    const data = await loadEditorData();
    expect(Object.keys(data.cutscenes)).toEqual([
      'treant_falls',
      'star_sanctum_found',
    ]);
    expect(data.version).toMatch(/^[a-f0-9]{64}$/);
    expect(data.version).toBe(await getFileVersion(cutscenesPath));

    expect(data.references.flags).toEqual(
      expect.arrayContaining(['treant_defeated']),
    );
    expect(
      data.references.achievements.some(
        (achievement) => achievement.id === 'star_sanctum_found',
      ),
    ).toBe(true);
    expect(data.references.maps.length).toBeGreaterThan(0);
    expect(data.references.speakers.length).toBeGreaterThan(0);
    expect(data.references.characters.length).toBeGreaterThan(0);

    const video = data.media.find((item) => item.key === 'forest-restored');
    expect(video).toEqual({
      key: 'forest-restored',
      fileName: 'forest-restored.webm',
      kind: 'video',
      url: '/api/media?file=forest-restored.webm',
    });
    const image = data.media.find((item) => item.key === 'star-sanctum');
    expect(image?.kind).toBe('image');
    expect(image?.url).toBe('/api/media?file=star-sanctum.png');

    expect(data.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('构建引用来源索引：对话/遭遇/宝箱来源、成就条件与触发器来源诊断', async () => {
    const data = await loadEditorData();
    expect(data.links).toEqual(resolveEditorLinks(process.env));
    expect(data.links.dialogue.endsWith('/')).toBe(false);

    // treant_defeated 由遭遇 boss_treant 的胜利旗帜与胜利效果写入
    expect(data.flagSources.treant_defeated).toContainEqual(
      expect.objectContaining({
        kind: 'encounter',
        label: '遭遇「boss_treant」胜利旗帜 / 效果',
        value: true,
      }),
    );
    // star_sanctum_entered 由最新磁盘 dialogues.json 中的节点写入
    const sanctumSource = data.flagSources.star_sanctum_entered?.find(
      (source) => source.kind === 'dialogue',
    );
    expect(sanctumSource?.label).toContain('intro_2');
    expect(sanctumSource?.href).toContain(
      'dialogue=star_sanctum_keeper&node=intro_2',
    );

    expect(data.achievementInfo.star_sanctum_found).toMatchObject({
      id: 'star_sanctum_found',
      flags: ['star_sanctum_entered'],
    });
    expect(
      data.achievementInfo.star_sanctum_found?.conditionSummary,
    ).toContain('旗帜 star_sanctum_entered');

    expect(data.triggerProvenance.treant_falls?.[0]).toMatchObject({
      status: 'ok',
      type: 'flag',
    });
    expect(data.triggerProvenance.star_sanctum_found?.[0]?.achievement).toMatchObject(
      {
        id: 'star_sanctum_found',
        exists: true,
      },
    );
    const dependency =
      data.triggerProvenance.star_sanctum_found?.[0]?.achievement
        ?.dependencyFlags[0];
    expect(dependency?.flag).toBe('star_sanctum_entered');
    expect(dependency?.sources.length).toBeGreaterThan(0);

    // 地图 Tiled JSON 中的宝箱对象会生成 chest:<objectName> 旗帜来源
    expect(
      Object.keys(data.flagSources).some((flag) => flag.startsWith('chest:')),
    ).toBe(true);
    expect(data.usages).toEqual(expect.any(Object));
    expect(
      data.issues.filter(
        (issue) =>
          issue.severity === 'warning' &&
          issue.message.includes('未找到设置来源'),
      ),
    ).toEqual([]);
  });

  it('按步骤 effects 补充可触发的新旗帜引用', () => {
    const references = buildCutsceneReferences({
      demo: {
        id: 'demo',
        steps: [
          {
            type: 'text',
            text: 'x',
            effects: [{ type: 'setFlag', flag: 'cutscene_new_flag' }],
          },
        ],
      },
    });
    expect(references.flags).toContain('cutscene_new_flag');
  });

  it('媒体路径仅允许目录内的白名单文件', () => {
    const valid = resolveCutsceneMediaPath('forest-restored.webm');
    expect(valid).not.toBeNull();
    expect(valid?.endsWith('forest-restored.webm')).toBe(true);
    expect(resolveCutsceneMediaPath('../package.json')).toBeNull();
    expect(resolveCutsceneMediaPath('sub/a.png')).toBeNull();
    expect(resolveCutsceneMediaPath('a.exe')).toBeNull();
    expect(resolveCutsceneMediaPath('')).toBeNull();
    expect(
      scanCutsceneMedia().every((item) => item.url.startsWith('/api/media?file=')),
    ).toBe(true);
  });

  it('畸形载荷、缺失版本与校验错误被拒绝且不覆盖文件', async () => {
    const data = await loadEditorData();
    const actualVersion = await getFileVersion(cutscenesPath);

    const notObject = await saveCutscenes(null, data.version);
    expect(notObject.ok).toBe(false);

    const missingVersion = await saveCutscenes(data.cutscenes, '');
    expect(missingVersion.ok).toBe(false);
    if (!missingVersion.ok) {
      expect(missingVersion.issues.some((issue) => issue.includes('baseVersion'))).toBe(true);
    }

    const invalidTrigger = cloneCutscenes(data.cutscenes);
    const treant = invalidTrigger.treant_falls;
    if (treant) {
      treant.triggers = [{ type: 'achievement', achievementId: '__missing__' }];
    }
    const triggerResult = await saveCutscenes(invalidTrigger, data.version);
    expect(triggerResult.ok).toBe(false);
    if (!triggerResult.ok) {
      expect(
        triggerResult.issues.some((issue) => issue.includes('不存在的成就')),
      ).toBe(true);
    }

    const unknownStep = cloneCutscenes(data.cutscenes);
    const star = unknownStep.star_sanctum_found;
    if (star) {
      star.steps.push({ type: 'wait', duration: -1 });
    }
    const stepResult = await saveCutscenes(unknownStep, data.version);
    expect(stepResult.ok).toBe(false);
    if (!stepResult.ok) {
      expect(stepResult.issues.some((issue) => issue.includes('duration'))).toBe(true);
    }

    expect(await getFileVersion(cutscenesPath)).toBe(actualVersion);
  });

  it('通过共享 validateContentPack 校验步骤 effects 的跨内容引用', async () => {
    const data = await loadEditorData();
    const actualVersion = await getFileVersion(cutscenesPath);
    const invalidEffects = cloneCutscenes(data.cutscenes);
    const treant = invalidEffects.treant_falls;
    if (treant) {
      const lastStep = treant.steps[treant.steps.length - 1];
      if (lastStep) {
        lastStep.effects = [
          { type: 'giveItem', itemId: '__missing_item__', count: 1 },
        ];
      }
    }
    const result = await saveCutscenes(invalidEffects, data.version);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(
        result.issues.some((issue) => issue.includes('不存在的物品')),
      ).toBe(true);
    }
    expect(await getFileVersion(cutscenesPath)).toBe(actualVersion);
  });

  it('保存校验失败时仍返回无来源旗帜的 warning 且不写盘', async () => {
    const data = await loadEditorData();
    const actualVersion = await getFileVersion(cutscenesPath);
    const invalid = cloneCutscenes(data.cutscenes);
    const treant = invalid.treant_falls;
    if (treant) {
      treant.triggers = [{ type: 'flag', flag: 'never_produced_flag' }];
      treant.steps = [];
    }
    const result = await saveCutscenes(invalid, data.version);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(
        result.issues.some((issue) => issue.includes('至少需要一个步骤')),
      ).toBe(true);
      const warnings = result.warnings ?? [];
      expect(
        warnings.some((warning) => warning.includes('未找到设置来源')),
      ).toBe(true);
    }
    expect(await getFileVersion(cutscenesPath)).toBe(actualVersion);
  });

  it('版本过期返回 conflict 与 currentVersion，不写盘', async () => {
    const data = await loadEditorData();
    const state = await loadCutscenesState();
    const actualVersion = await getFileVersion(cutscenesPath);
    const result = await saveCutscenes(data.cutscenes, 'stale-version');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.conflict).toBe(true);
      if (result.conflict) {
        expect(result.currentVersion).toBe(actualVersion);
        expect(result.currentVersion).toBe(state.version);
      }
      expect(result.issues.some((issue) => issue.includes('刷新'))).toBe(true);
    }
    expect(await getFileVersion(cutscenesPath)).toBe(actualVersion);
  });
});
