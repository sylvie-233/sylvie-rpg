import { describe, expect, it } from 'vitest';

import type {
  AchievementDef,
  CutsceneDef,
  DialogueDef,
  EncounterDef,
  QuestDef,
} from '@sylvie/types';

import {
  buildQuestTimeline,
  buildQuestTimelineReport,
  findDependencyCycles,
} from '../src/lib/quest-timeline';
import { createQuest } from '../src/lib/quest-model';

function makeQuest(id: string, stages = 1): QuestDef {
  const quest = createQuest(id);
  quest.title = `${id} 标题`;
  quest.stages = Array.from({ length: stages }, (_, index) => ({
    objective: `目标 ${index + 1}`,
  }));
  return quest;
}

function findEdge(
  edges: ReturnType<typeof buildQuestTimelineReport>['edges'],
  from: string,
  to: string,
) {
  return edges.find((edge) => edge.from === from && edge.to === to);
}

describe('任务时间线与依赖分析', () => {
  it('按 初始/规则 → 对话流程 → 遭遇 → 演出步骤 → 成就条件 顺序生成时间线并附带链接', () => {
    const quests = {
      first: makeQuest('first'),
      second: makeQuest('second', 2),
      third: makeQuest('third'),
    };
    const dialogues: Record<string, DialogueDef> = {
      elder: {
        id: 'elder',
        entry: 'intro',
        nodes: {
          intro: {
            text: '',
            effects: [{ type: 'startQuest', questId: 'second' }],
            next: 'later',
          },
          later: {
            text: '',
            condition: { questId: 'first', questStatus: 'active' },
            effects: [{ type: 'advanceQuest', questId: 'second' }],
          },
        },
      },
    };
    const encounters: Record<string, EncounterDef> = {
      boss: {
        id: 'boss',
        enemies: ['wolf'],
        background: 'plains',
        boss: true,
        victoryEffects: [{ type: 'completeQuest', questId: 'second' }],
      },
    };
    const cutscenes: Record<string, CutsceneDef> = {
      scene: {
        id: 'scene',
        steps: [
          { type: 'text', text: '无效果步骤' },
          {
            type: 'text',
            text: '',
            effects: [{ type: 'completeQuest', questId: 'third' }],
          },
        ],
      },
    };
    const achievements: AchievementDef[] = [
      {
        id: 'ach',
        title: '成就甲',
        description: '',
        condition: { type: 'quest', questId: 'third', status: 'completed' },
      },
    ];

    const report = buildQuestTimeline(quests, dialogues, achievements, {
      initialQuests: ['first', 'first', 'missing'],
      mainQuestId: 'first',
      encounters,
      cutscenes,
    });

    expect(
      report.events.map((event) => `${event.questId}:${event.action}`),
    ).toEqual([
      'first:initial',
      'first:main',
      'second:start',
      'first:condition',
      'second:advance',
      'second:complete',
      'third:complete',
      'third:condition',
    ]);
    expect(report.events.map((event) => event.order)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(new Set(report.events.map((event) => event.id)).size).toBe(
      report.events.length,
    );

    const dialogueStart = report.events[2];
    expect(dialogueStart?.href).toContain('dialogue=elder');
    expect(dialogueStart?.href).toContain('node=intro');
    expect(dialogueStart?.location).toContain('节点「intro」');

    const condition = report.events[3];
    expect(condition?.detail).toContain('进行中');
    expect(condition?.questStatus).toBe('active');

    const encounterEvent = report.events[5];
    expect(encounterEvent?.href).toContain('kind=enemies');
    expect(encounterEvent?.href).toContain('id=wolf');
    expect(encounterEvent?.detail).toContain('战斗胜利效果');

    const cutsceneEvent = report.events[6];
    expect(cutsceneEvent?.stepIndex).toBe(1);
    expect(cutsceneEvent?.location).toContain('步骤 2');
    expect(cutsceneEvent?.href).toContain('id=scene');

    const achievementEvent = report.events[7];
    expect(achievementEvent?.detail).toContain('任务已完成');
    expect(achievementEvent?.href).toContain('id=ach');

    expect(report.byQuest.second?.map((event) => event.action)).toEqual([
      'start',
      'advance',
      'complete',
    ]);
    expect(report.summary.totalEvents).toBe(8);
    expect(report.diagnostics).toEqual([]);
  });

  it('从同事件与同对话流程推导依赖边并标注原因', () => {
    const quests = {
      a: makeQuest('a'),
      b: makeQuest('b'),
      c: makeQuest('c'),
      d: makeQuest('d'),
      e: makeQuest('e'),
      f: makeQuest('f'),
      g: makeQuest('g'),
    };
    const dialogues: Record<string, DialogueDef> = {
      both: {
        id: 'both',
        entry: 'n',
        nodes: {
          n: {
            text: '',
            effects: [
              { type: 'completeQuest', questId: 'a' },
              { type: 'startQuest', questId: 'b' },
            ],
          },
        },
      },
      linear: {
        id: 'linear',
        entry: 'n1',
        nodes: {
          n1: {
            text: '',
            effects: [{ type: 'completeQuest', questId: 'c' }],
            next: 'n2',
          },
          n2: {
            text: '',
            effects: [{ type: 'startQuest', questId: 'd' }],
          },
        },
      },
    };
    const encounters: Record<string, EncounterDef> = {
      boss: {
        id: 'boss',
        enemies: ['wolf'],
        background: 'plains',
        victoryEffects: [
          { type: 'completeQuest', questId: 'e' },
          { type: 'advanceQuest', questId: 'a' },
        ],
      },
    };
    const cutscenes: Record<string, CutsceneDef> = {
      scene: {
        id: 'scene',
        steps: [
          { type: 'text', text: '准备' },
          {
            type: 'text',
            text: '',
            effects: [
              { type: 'completeQuest', questId: 'f' },
              { type: 'startQuest', questId: 'g' },
            ],
          },
        ],
      },
    };

    const report = buildQuestTimelineReport(quests, dialogues, [], {
      encounters,
      cutscenes,
    });
    expect(report.edges.map((edge) => `${edge.from}->${edge.to}`)).toEqual([
      'a->b',
      'c->d',
      'e->a',
      'f->g',
    ]);

    const sameEvent = findEdge(report.edges, 'a', 'b');
    expect(sameEvent?.kind).toBe('same-event');
    expect(sameEvent?.reason).toContain('对话「both」节点「n」');
    expect(sameEvent?.reason).toContain('同时完成任务「a 标题」并开始任务「b 标题」');

    const dialogueFlow = findEdge(report.edges, 'c', 'd');
    expect(dialogueFlow?.kind).toBe('dialogue-flow');
    expect(dialogueFlow?.reason).toContain('对话「linear」流程顺序');
    expect(dialogueFlow?.reason).toContain('先完成任务「c 标题」');
    expect(dialogueFlow?.reason).toContain('开始任务「d 标题」');

    const encounterEdge = findEdge(report.edges, 'e', 'a');
    expect(encounterEdge?.kind).toBe('same-event');
    expect(encounterEdge?.reason).toContain('遭遇「boss」胜利效果');
    expect(encounterEdge?.reason).toContain('推进任务「a 标题」');

    const cutsceneEdge = findEdge(report.edges, 'f', 'g');
    expect(cutsceneEdge?.kind).toBe('same-event');
    expect(cutsceneEdge?.reason).toContain('演出「scene」步骤 2');
    expect(cutsceneEdge?.reason).toContain('同时完成任务「f 标题」并开始任务「g 标题」');
  });

  it('根据 quest_completed 旗帜与对话完成条件推导依赖边', () => {
    const quests = {
      a: makeQuest('a'),
      b: makeQuest('b'),
      c: makeQuest('c'),
      d: makeQuest('d'),
      e: makeQuest('e'),
    };
    quests.b.stages = [
      {
        objective: '等待前置任务',
        requirement: { type: 'flag', flag: 'quest_completed:a', label: '完成 a' },
      },
    ];
    const dialogues: Record<string, DialogueDef> = {
      gate: {
        id: 'gate',
        entry: 'check',
        nodes: {
          check: {
            text: '',
            condition: { flag: 'quest_completed:a' },
            next: 'start_c',
          },
          start_c: {
            text: '',
            effects: [{ type: 'startQuest', questId: 'c' }],
          },
          offer: {
            text: '',
            choices: [
              {
                label: '接受',
                condition: { flag: 'quest_completed:a' },
                effects: [{ type: 'startQuest', questId: 'd' }],
              },
            ],
          },
          explicit: {
            text: '',
            condition: {
              flag: 'quest_completed:a',
              questId: 'e',
              questStatus: 'active',
            },
          },
        },
      },
    };

    const report = buildQuestTimeline(quests, dialogues, []);
    expect(report.edges.map((edge) => `${edge.from}->${edge.to}`)).toEqual([
      'a->b',
      'a->c',
      'a->d',
      'a->e',
    ]);

    const stageEdge = findEdge(report.edges, 'a', 'b');
    expect(stageEdge?.kind).toBe('completed-flag');
    expect(stageEdge?.reason).toContain('阶段 1');
    expect(stageEdge?.reason).toContain('quest_completed:a');

    const nodeGateEdge = findEdge(report.edges, 'a', 'c');
    expect(nodeGateEdge?.kind).toBe('condition');
    expect(nodeGateEdge?.reason).toContain('quest_completed:a');
    expect(nodeGateEdge?.reason).toContain('开始任务「c 标题」');

    const choiceGateEdge = findEdge(report.edges, 'a', 'd');
    expect(choiceGateEdge?.kind).toBe('condition');
    expect(choiceGateEdge?.reason).toContain('选项 1');
    expect(choiceGateEdge?.reason).toContain('开始任务「d 标题」');

    const explicitEdge = findEdge(report.edges, 'a', 'e');
    expect(explicitEdge?.kind).toBe('condition');
    expect(explicitEdge?.reason).toContain('同时约束任务「e 标题」');
    expect(explicitEdge?.reason).toContain('quest_completed:a');
  });

  it('检测依赖环并输出无入边/无出边/孤立任务摘要', () => {
    const quests = {
      a: makeQuest('a'),
      b: makeQuest('b'),
      c: makeQuest('c'),
    };
    quests.a.stages = [
      {
        objective: '等待 b',
        requirement: { type: 'flag', flag: 'quest_completed:b', label: '完成 b' },
      },
    ];
    quests.b.stages = [
      {
        objective: '等待 a',
        requirement: { type: 'flag', flag: 'quest_completed:a', label: '完成 a' },
      },
    ];

    const report = buildQuestTimeline(quests, {}, []);
    expect(report.edges.map((edge) => `${edge.from}->${edge.to}`)).toEqual([
      'a->b',
      'b->a',
    ]);
    expect(report.summary.cycles).toEqual([['a', 'b', 'a']]);
    expect(report.diagnostics).toHaveLength(1);
    expect(report.diagnostics[0]?.severity).toBe('warning');
    expect(report.diagnostics[0]?.message).toContain('循环');
    expect(report.diagnostics[0]?.message).toContain('a → b → a');
    expect(report.diagnostics[0]?.questIds).toEqual(['a', 'b']);
    expect(report.summary.noIncoming).toEqual(['c']);
    expect(report.summary.noOutgoing).toEqual(['c']);
    expect(report.summary.isolatedQuests).toEqual(['c']);
    expect(report.summary.totalQuests).toBe(3);
    expect(report.summary.totalEdges).toBe(2);
    expect(findDependencyCycles(['x', 'y'], [{ from: 'x', to: 'y' }])).toEqual([]);
  });

  it('空任务集与无内容来源时返回空时间线且不报错', () => {
    const empty = buildQuestTimeline({}, {}, []);
    expect(empty.events).toEqual([]);
    expect(empty.edges).toEqual([]);
    expect(empty.diagnostics).toEqual([]);
    expect(empty.summary).toEqual({
      totalQuests: 0,
      totalEvents: 0,
      totalEdges: 0,
      noIncoming: [],
      noOutgoing: [],
      isolatedQuests: [],
      cycles: [],
    });

    const cutscenes: Record<string, CutsceneDef> = {
      bad: {
        id: 'bad',
        steps: [
          {
            type: 'text',
            text: '',
            effects: [{ type: 'startQuest', questId: 'ghost' }],
          },
        ],
      },
    };
    const lone = buildQuestTimeline({ only: makeQuest('only') }, {}, [], {
      cutscenes,
    });
    expect(lone.events).toEqual([]);
    expect(lone.edges).toEqual([]);
    expect(lone.byQuest.only).toEqual([]);
    expect(lone.summary.noIncoming).toEqual(['only']);
    expect(lone.summary.noOutgoing).toEqual(['only']);
    expect(lone.summary.isolatedQuests).toEqual(['only']);
  });
});
