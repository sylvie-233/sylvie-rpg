import { describe, expect, it } from 'vitest';

import type {
  AchievementDef,
  CompanionDef,
  CutsceneDef,
  DialogueDef,
  EncounterDef,
} from '@sylvie/types';

import {
  buildQuestFlowIndex,
  buildQuestFlowReport,
  collectFlowReferenceIssues,
  formatQuestReferenceImpact,
  getQuestReferenceImpact,
} from '../src/lib/quest-flow';
import { createQuest } from '../src/lib/quest-model';

function questWithStages(id: string, objectiveCount: number, requirement?: boolean) {
  const quest = createQuest(id);
  quest.title = `${id} 标题`;
  quest.stages = Array.from({ length: objectiveCount }, (_, index) => ({
    objective: `目标 ${index + 1}`,
    ...(requirement && index === 0
      ? {
          requirement: {
            type: 'item' as const,
            itemId: 'herb',
            count: 2,
            label: '药草',
          },
        }
      : {}),
  }));
  return quest;
}

describe('任务流程索引与诊断', () => {
  it('汇总对话条件（status + stage）并标注越界阶段', () => {
    const quests = { main: questWithStages('main', 2) };
    const dialogues: Record<string, DialogueDef> = {
      elder: {
        id: 'elder',
        entry: 'start',
        nodes: {
          start: {
            text: '',
            condition: { questId: 'main', questStatus: 'active', questStage: 1 },
            next: 'end',
          },
          end: {
            text: '',
            choices: [
              {
                label: '结束',
                condition: { questId: 'main', questStatus: 'completed', questStage: 5 },
              },
            ],
          },
        },
      },
    };
    const report = buildQuestFlowReport(quests, dialogues, []);
    const conditions = report.index.main?.dialogues ?? [];
    expect(conditions).toHaveLength(2);
    expect(conditions[0]?.detail).toContain('进行中');
    expect(conditions[0]?.detail).toContain('阶段 2');
    expect(conditions[0]?.detail).toContain('目标 2');
    expect(conditions[1]?.detail).toContain('已完成');
    expect(conditions[1]?.detail).toContain('阶段 6');
    expect(conditions[1]?.detail).toContain('越界');
    expect(conditions[1]?.detail).toContain('共 2 阶段');
    const warning = report.diagnostics.find(
      (item) => item.severity === 'warning' && item.message.includes('超出'),
    );
    expect(warning?.message).toContain('阶段 6');
    expect(warning?.message).toContain('main');
  });

  it('支持遭遇胜利效果、伙伴解锁、初始任务与主任务配置', () => {
    const quests = {
      main: questWithStages('main', 2, true),
      side: questWithStages('side', 1),
    };
    const dialogues: Record<string, DialogueDef> = {
      elder: {
        id: 'elder',
        entry: 'start',
        nodes: {
          start: {
            text: '',
            effects: [
              { type: 'startQuest', questId: 'main' },
              { type: 'startQuest', questId: 'side' },
            ],
            choices: [
              {
                label: '完成支线',
                effects: [{ type: 'completeQuest', questId: 'side' }],
              },
            ],
          },
        },
      },
    };
    const achievements: AchievementDef[] = [
      {
        id: 'main_done',
        title: '主线完成',
        description: '',
        condition: { type: 'quest', questId: 'main', status: 'completed' },
      },
    ];
    const encounters: Record<string, EncounterDef> = {
      boss: {
        id: 'boss',
        enemies: ['wolf'],
        background: 'forest',
        boss: true,
        victoryEffects: [
          { type: 'advanceQuest', questId: 'main' },
          { type: 'completeQuest', questId: 'side' },
        ],
      },
    };
    const companions: Record<string, CompanionDef> = {
      cat: {
        id: 'cat',
        name: '星见猫',
        description: '',
        icon: 'cat-bell',
        unlockQuestId: 'side',
        unlockHint: '完成支线后加入',
      },
    };
    const report = buildQuestFlowReport(quests, dialogues, achievements, {
      encounters,
      companions,
      initialQuests: ['main'],
      mainQuestId: 'main',
    });
    const mainLinks = report.index.main;
    expect(mainLinks?.dialogues.map((link) => link.kind)).toEqual(['start']);
    expect(mainLinks?.achievements).toEqual([{ id: 'main_done', title: '主线完成' }]);
    expect(mainLinks?.encounters).toEqual([
      {
        encounterId: 'boss',
        kind: 'advance',
        detail: '战斗胜利效果：推进阶段',
        boss: true,
      },
    ]);
    expect(mainLinks?.initial.map((link) => link.kind)).toEqual(['initial', 'main']);
    const sideLinks = report.index.side;
    expect(sideLinks?.dialogues.map((link) => link.kind)).toEqual(['start', 'complete']);
    expect(sideLinks?.encounters.map((link) => link.kind)).toEqual(['complete']);
    expect(sideLinks?.companions).toEqual([
      {
        companionId: 'cat',
        name: '星见猫',
        kind: 'unlock',
        detail: '伙伴解锁条件：完成任务后加入（完成支线后加入）',
      },
    ]);
    expect(report.diagnostics.some((item) => item.severity === 'error')).toBe(false);
    expect(
      report.diagnostics.some(
        (item) => item.severity === 'info' && item.message.includes('仅用于 HUD'),
      ),
    ).toBe(true);
    expect(
      report.diagnostics.some(
        (item) => item.severity === 'warning' && item.message.includes('advanceQuest 触发'),
      ),
    ).toBe(true);
    // 兼容接口只返回索引
    expect(buildQuestFlowIndex(quests, dialogues, achievements).main?.achievements).toHaveLength(1);
  });

  it('对不存在的任务引用生成错误并保留悬空索引', () => {
    const quests = { exists: questWithStages('exists', 1) };
    const dialogues: Record<string, DialogueDef> = {
      d: {
        id: 'd',
        entry: 'start',
        nodes: {
          start: {
            text: '',
            condition: { questId: 'missing_cond' },
            effects: [{ type: 'advanceQuest', questId: 'missing_effect' }],
          },
        },
      },
    };
    const achievements: AchievementDef[] = [
      {
        id: 'a',
        title: '悬空成就',
        description: '',
        condition: {
          type: 'all',
          conditions: [{ type: 'quest', questId: 'missing_achievement' }],
        },
      },
    ];
    const encounters: Record<string, EncounterDef> = {
      e: {
        id: 'e',
        enemies: ['wolf'],
        background: 'plains',
        victoryEffects: [{ type: 'completeQuest', questId: 'missing_encounter' }],
      },
    };
    const companions: Record<string, CompanionDef> = {
      c: {
        id: 'c',
        name: '伙伴甲',
        description: '',
        icon: 'x',
        unlockQuestId: 'missing_companion',
      },
    };
    const report = buildQuestFlowReport(quests, dialogues, achievements, {
      encounters,
      companions,
      initialQuests: ['missing_initial'],
      mainQuestId: 'missing_main',
    });
    for (const missing of [
      'missing_cond',
      'missing_effect',
      'missing_achievement',
      'missing_encounter',
      'missing_companion',
      'missing_initial',
      'missing_main',
    ]) {
      expect(report.index[missing]).toBeDefined();
      expect(
        report.diagnostics.some(
          (item) => item.severity === 'error' && item.message.includes(missing),
        ),
      ).toBe(true);
    }
    expect(
      report.diagnostics.some((item) => item.message.includes('初始任务不存在：missing_initial')),
    ).toBe(true);
    expect(
      report.diagnostics.some((item) => item.message.includes('主任务不存在：missing_main')),
    ).toBe(true);
  });

  it('诊断无开始来源、无完成触发与阶段数不匹配', () => {
    const quests = {
      lonely: questWithStages('lonely', 2, true),
      started: questWithStages('started', 2),
      mismatch: questWithStages('mismatch', 3),
    };
    const dialogues: Record<string, DialogueDef> = {
      d: {
        id: 'd',
        entry: 'start',
        nodes: {
          start: {
            text: '',
            effects: [
              { type: 'startQuest', questId: 'started' },
              { type: 'startQuest', questId: 'mismatch' },
              { type: 'advanceQuest', questId: 'mismatch' },
            ],
          },
          next: {
            text: '',
            effects: [{ type: 'advanceQuest', questId: 'mismatch' }],
          },
        },
      },
    };
    const report = buildQuestFlowReport(quests, dialogues, []);
    const forQuest = (questId: string, keyword: string): boolean =>
      report.diagnostics.some(
        (item) => item.questId === questId && item.message.includes(keyword),
      );
    expect(forQuest('lonely', '没有开始来源')).toBe(true);
    expect(forQuest('lonely', '没有完成触发')).toBe(true);
    expect(forQuest('lonely', '仅用于 HUD')).toBe(true);
    expect(forQuest('started', '没有开始来源')).toBe(false);
    expect(forQuest('started', '没有完成触发')).toBe(true);
    expect(forQuest('mismatch', 'advanceQuest 触发')).toBe(true);
    expect(forQuest('mismatch', '与 3 个阶段不匹配')).toBe(true);
  });

  it('汇总引用影响并格式化确认提示', () => {
    const quests = { q: questWithStages('q', 2, true), other: questWithStages('other', 1) };
    const dialogues: Record<string, DialogueDef> = {
      d: {
        id: 'd',
        entry: 'start',
        nodes: {
          start: {
            text: '',
            effects: [{ type: 'startQuest', questId: 'q' }],
          },
        },
      },
    };
    const achievements: AchievementDef[] = [
      { id: 'a', title: '成就甲', description: '', condition: { type: 'quest', questId: 'q' } },
    ];
    const encounters: Record<string, EncounterDef> = {
      e: {
        id: 'e',
        enemies: ['wolf'],
        background: 'plains',
        victoryEffects: [{ type: 'advanceQuest', questId: 'q' }],
      },
    };
    const companions: Record<string, CompanionDef> = {
      c: {
        id: 'c',
        name: '伙伴乙',
        description: '',
        icon: 'x',
        unlockQuestId: 'q',
      },
    };
    const report = buildQuestFlowReport(quests, dialogues, achievements, {
      encounters,
      companions,
      initialQuests: ['q'],
      mainQuestId: 'q',
    });
    const impact = getQuestReferenceImpact('q', report.index);
    expect(impact.total).toBe(6);
    expect(impact.dialogues).toHaveLength(1);
    expect(impact.achievements).toHaveLength(1);
    expect(impact.encounters).toHaveLength(1);
    expect(impact.companions).toHaveLength(1);
    expect(impact.initial).toHaveLength(2);
    const text = formatQuestReferenceImpact(impact, 2);
    expect(text).toContain('对话：d/start');
    expect(text).toContain('成就：成就甲');
    expect(text).toContain('遭遇：e');
    expect(text).toContain('伙伴：伙伴乙');
    expect(text).toContain('初始/规则');
    expect(getQuestReferenceImpact('missing', report.index).total).toBe(0);
    expect(formatQuestReferenceImpact(getQuestReferenceImpact('missing', report.index))).toContain(
      '未被',
    );
  });

  it('汇总剧情演出步骤效果并参与开始/完成诊断', () => {
    const quests = { q: questWithStages('q', 2) };
    const cutscenes: Record<string, CutsceneDef> = {
      intro: {
        id: 'intro',
        title: '开场演出',
        steps: [
          { type: 'text', text: '舞台准备' },
          {
            type: 'wait',
            duration: 100,
            effects: [
              { type: 'startQuest', questId: 'q' },
              { type: 'advanceQuest', questId: 'q' },
            ],
          },
          {
            type: 'command',
            command: 'world.refresh',
            effects: [{ type: 'completeQuest', questId: 'q' }],
          },
        ],
      },
    };
    const report = buildQuestFlowReport(quests, {}, [], { cutscenes });
    expect(report.index.q?.cutscenes).toEqual([
      {
        cutsceneId: 'intro',
        stepIndex: 1,
        kind: 'start',
        detail: '步骤 2：开始任务',
      },
      {
        cutsceneId: 'intro',
        stepIndex: 1,
        kind: 'advance',
        detail: '步骤 2：推进阶段',
      },
      {
        cutsceneId: 'intro',
        stepIndex: 2,
        kind: 'complete',
        detail: '步骤 3：完成任务',
      },
    ]);
    // 仅由演出启动/推进/完成的任务不应误报无开始来源或无完成触发
    expect(
      report.diagnostics.some(
        (item) => item.questId === 'q' && item.message.includes('没有开始来源'),
      ),
    ).toBe(false);
    expect(
      report.diagnostics.some(
        (item) => item.questId === 'q' && item.message.includes('没有完成触发'),
      ),
    ).toBe(false);
    // 兼容第 5 个参数传入演出表
    const index = buildQuestFlowIndex(quests, {}, [], {}, cutscenes);
    expect(index.q?.cutscenes).toHaveLength(3);
  });

  it('对悬空演出效果与畸形演出数据容错', () => {
    const quests = { q: questWithStages('q', 1) };
    const cutscenes: Record<string, CutsceneDef> = {
      broken: {
        id: 'broken',
        steps: [
          {
            type: 'text',
            text: '',
            effects: [{ type: 'startQuest', questId: 'ghost' }],
          },
        ],
      },
      malformed: { id: 'malformed', steps: null } as unknown as CutsceneDef,
    };
    const report = buildQuestFlowReport(quests, {}, [], { cutscenes });
    expect(report.index.ghost?.cutscenes).toEqual([
      {
        cutsceneId: 'broken',
        stepIndex: 0,
        kind: 'start',
        detail: '步骤 1：开始任务',
      },
    ]);
    expect(
      report.diagnostics.some(
        (item) =>
          item.severity === 'error' &&
          item.source === 'cutscene' &&
          item.message.includes('演出「broken」步骤 1') &&
          item.message.includes('ghost'),
      ),
    ).toBe(true);
    expect(
      report.diagnostics.some((item) => item.message.includes('malformed')),
    ).toBe(false);
  });

  it('将演出引用纳入引用影响、格式化与当前任务集检查', () => {
    const quests = { q: questWithStages('q', 1) };
    const cutscenes: Record<string, CutsceneDef> = {
      finale: {
        id: 'finale',
        steps: [
          {
            type: 'text',
            text: '',
            effects: [{ type: 'completeQuest', questId: 'q' }],
          },
        ],
      },
    };
    const report = buildQuestFlowReport(quests, {}, [], { cutscenes });
    const impact = getQuestReferenceImpact('q', report.index);
    expect(impact.cutscenes).toHaveLength(1);
    expect(impact.total).toBe(1);
    const text = formatQuestReferenceImpact(impact);
    expect(text).toContain('演出：finale');
    expect(text).toContain('步骤 1');
    const issues = collectFlowReferenceIssues({}, report.index);
    expect(
      issues.some(
        (issue) =>
          issue.severity === 'error' &&
          issue.questId === 'q' &&
          issue.message.includes('演出 finale'),
      ),
    ).toBe(true);
  });

  it('按当前任务集合检查悬空引用与越界阶段', () => {
    const quests = { q: questWithStages('q', 2) };
    const dialogues: Record<string, DialogueDef> = {
      d: {
        id: 'd',
        entry: 'start',
        nodes: {
          start: {
            text: '',
            condition: { questId: 'q', questStage: 4 },
            effects: [{ type: 'startQuest', questId: 'q' }],
          },
          next: {
            text: '',
            effects: [{ type: 'advanceQuest', questId: 'missing' }],
          },
        },
      },
    };
    const report = buildQuestFlowReport(quests, dialogues, [], {
      encounters: {
        e: {
          id: 'e',
          enemies: ['wolf'],
          background: 'plains',
          victoryEffects: [{ type: 'completeQuest', questId: 'q' }],
        },
      },
    });
    const issues = collectFlowReferenceIssues(quests, report.index);
    expect(
      issues.some(
        (issue) =>
          issue.severity === 'error' &&
          issue.message.includes('missing') &&
          issue.message.includes('对话 d/next'),
      ),
    ).toBe(true);
    expect(
      issues.some(
        (issue) =>
          issue.severity === 'warning' &&
          issue.message.includes('阶段 5') &&
          issue.message.includes('越界'),
      ),
    ).toBe(true);
    // 删除 q 后，其对话/遭遇引用都成为悬空
    const afterDelete = collectFlowReferenceIssues({}, report.index);
    expect(
      afterDelete.some(
        (issue) =>
          issue.severity === 'error' &&
          issue.questId === 'q' &&
          issue.message.includes('遭遇 e'),
      ),
    ).toBe(true);
  });
});
