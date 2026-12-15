import { describe, expect, it } from 'vitest';

import {
  loadEditorContent,
  projectDataFile,
  resolveEditorProject,
} from '@sylvie/rpg-content-tools/editor-project';
import type { RpgContentPack } from '@sylvie/types';

import {
  buildQuestFlow,
  buildQuestReferences,
  buildQuestTimeline,
  loadQuests,
  saveQuests,
} from '../src/lib/server-content';

describe('任务编辑器服务端内容集成', () => {
  it('当前内容包的任务文件可读取且没有悬空引用错误', async () => {
    const [loaded, contentResult] = await Promise.all([
      loadQuests(),
      loadEditorContent(),
    ]);
    expect(loaded.version.length).toBeGreaterThan(0);
    expect(Object.keys(loaded.quests).length).toBeGreaterThan(0);
    expect(loaded.issues).toEqual([]);
    expect(loaded.warnings).toEqual([]);
    const report = buildQuestFlow(loaded.quests, contentResult.content);
    expect(report.diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
  });

  it('通过项目解析定位当前游戏的任务数据文件', async () => {
    const project = resolveEditorProject();
    const questsPath = projectDataFile(project, 'quests.json').replaceAll('\\', '/');
    expect(questsPath).toContain(
      `contents/${project.game}/content/src/data/quests.json`,
    );
    const loaded = await loadQuests(project);
    expect(loaded.version.length).toBeGreaterThan(0);
    expect(loaded.issues).toEqual([]);
  });

  it('补充谜题、遭遇效果与任务完成旗帜来源', async () => {
    const [loaded, contentResult] = await Promise.all([
      loadQuests(),
      loadEditorContent(),
    ]);
    const content = contentResult.content;
    const references = buildQuestReferences(loaded.quests, content);
    expect(references.flags).toContain('moon_gate_solved');
    expect(references.flags).toContain('quest_completed:main_moon');
    expect(references.flags).toContain('eclipse_guardian_defeated');
    for (const quest of Object.values(loaded.quests)) {
      for (const stage of quest.stages) {
        if (stage.requirement?.type === 'flag') {
          expect(references.flags).toContain(stage.requirement.flag);
        }
      }
    }
    const report = buildQuestFlow(loaded.quests, content);
    const mainLinks = report.index.main_moon;
    expect(mainLinks?.encounters.some((link) => link.encounterId === 'boss_treant')).toBe(true);
    expect(mainLinks?.companions.some((link) => link.companionId === 'star_cat')).toBe(false);
    expect(
      report.index.cat_quest?.companions.some((link) => link.companionId === 'star_cat'),
    ).toBe(true);
    expect(report.index.main_moon?.initial.some((link) => link.kind === 'initial')).toBe(true);
    expect(report.index.main_moon?.initial.some((link) => link.kind === 'main')).toBe(true);
    for (const links of Object.values(report.index)) {
      expect(Array.isArray(links.cutscenes)).toBe(true);
    }
  });

  it('引用与流程分析使用传入的内容包而不是固定游戏数据', async () => {
    const { content } = await loadEditorContent();
    const baseItem = Object.values(content.items)[0];
    expect(baseItem).toBeDefined();
    if (!baseItem) {
      return;
    }
    const customContent: RpgContentPack = {
      ...content,
      items: {
        ...content.items,
        custom_quest_item: { ...baseItem, id: 'custom_quest_item', name: '自定义任务物品' },
      },
      initial: {
        ...content.initial,
        flags: { ...(content.initial.flags ?? {}), custom_start_flag: true },
      },
    };
    const references = buildQuestReferences({}, customContent);
    expect(references.items.some((item) => item.id === 'custom_quest_item')).toBe(true);
    expect(references.flags).toContain('custom_start_flag');
    const isolatedContent: RpgContentPack = {
      ...content,
      dialogues: {},
      achievements: [],
      encounters: {},
      cutscenes: {},
      companions: {},
      initial: { ...content.initial, quests: [] },
      rules: { ...content.rules, mainQuestId: '' },
    };
    const report = buildQuestFlow({}, isolatedContent);
    expect(report.index).toEqual({});
    expect(report.diagnostics).toEqual([]);
  });

  it('基于当前内容包生成任务时间线、演出来源与依赖边', async () => {
    const [loaded, contentResult] = await Promise.all([
      loadQuests(),
      loadEditorContent(),
    ]);
    const content = contentResult.content;
    const report = buildQuestTimeline(loaded.quests, content);
    expect(report.summary.totalQuests).toBe(Object.keys(loaded.quests).length);
    expect(report.events.length).toBeGreaterThan(0);
    expect(report.byQuest.main_moon?.length).toBeGreaterThan(0);
    const mainToEclipse = report.edges.find(
      (edge) => edge.from === 'main_moon' && edge.to === 'eclipse_moon',
    );
    expect(mainToEclipse).toBeDefined();
    expect(mainToEclipse?.reason).toContain('同时完成任务');
    for (const links of Object.values(buildQuestFlow(loaded.quests, content).index)) {
      expect(Array.isArray(links.cutscenes)).toBe(true);
    }
  });

  it('保存前拒绝数组、非对象、空任务集、缺失版本与畸形条目', async () => {
    const arrayResult = await saveQuests([], 'v1');
    expect(arrayResult.ok).toBe(false);
    if (!arrayResult.ok) {
      expect(arrayResult.issues.some((issue) => issue.includes('数组'))).toBe(true);
    }
    const scalarResult = await saveQuests('oops', 'v1');
    expect(scalarResult.ok).toBe(false);
    const emptyResult = await saveQuests({}, 'v1');
    expect(emptyResult.ok).toBe(false);
    if (!emptyResult.ok) {
      expect(emptyResult.issues.some((issue) => issue.includes('不能为空'))).toBe(true);
    }
    const loaded = await loadQuests();
    const missingVersion = await saveQuests(loaded.quests, undefined);
    expect(missingVersion.ok).toBe(false);
    if (!missingVersion.ok) {
      expect(missingVersion.issues.some((issue) => issue.includes('baseVersion'))).toBe(true);
    }
    const malformed = { ...loaded.quests, broken: 'not-an-object' };
    const malformedResult = await saveQuests(malformed, loaded.version);
    expect(malformedResult.ok).toBe(false);
    if (!malformedResult.ok) {
      expect(malformedResult.issues.some((issue) => issue.includes('不是对象'))).toBe(true);
    }
  });

  it('版本冲突返回 currentVersion 且不覆盖文件', async () => {
    const loaded = await loadQuests();
    const result = await saveQuests(loaded.quests, 'stale-version');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.conflict).toBe(true);
      expect(result.currentVersion).toBe(loaded.version);
      expect(result.issues.some((issue) => issue.includes('刷新'))).toBe(true);
    }
    const after = await loadQuests();
    expect(after.version).toBe(loaded.version);
  });

  it('拒绝破坏初始任务/主任务引用与非法数量，且不写盘', async () => {
    const loaded = await loadQuests();
    const withoutMain = { ...loaded.quests };
    delete withoutMain.main_moon;
    const brokenRef = await saveQuests(withoutMain, loaded.version);
    expect(brokenRef.ok).toBe(false);
    if (!brokenRef.ok) {
      expect(brokenRef.issues.some((issue) => issue.includes('初始任务不存在：main_moon'))).toBe(
        true,
      );
      expect(brokenRef.issues.some((issue) => issue.includes('主任务不存在：main_moon'))).toBe(
        true,
      );
    }
    const brokenCount = structuredClone(loaded.quests);
    const herb = brokenCount.herb_quest;
    const requirement = herb?.stages[0]?.requirement;
    if (requirement && requirement.type === 'item') {
      requirement.count = 0;
    }
    const countResult = await saveQuests(brokenCount, loaded.version);
    expect(countResult.ok).toBe(false);
    if (!countResult.ok) {
      expect(countResult.issues.some((issue) => issue.includes('数量必须是有限正整数'))).toBe(true);
    }
    const after = await loadQuests();
    expect(after.version).toBe(loaded.version);
  });
});
