import { describe, expect, it } from 'vitest';

import type { QuestDef } from '@sylvie/types';

import type { QuestFlowLinks } from '../src/lib/quest-flow';
import {
  applyQuestEvent,
  buildQuestSimSummary,
  buildRequirementStatus,
  createQuestSimState,
  formatSimRewards,
  questTriggersFromFlow,
  satisfyAllRequirements,
  satisfyRequirement,
  satisfyStageRequirement,
  setSimulatedQuestProgress,
  summarizeQuestRewards,
} from '../src/lib/quest-simulator';
import type { QuestSimState } from '../src/lib/quest-simulator';

const references = {
  items: [
    { id: 'herb', name: '药草' },
    { id: 'potion', name: '治疗药水' },
  ],
  enemies: [{ id: 'wolf', name: '野狼' }],
  flags: ['met_elder'],
};

function demoQuest(): QuestDef {
  return {
    id: 'demo',
    title: '试玩任务',
    summary: '',
    kind: 'side',
    stages: [
      {
        objective: '收集药草',
        requirement: { type: 'item', itemId: 'herb', count: 2, label: '' },
      },
      {
        objective: '讨伐野狼',
        requirement: { type: 'kill', enemyId: 'wolf', count: 1, label: '讨伐野狼' },
      },
    ],
    rewards: {
      gold: 50,
      exp: 20,
      items: [{ itemId: 'potion', count: 2 }],
    },
  };
}

const quests: Record<string, QuestDef> = { demo: demoQuest() };

function linksWithTriggers(): QuestFlowLinks {
  return {
    dialogues: [
      {
        dialogueId: 'elder',
        nodeId: 'start',
        kind: 'start',
        detail: '节点效果：开始任务',
      },
      {
        dialogueId: 'elder',
        nodeId: 'route',
        kind: 'condition',
        detail: '节点条件：进行中',
      },
      {
        dialogueId: 'elder',
        nodeId: 'next',
        kind: 'advance',
        detail: '节点效果：推进阶段',
      },
      {
        dialogueId: 'elder',
        nodeId: 'done',
        kind: 'complete',
        detail: '选项 1 效果：完成任务',
      },
    ],
    achievements: [],
    encounters: [
      {
        encounterId: 'boss',
        kind: 'complete',
        detail: '战斗胜利效果：完成任务',
        boss: true,
      },
    ],
    cutscenes: [],
    companions: [],
    initial: [],
  };
}

describe('任务试玩沙盒状态机', () => {
  it('开始/推进/完成与自动完成路径对齐运行时并结算奖励', () => {
    const initial = createQuestSimState({ gold: 10, exp: 5 });
    const started = applyQuestEvent(initial, quests, {
      type: 'startQuest',
      questId: 'demo',
    });
    expect(started.outcome).toBe('started');
    expect(started.state.progress.demo).toEqual({ status: 'active', stage: 0 });
    expect(initial.progress.demo).toBeUndefined();

    const ignoredStart = applyQuestEvent(started.state, quests, {
      type: 'startQuest',
      questId: 'demo',
    });
    expect(ignoredStart.outcome).toBe('ignored');
    expect(ignoredStart.message).toContain('已在进行中');

    const advanced = applyQuestEvent(started.state, quests, {
      type: 'advanceQuest',
      questId: 'demo',
      source: '对话 elder/next',
    });
    expect(advanced.outcome).toBe('advanced');
    expect(advanced.state.progress.demo).toEqual({ status: 'active', stage: 1 });
    expect(advanced.message).toContain('讨伐野狼');
    expect(advanced.message).toContain('对话 elder/next');
    expect(advanced.rewards).toBeNull();

    const completed = applyQuestEvent(
      advanced.state,
      quests,
      {
        type: 'advanceQuest',
        questId: 'demo',
      },
      references,
    );
    expect(completed.outcome).toBe('completed');
    expect(completed.state.progress.demo).toEqual({ status: 'completed', stage: 2 });
    expect(completed.state.gold).toBe(60);
    expect(completed.state.exp).toBe(25);
    expect(completed.state.items.potion).toBe(2);
    expect(completed.state.flags['quest_completed:demo']).toBe(true);
    expect(completed.rewards).toEqual({
      gold: 50,
      exp: 20,
      items: [{ itemId: 'potion', name: '治疗药水', count: 2 }],
    });
    expect(completed.message).toContain('完成任务');

    const afterComplete = applyQuestEvent(completed.state, quests, {
      type: 'advanceQuest',
      questId: 'demo',
    });
    expect(afterComplete.outcome).toBe('ignored');
    expect(afterComplete.state.gold).toBe(60);
    const completeAgain = applyQuestEvent(completed.state, quests, {
      type: 'completeQuest',
      questId: 'demo',
    });
    expect(completeAgain.outcome).toBe('ignored');
    expect(completeAgain.state.gold).toBe(60);
  });

  it('未接取时 advance/complete 无效，complete 可从中途直接完成并只结算一次', () => {
    const empty = createQuestSimState();
    for (const type of ['advanceQuest', 'completeQuest']) {
      const result = applyQuestEvent(empty, quests, { type, questId: 'demo' });
      expect(result.outcome).toBe('ignored');
      expect(result.message).toContain('尚未接取');
      expect(result.state).toEqual(empty);
    }
    const active = createQuestSimState({
      progress: { demo: { status: 'active', stage: 0 } },
      gold: 3,
    });
    const completed = applyQuestEvent(active, quests, {
      type: 'completeQuest',
      questId: 'demo',
    });
    expect(completed.outcome).toBe('completed');
    expect(completed.state.progress.demo).toEqual({ status: 'completed', stage: 2 });
    expect(completed.state.gold).toBe(53);
    expect(completed.rewards?.gold).toBe(50);
    const again = applyQuestEvent(completed.state, quests, {
      type: 'completeQuest',
      questId: 'demo',
    });
    expect(again.outcome).toBe('ignored');
    expect(again.state.gold).toBe(53);
  });

  it('完成旗帜已存在时不重复发放奖励', () => {
    const state = createQuestSimState({
      flags: { 'quest_completed:demo': true },
      progress: { demo: { status: 'active', stage: 1 } },
      gold: 7,
      items: { potion: 1 },
    });
    const result = applyQuestEvent(state, quests, {
      type: 'completeQuest',
      questId: 'demo',
    });
    expect(result.outcome).toBe('completed');
    expect(result.rewards).toBeNull();
    expect(result.message).toContain('不重复发放');
    expect(result.state.gold).toBe(7);
    expect(result.state.exp).toBe(0);
    expect(result.state.items.potion).toBe(1);
  });

  it('未知/非法事件返回 invalid 且不修改状态', () => {
    const state = createQuestSimState({ flags: { a: true }, items: { herb: 1 } });
    const cases: unknown[] = [
      null,
      undefined,
      'startQuest',
      42,
      {},
      { type: '' },
      { type: 'unknownEvent', questId: 'demo' },
      { type: 123, questId: 'demo' },
      { type: 'startQuest' },
      { type: 'startQuest', questId: '   ' },
      { type: 'advanceQuest', questId: 'missing' },
      { type: 'completeQuest', questId: 123 },
    ];
    for (const event of cases) {
      const result = applyQuestEvent(state, quests, event);
      expect(result.outcome).toBe('invalid');
      expect(result.state).toEqual(state);
      expect(result.rewards).toBeNull();
      expect(result.message.length).toBeGreaterThan(0);
    }
    const unknownType = applyQuestEvent(state, quests, {
      type: 'teleportQuest',
      questId: 'demo',
    });
    expect(unknownType.message).toContain('未知事件类型');
    expect(unknownType.eventType).toBe('teleportQuest');
    const missingQuest = applyQuestEvent(state, quests, {
      type: 'startQuest',
      questId: 'missing',
    });
    expect(missingQuest.message).toContain('任务不存在');
    const missingId = applyQuestEvent(state, quests, { type: 'startQuest' });
    expect(missingId.message).toContain('缺少任务 ID');
  });
});

describe('任务试玩 HUD 进度与摘要', () => {
  it('计算旗帜/物品/击杀条件进度并解析名称回退', () => {
    const state = createQuestSimState({
      flags: { met_elder: true },
      items: { herb: 1 },
      kills: { wolf: 3 },
    });
    const item = buildRequirementStatus(
      { type: 'item', itemId: 'herb', count: 2, label: '' },
      state,
      references,
    );
    expect(item).toMatchObject({
      type: 'item',
      label: '药草',
      rawLabel: '',
      current: 1,
      target: 2,
      met: false,
      text: '药草 1/2',
    });
    const itemMet = buildRequirementStatus(
      { type: 'item', itemId: 'herb', count: 2, label: '月见草' },
      createQuestSimState({ items: { herb: 2 } }),
      references,
    );
    expect(itemMet.label).toBe('月见草');
    expect(itemMet.met).toBe(true);
    const flag = buildRequirementStatus(
      { type: 'flag', flag: 'met_elder', label: '' },
      state,
      references,
    );
    expect(flag).toMatchObject({ current: 1, target: 1, met: true, label: 'met_elder' });
    const kill = buildRequirementStatus(
      { type: 'kill', enemyId: 'wolf', count: 2, label: '' },
      state,
      references,
    );
    expect(kill).toMatchObject({ current: 3, target: 2, met: true, label: '野狼' });
    const fallback = buildRequirementStatus(
      { type: 'item', itemId: 'unknown_item', count: 0, label: '' },
      createQuestSimState(),
      references,
    );
    expect(fallback.label).toBe('unknown_item');
    expect(fallback.target).toBe(1);
    expect(fallback.met).toBe(false);
  });

  it('从流程中提取对话/遭遇触发器并跳过条件引用', () => {
    const triggers = questTriggersFromFlow(linksWithTriggers());
    expect(triggers.map((trigger) => trigger.kind)).toEqual([
      'start',
      'advance',
      'complete',
      'complete',
    ]);
    expect(triggers[0]).toMatchObject({
      source: 'dialogue',
      sourceId: 'elder',
      nodeId: 'start',
      eventType: 'startQuest',
      kind: 'start',
    });
    expect(triggers[3]).toMatchObject({
      source: 'encounter',
      sourceId: 'boss',
      eventType: 'completeQuest',
      kind: 'complete',
    });
    expect(triggers[3]?.label).toContain('遭遇 boss');
    expect(questTriggersFromFlow(undefined)).toEqual([]);
  });

  it('汇总阶段状态、HUD 条件与“条件满足但无推进触发器”提示', () => {
    const quest = demoQuest();
    const metNoTriggers = buildQuestSimSummary(
      quest,
      createQuestSimState({
        progress: { demo: { status: 'active', stage: 0 } },
        items: { herb: 2 },
      }),
      references,
    );
    expect(metNoTriggers.status).toBe('active');
    expect(metNoTriggers.requirementMet).toBe(true);
    expect(metNoTriggers.requirement?.text).toBe('药草 2/2');
    expect(metNoTriggers.stages[0]).toMatchObject({ current: true, completed: false });
    expect(metNoTriggers.stages[0]?.requirement?.met).toBe(true);
    expect(metNoTriggers.stages[1]?.requirement?.met).toBe(false);
    expect(
      metNoTriggers.warnings.some(
        (warning) => warning.includes('已满足') && warning.includes('没有任何推进触发器'),
      ),
    ).toBe(true);
    expect(metNoTriggers.objective).toBe('收集药草');

    const withFlow = buildQuestSimSummary(
      quest,
      createQuestSimState({
        progress: { demo: { status: 'active', stage: 0 } },
        items: { herb: 2 },
      }),
      references,
      linksWithTriggers(),
    );
    expect(withFlow.advanceTriggerCount).toBe(1);
    expect(withFlow.completeTriggerCount).toBe(2);
    expect(withFlow.startTriggerCount).toBe(1);
    expect(
      withFlow.warnings.some(
        (warning) => warning.includes('条件只驱动 HUD 进度') && !warning.includes('没有任何推进触发器'),
      ),
    ).toBe(true);

    const activeNoStart = buildQuestSimSummary(
      quest,
      createQuestSimState({
        progress: { demo: { status: 'active', stage: 1 } },
        kills: { wolf: 1 },
      }),
      references,
    );
    expect(activeNoStart.currentStageIndex).toBe(1);
    expect(activeNoStart.stages[0]?.completed).toBe(true);
    expect(activeNoStart.stages[1]?.current).toBe(true);
    expect(activeNoStart.requirement?.met).toBe(true);
    expect(activeNoStart.objective).toBe('讨伐野狼');

    const notStarted = buildQuestSimSummary(quest, createQuestSimState(), references);
    expect(notStarted.status).toBe('not_started');
    expect(notStarted.objective).toBe('尚未接取');
    expect(notStarted.warnings.some((warning) => warning.includes('没有开始来源'))).toBe(true);

    const completed = buildQuestSimSummary(
      quest,
      createQuestSimState({
        progress: { demo: { status: 'completed', stage: 2 } },
        flags: { 'quest_completed:demo': true },
      }),
      references,
    );
    expect(completed.status).toBe('completed');
    expect(completed.objective).toBe('已完成');
    expect(completed.stage).toBe(2);
    expect(completed.stages.every((stage) => stage.completed)).toBe(true);
    expect(completed.rewards.items[0]?.name).toBe('治疗药水');
  });

  it('阶段索引越界时提示并回退显示', () => {
    const summary = buildQuestSimSummary(
      demoQuest(),
      createQuestSimState({
        progress: { demo: { status: 'active', stage: 9 } },
      }),
      references,
    );
    expect(summary.currentStageIndex).toBeNull();
    expect(summary.warnings.some((warning) => warning.includes('越界'))).toBe(true);
    expect(summary.objective).toContain('越界');
  });
});

describe('任务试玩快捷操作与奖励格式化', () => {
  it('支持满足当前阶段/全部条件与直接设置进度，且不修改原状态', () => {
    const quest = demoQuest();
    const initial = createQuestSimState({
      flags: { other: true },
      items: { herb: 5 },
      kills: { wolf: 0 },
    });
    const one = satisfyRequirement(initial, {
      type: 'item',
      itemId: 'herb',
      count: 2,
      label: '',
    });
    expect(one.items.herb).toBe(5);
    expect(initial.items.herb).toBe(5);
    const flag = satisfyRequirement(initial, {
      type: 'flag',
      flag: 'met_elder',
      label: '',
    });
    expect(flag.flags.met_elder).toBe(true);
    expect(flag.flags.other).toBe(true);
    const stage = satisfyStageRequirement(createQuestSimState(), quest, 1);
    expect(stage.kills.wolf).toBe(1);
    const noRequirement = satisfyStageRequirement(initial, { ...quest, stages: [{ objective: '无' }] }, 0);
    expect(noRequirement).toBe(initial);
    const all = satisfyAllRequirements(createQuestSimState(), quest);
    expect(all.items.herb).toBe(2);
    expect(all.kills.wolf).toBe(1);

    const active = setSimulatedQuestProgress(createQuestSimState(), quest, 'active', 9);
    expect(active.progress.demo).toEqual({ status: 'active', stage: 1 });
    const completed = setSimulatedQuestProgress(active, quest, 'completed');
    expect(completed.progress.demo).toEqual({ status: 'completed', stage: 2 });
    const reset = setSimulatedQuestProgress(completed, quest, 'not_started');
    expect(reset.progress.demo).toBeUndefined();
    expect(completed.progress.demo?.status).toBe('completed');
  });

  it('格式化奖励摘要与名称回退', () => {
    const summary = summarizeQuestRewards(demoQuest(), references);
    expect(summary).toEqual({
      gold: 50,
      exp: 20,
      items: [{ itemId: 'potion', name: '治疗药水', count: 2 }],
    });
    expect(formatSimRewards(summary)).toBe('获得 50 金币、20 经验、治疗药水×2');
    expect(formatSimRewards({ gold: 0, exp: 0, items: [] })).toBe('没有可结算的奖励');
    expect(formatSimRewards(null)).toBe('');
    const unknown = summarizeQuestRewards(
      {
        ...demoQuest(),
        rewards: { gold: 'bad' as unknown as number, items: [{ itemId: 'mystery', count: 1 }] },
      },
      references,
    );
    expect(unknown.gold).toBe(0);
    expect(unknown.items[0]?.name).toBe('mystery');
    const state: QuestSimState = createQuestSimState();
    expect(state.gold).toBe(0);
  });
});
