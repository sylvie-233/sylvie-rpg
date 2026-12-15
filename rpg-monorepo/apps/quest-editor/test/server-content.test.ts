import { describe, expect, it } from 'vitest';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';

import {
  buildQuestFlow,
  buildQuestReferences,
  buildQuestTimeline,
  loadQuests,
  saveQuests,
} from '../src/lib/server-content';

describe('任务编辑器服务端内容集成', () => {
  it('当前内容包的任务文件可读取且没有悬空引用错误', async () => {
    const loaded = await loadQuests();
    expect(loaded.version.length).toBeGreaterThan(0);
    expect(Object.keys(loaded.quests).length).toBeGreaterThan(0);
    expect(loaded.issues).toEqual([]);
    expect(loaded.warnings).toEqual([]);
    const report = buildQuestFlow(loaded.quests);
    expect(report.diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
  });

  it('补充谜题、遭遇效果与任务完成旗帜来源', () => {
    const references = buildQuestReferences(MOONLIT_CONTENT.quests);
    expect(references.flags).toContain('moon_gate_solved');
    expect(references.flags).toContain('quest_completed:main_moon');
    expect(references.flags).toContain('eclipse_guardian_defeated');
    for (const quest of Object.values(MOONLIT_CONTENT.quests)) {
      for (const stage of quest.stages) {
        if (stage.requirement?.type === 'flag') {
          expect(references.flags).toContain(stage.requirement.flag);
        }
      }
    }
    const report = buildQuestFlow(MOONLIT_CONTENT.quests);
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

  it('基于当前内容包生成任务时间线、演出来源与依赖边', () => {
    const report = buildQuestTimeline(MOONLIT_CONTENT.quests);
    expect(report.summary.totalQuests).toBe(Object.keys(MOONLIT_CONTENT.quests).length);
    expect(report.events.length).toBeGreaterThan(0);
    expect(report.byQuest.main_moon?.length).toBeGreaterThan(0);
    const mainToEclipse = report.edges.find(
      (edge) => edge.from === 'main_moon' && edge.to === 'eclipse_moon',
    );
    expect(mainToEclipse).toBeDefined();
    expect(mainToEclipse?.reason).toContain('同时完成任务');
    for (const links of Object.values(buildQuestFlow(MOONLIT_CONTENT.quests).index)) {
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
