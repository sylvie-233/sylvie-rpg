import { describe, expect, it } from 'vitest';

import type { DialogueCondition, DialogueDef } from '@sylvie/types';

import {
  advancePreview,
  applyPreviewEffects,
  buildDialogueEdges,
  checkCondition,
  choosePreview,
  collectReferences,
  conditionSummary,
  createPreviewResources,
  dialogueStats,
  duplicateNode,
  effectSummary,
  normalizeDialogues,
  outgoingPorts,
  parseTags,
  resolveLayout,
  startPreview,
  startPreviewFrom,
  validateDialogues,
  visibleChoices,
} from '../src/lib/dialogue-model';
import type { PreviewDefinitions } from '../src/lib/dialogue-model';
import {
  createPreviewScenario,
  parsePreviewScenario,
  parsePreviewScenarioList,
  previewResourcesFromScenario,
  serializePreviewScenario,
  validatePreviewScenario,
} from '../src/lib/preview-scenario';

const DEFINITIONS: PreviewDefinitions = {
  quests: {
    main: {
      title: '主线任务',
      stageCount: 2,
      rewards: {
        gold: 100,
        items: [{ itemId: 'potion', count: 2 }],
      },
    },
  },
  puzzles: {
    gate: {
      id: 'gate',
      name: '月门',
      switches: [
        { id: 'sun', label: '日' },
        { id: 'moon', label: '月' },
      ],
      solvedFlag: 'gate_solved',
      solvedText: '石门缓缓打开。',
      rewards: {
        gold: 50,
        items: [{ itemId: 'key', count: 1 }],
      },
    },
  },
};

function resources() {
  return createPreviewResources(DEFINITIONS);
}

describe('对话预览语义', () => {
  it('空文本节点跳过前执行效果并记录访问，遇到中断效果会停止', () => {
    const dialogue: DialogueDef = {
      id: 'route',
      entry: 'start',
      nodes: {
        start: {
          text: '',
          effects: [
            { type: 'giveItem', itemId: 'herb', count: 2 },
            { type: 'setFlag', flag: 'prepared' },
          ],
          next: 'route',
        },
        route: {
          text: '',
          condition: { flag: 'route_ok' },
          next: 'target',
          fallback: 'miss',
        },
        target: { text: '到达' },
        miss: { text: '走错' },
      },
    };
    const initial = resources();
    initial.flags.route_ok = true;
    const preview = startPreview(dialogue, initial);
    expect(preview.nodeId).toBe('target');
    expect(preview.state.items.herb).toBe(2);
    expect(preview.state.flags.prepared).toBe(true);
    expect(preview.visited).toEqual(['start', 'route', 'target']);
    expect(preview.logs.join(' ')).toContain('获得 herb ×2');

    const interrupted = startPreview(
      {
        id: 'stop_route',
        entry: 'start',
        nodes: {
          start: {
            text: '',
            effects: [
              { type: 'giveItem', itemId: 'herb', count: 1 },
              { type: 'ending' },
            ],
            next: 'after',
          },
          after: { text: '不应到达' },
        },
      },
      resources(),
    );
    expect(interrupted.ended).toBe(true);
    expect(interrupted.stopped).toBe('进入结局');
    expect(interrupted.state.items.herb).toBe(1);
    expect(interrupted.visited).toEqual(['start']);
  });

  it('visited 覆盖所有经过节点（含空文本路由节点）', () => {
    const dialogue: DialogueDef = {
      id: 'coverage',
      entry: 'a',
      nodes: {
        a: { text: '', next: 'b' },
        b: { text: '', next: 'c' },
        c: { text: '', next: 'd' },
        d: { text: '终点' },
      },
    };
    const preview = startPreview(dialogue, resources());
    expect(preview.visited).toEqual(['a', 'b', 'c', 'd']);
    expect(preview.visited.length).toBe(Object.keys(dialogue.nodes).length);
  });

  it('有可见选项时不能推进；全部选项不可用时沿 next 兜底继续', () => {
    const dialogue: DialogueDef = {
      id: 'choices',
      entry: 'start',
      nodes: {
        start: {
          text: '选择',
          effects: [{ type: 'setFlag', flag: 'left_start' }],
          next: 'fallback_node',
          choices: [
            {
              label: '隐藏选项',
              condition: { flag: 'secret' },
              next: 'secret_node',
            },
          ],
        },
        fallback_node: { text: '兜底' },
        secret_node: { text: '隐藏' },
      },
    };
    const start = startPreview(dialogue, resources());
    expect(start.nodeId).toBe('start');
    expect(start.visited).toEqual(['start']);
    expect(visibleChoices(start.node, start.state)).toEqual([]);
    const fallback = advancePreview(dialogue, start);
    expect(fallback.nodeId).toBe('fallback_node');
    expect(fallback.state.flags.left_start).toBe(true);
    expect(fallback.visited).toEqual(['start', 'fallback_node']);

    const opened = resources();
    opened.flags.secret = true;
    const openedStart = startPreview(dialogue, opened);
    expect(visibleChoices(openedStart.node, openedStart.state)).toHaveLength(1);
    const blocked = advancePreview(dialogue, openedStart);
    expect(blocked.nodeId).toBe('start');
    expect(blocked.state.flags.left_start).toBeUndefined();
    const chosen = choosePreview(dialogue, openedStart, 0);
    expect(chosen.nodeId).toBe('secret_node');
    expect(chosen.state.flags.left_start).toBe(true);
    expect(chosen.visited).toEqual(['start', 'secret_node']);

    // choices 节点的 next 端口与边仍保留，作为全部选项不可用时的兜底
    expect(outgoingPorts(dialogue.nodes.start!).map((port) => port.handle)).toContain(
      'next',
    );
    expect(
      buildDialogueEdges(dialogue).some(
        (edge) => edge.kind === 'next' && edge.target === 'fallback_node',
      ),
    ).toBe(true);
    const issues = validateDialogues({ choices: dialogue });
    expect(
      issues.some(
        (issue) => issue.message.includes('next') && issue.message.includes('兜底'),
      ),
    ).toBe(true);
  });

  it('选项全部不可用且未设置 next 时可推进到结束', () => {
    const dialogue: DialogueDef = {
      id: 'dead_end_choices',
      entry: 'start',
      nodes: {
        start: {
          text: '只有隐藏选项',
          choices: [{ label: '隐藏', condition: { flag: 'secret' } }],
        },
      },
    };
    const preview = startPreview(dialogue, resources());
    const ended = advancePreview(dialogue, preview);
    expect(ended.ended).toBe(true);
    expect(ended.nodeId).toBeNull();
    expect(ended.visited).toEqual(['start']);
  });

  it('从任意节点开始预览并保留当前模拟状态', () => {
    const dialogue: DialogueDef = {
      id: 'start_any',
      entry: 'intro',
      nodes: {
        intro: { text: '入口', next: 'middle' },
        middle: {
          text: '中段',
          effects: [{ type: 'setFlag', flag: 'passed_middle' }],
          next: 'end',
        },
        end: { text: '结束' },
      },
    };
    const initial = resources();
    initial.flags.ready = true;
    initial.gold = 88;
    const fromMiddle = startPreview(dialogue, initial, 'middle');
    expect(fromMiddle.startedFrom).toBe('middle');
    expect(fromMiddle.nodeId).toBe('middle');
    expect(fromMiddle.state.flags.ready).toBe(true);
    expect(fromMiddle.state.gold).toBe(88);
    const ended = advancePreview(dialogue, fromMiddle);
    expect(ended.nodeId).toBe('end');
    expect(ended.state.flags.passed_middle).toBe(true);
    expect(ended.startedFrom).toBe('middle');

    const fromEntry = startPreview(dialogue, initial);
    expect(fromEntry.startedFrom).toBe('intro');
    expect(fromEntry.nodeId).toBe('intro');
    expect(startPreviewFrom(dialogue, initial, 'end').nodeId).toBe('end');
  });

  it('questStage 使用与运行时一致的严格相等判断', () => {
    const dialogue: DialogueDef = {
      id: 'quest_stage',
      entry: 'check',
      nodes: {
        check: {
          text: '',
          condition: { questId: 'main', questStatus: 'active', questStage: 1 },
          next: 'right',
          fallback: 'wrong',
        },
        right: { text: '阶段匹配' },
        wrong: { text: '阶段不匹配' },
      },
    };
    const state = resources();
    state.quests.main = { status: 'active', stage: 1 };
    expect(startPreview(dialogue, state).nodeId).toBe('right');
    state.quests.main = { status: 'active', stage: 2 };
    expect(startPreview(dialogue, state).nodeId).toBe('wrong');
  });

  it('completeQuest / advanceQuest 对齐任务定义、完成旗帜与奖励', () => {
    const initial = resources();
    initial.quests.main = { status: 'active', stage: 0 };
    const completed = applyPreviewEffects(
      [{ type: 'completeQuest', questId: 'main' }],
      initial,
    );
    expect(completed.state.quests.main).toEqual({ status: 'completed', stage: 2 });
    expect(completed.state.flags['quest_completed:main']).toBe(true);
    expect(completed.state.gold).toBe(100);
    expect(completed.state.items.potion).toBe(2);
    expect(completed.logs.join(' ')).toContain('主线任务');
    expect(completed.logs.join(' ')).toContain('金币 +100');

    const repeated = applyPreviewEffects(
      [{ type: 'completeQuest', questId: 'main' }],
      completed.state,
    );
    expect(repeated.state.gold).toBe(100);
    expect(repeated.state.items.potion).toBe(2);
    expect(repeated.logs.join(' ')).toContain('已经完成');

    const advancedStart = resources();
    advancedStart.quests.main = { status: 'active', stage: 1 };
    const advanced = applyPreviewEffects(
      [{ type: 'advanceQuest', questId: 'main' }],
      advancedStart,
    );
    expect(advanced.state.quests.main).toEqual({ status: 'completed', stage: 2 });
    expect(advanced.state.flags['quest_completed:main']).toBe(true);
    expect(advanced.state.gold).toBe(100);
    expect(advanced.state.items.potion).toBe(2);

    const started = applyPreviewEffects(
      [{ type: 'startQuest', questId: 'main' }],
      resources(),
    );
    expect(started.state.quests.main).toEqual({ status: 'active', stage: 0 });
    const duplicateStart = applyPreviewEffects(
      [{ type: 'startQuest', questId: 'main' }],
      started.state,
    );
    expect(duplicateStart.state.quests.main).toEqual({ status: 'active', stage: 0 });
  });

  it('takeItem / takeGold / rest 余额不足时拒绝效果并记录提示，不 clamp', () => {
    const initial = resources();
    initial.items.herb = 2;
    initial.gold = 10;
    const rejected = applyPreviewEffects(
      [
        { type: 'takeItem', itemId: 'herb', count: 5 },
        { type: 'takeGold', amount: 20 },
        { type: 'rest', cost: 15 },
      ],
      initial,
    );
    expect(rejected.state.items.herb).toBe(2);
    expect(rejected.state.gold).toBe(10);
    expect(rejected.stopped).toBeUndefined();
    expect(rejected.logs.filter((log) => log.includes('已跳过'))).toHaveLength(3);
    expect(rejected.logs.join(' ')).toContain('物品 herb 不足');
    expect(rejected.logs.join(' ')).toContain('金币不足');
    expect(rejected.logs.join(' ')).toContain('无法休息');

    const accepted = applyPreviewEffects(
      [
        { type: 'takeItem', itemId: 'herb', count: 2 },
        { type: 'takeGold', amount: 4 },
        { type: 'rest', cost: 6 },
      ],
      initial,
    );
    expect(accepted.state.items.herb).toBe(0);
    expect(accepted.state.gold).toBe(0);
    expect(accepted.logs.join(' ')).toContain('失去 herb ×2');
  });

  it('affinity 条件与效果累加、截断并记录日志', () => {
    const initial = resources();
    initial.affinity.selene = 980;
    const applied = applyPreviewEffects(
      [
        { type: 'affinity', memberId: 'selene', amount: 30 },
        { type: 'affinity', memberId: 'gareth', amount: -10 },
      ],
      initial,
    );
    expect(applied.state.affinity.selene).toBe(999);
    expect(applied.state.affinity.gareth).toBe(0);
    expect(applied.logs.join(' ')).toContain('selene');
    expect(applied.logs.join(' ')).toContain('当前 999');

    const conditionState = resources();
    conditionState.affinity.selene = 60;
    expect(
      checkCondition({ affinityMemberId: 'selene', minAffinity: 50 }, conditionState),
    ).toBe(true);
    conditionState.affinity.selene = 40;
    expect(
      checkCondition({ affinityMemberId: 'selene', minAffinity: 50 }, conditionState),
    ).toBe(false);
  });

  it('puzzleSwitch 切换开关、解开谜题后写入旗帜并只结算一次奖励', () => {
    const first = applyPreviewEffects(
      [{ type: 'puzzleSwitch', puzzleId: 'gate', switchId: 'sun' }],
      resources(),
    );
    expect(first.state.puzzles.gate).toEqual({
      switches: { sun: true, moon: false },
      solved: false,
    });
    expect(first.state.flags.gate_solved).toBeUndefined();
    expect(first.logs.join(' ')).toContain('日');
    expect(first.logs.join(' ')).toContain('亮起');

    const second = applyPreviewEffects(
      [{ type: 'puzzleSwitch', puzzleId: 'gate', switchId: 'moon' }],
      first.state,
    );
    expect(second.state.puzzles.gate).toEqual({
      switches: { sun: true, moon: true },
      solved: true,
    });
    expect(second.state.flags.gate_solved).toBe(true);
    expect(second.state.gold).toBe(50);
    expect(second.state.items.key).toBe(1);
    expect(second.logs.join(' ')).toContain('解开');
    expect(second.logs.join(' ')).toContain('石门缓缓打开');

    const third = applyPreviewEffects(
      [{ type: 'puzzleSwitch', puzzleId: 'gate', switchId: 'sun' }],
      second.state,
    );
    expect(third.state.gold).toBe(50);
    expect(third.state.items.key).toBe(1);
    expect(third.state.flags.gate_solved).toBe(true);

    const unknown = applyPreviewEffects(
      [{ type: 'puzzleSwitch', puzzleId: 'missing', switchId: 'x' }],
      resources(),
    );
    expect(unknown.logs.join(' ')).toContain('未知机关');
  });

  it('对话统计不把仅带 fallback 的条件路由节点算作结局', () => {
    const dialogue: DialogueDef = {
      id: 'routing',
      entry: 'route',
      nodes: {
        route: { text: '', condition: { flag: 'x' }, fallback: 'end' },
        end: { text: '结束' },
      },
    };
    const stats = dialogueStats(dialogue);
    expect(stats.endings).toBe(1);
  });

  it('复制节点使用 resolveLayout 真实坐标偏移', () => {
    const dialogue: DialogueDef = {
      id: 'dup',
      entry: 'a',
      nodes: {
        a: { text: 'A', next: 'b' },
        b: { text: 'B' },
      },
    };
    const resolved = resolveLayout(dialogue);
    const result = duplicateNode(dialogue, 'a');
    expect(result.newId).toBe('a_copy');
    expect(result.dialogue.layout?.[result.newId]).toEqual({
      x: (resolved.a?.x ?? 0) + 60,
      y: (resolved.a?.y ?? 0) + 80,
    });
  });
});

describe('羁绊条件与引用收集', () => {
  it('规范化往返保留 affinity 条件，并收集羁绊/机关引用', () => {
    const raw = {
      selene: {
        entry: 'start',
        nodes: {
          start: {
            text: '',
            condition: {
              affinityMemberId: 'selene',
              minAffinity: 50,
              notFlag: 'selene_bond_50',
            },
            next: 'close',
            fallback: 'other',
          },
          close: {
            text: '羁绊',
            effects: [
              { type: 'affinity', memberId: 'selene', amount: 20 },
              { type: 'puzzleSwitch', puzzleId: 'gate', switchId: 'sun' },
            ],
          },
          other: { text: '其他' },
        },
      },
    };
    const normalized = normalizeDialogues(raw);
    expect(normalized.selene?.nodes.start?.condition).toEqual({
      affinityMemberId: 'selene',
      minAffinity: 50,
      notFlag: 'selene_bond_50',
    });
    const roundTrip = normalizeDialogues(structuredClone(normalized));
    expect(roundTrip.selene?.nodes.start?.condition).toEqual(
      normalized.selene?.nodes.start?.condition,
    );

    const refs = collectReferences(normalized);
    expect(refs.members).toContain('selene');
    expect(refs.puzzles).toContain('gate');
    expect(refs.puzzleSwitches).toContain('gate:sun');
    expect(
      conditionSummary(normalized.selene!.nodes.start!.condition!),
    ).toContain('羁绊 selene ≥ 50');
    expect(
      effectSummary({ type: 'affinity', memberId: 'selene', amount: -5 }),
    ).toContain('selene');
    expect(
      effectSummary({ type: 'puzzleSwitch', puzzleId: 'gate', switchId: 'sun' }),
    ).toContain('gate/sun');
  });

  it('数值字段规范化与校验拒绝越界值', () => {
    const normalized = normalizeDialogues({
      demo: {
        entry: 'a',
        nodes: {
          a: {
            text: 'x',
            condition: {
              itemId: 'herb',
              minItem: 0,
              affinityMemberId: 'selene',
              minAffinity: 30,
            },
          },
        },
      },
    });
    expect(normalized.demo?.nodes.a?.condition).toEqual({
      itemId: 'herb',
      affinityMemberId: 'selene',
      minAffinity: 30,
    });

    const issues = validateDialogues({
      demo: {
        id: 'demo',
        entry: 'a',
        nodes: {
          a: {
            text: 'x',
            condition: {
              itemId: 'herb',
              minItem: 0,
              affinityMemberId: 'selene',
              minAffinity: -1,
            },
          },
        },
      },
    });
    expect(issues.some((issue) => issue.message.includes('minItem'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('minAffinity'))).toBe(true);
  });
});

describe('预览情景模型', () => {
  function sampleResources() {
    const state = resources();
    state.flags.opened = true;
    state.items.herb = 2;
    state.quests.main = { status: 'active', stage: 1 };
    state.kills.slime = 3;
    state.gold = 42;
    state.affinity.selene = 60;
    state.puzzles.gate = {
      switches: { sun: true, moon: false },
      solved: false,
    };
    return state;
  }

  it('情景创建、序列化、反序列化往返一致', () => {
    const resourcesState = sampleResources();
    const scenario = createPreviewScenario('  月门测试  ', resourcesState);
    expect(scenario.name).toBe('月门测试');
    expect(scenario.version).toBe(1);
    expect(scenario.affinity).toEqual({ selene: 60 });
    expect(scenario.puzzles.gate).toEqual({
      switches: { sun: true, moon: false },
      solved: false,
    });

    const text = serializePreviewScenario(scenario);
    expect(parsePreviewScenario(text)).toEqual(scenario);
    expect(parsePreviewScenarioList(`[${text}]`)).toEqual([scenario]);

    const restored = previewResourcesFromScenario(scenario, resourcesState);
    expect(restored.flags).toEqual(scenario.flags);
    expect(restored.items).toEqual(scenario.items);
    expect(restored.quests).toEqual(scenario.quests);
    expect(restored.affinity).toEqual(scenario.affinity);
    expect(restored.puzzles).toEqual(scenario.puzzles);
    expect(restored.questDefs).toEqual(DEFINITIONS.quests);
    expect(restored.puzzleDefs).toEqual(DEFINITIONS.puzzles);
  });

  it('情景校验拒绝损坏 JSON 与非法字段', () => {
    expect(validatePreviewScenario({ name: '合法' })).toEqual([]);
    expect(validatePreviewScenario({ name: '' }).length).toBeGreaterThan(0);
    expect(validatePreviewScenario({ name: 'x', gold: -1 }).length).toBeGreaterThan(0);
    expect(
      validatePreviewScenario({ name: 'x', flags: { a: 'yes' } }).length,
    ).toBeGreaterThan(0);
    expect(
      validatePreviewScenario({
        name: 'x',
        puzzles: { gate: { switches: { sun: 1 }, solved: false } },
      }).length,
    ).toBeGreaterThan(0);
    expect(() => parsePreviewScenario('{invalid')).toThrow('情景 JSON 解析失败');
    expect(() => parsePreviewScenario({ name: 'x', version: 2 })).toThrow(
      '不支持的情景版本',
    );
    expect(() => parsePreviewScenarioList(JSON.stringify([{}]))).toThrow(
      '第 1 个情景无效',
    );
  });

  it('标签解析保留多个标签并去重', () => {
    expect(parseTags('#start #shop,  #start  测试，商店')).toEqual([
      'start',
      'shop',
      '测试',
      '商店',
    ]);
    expect(parseTags('   ')).toEqual([]);
  });

  it('playCutscene 效果收集剧情演出引用、生成摘要并在预览中停止', () => {
    const dialogue: DialogueDef = {
      id: 'show',
      entry: 'start',
      nodes: {
        start: {
          text: '准备观看演出。',
          effects: [{ type: 'playCutscene', cutsceneId: 'intro_cutscene' }],
        },
        after: { text: '不应到达' },
      },
    };
    const refs = collectReferences({ show: dialogue });
    expect(refs.cutscenes).toEqual(['intro_cutscene']);
    expect(
      effectSummary({ type: 'playCutscene', cutsceneId: 'intro_cutscene' }),
    ).toContain('intro_cutscene');
    const started = startPreview(dialogue, resources());
    expect(started.nodeId).toBe('start');
    const preview = advancePreview(dialogue, started);
    expect(preview.ended).toBe(true);
    expect(preview.logs.join(' ')).toContain('播放剧情演出：intro_cutscene');
  });
});

describe('对话条件 OR 分组（anyOf）', () => {
  const wrap = (depth: number): DialogueCondition => {
    let condition: DialogueCondition = { flag: 'leaf' };
    for (let index = 0; index < depth; index += 1) {
      condition = { anyOf: [condition] };
    }
    return condition;
  };

  it('规范化往返保留嵌套 anyOf、清理无效项并保留空数组', () => {
    const normalized = normalizeDialogues({
      demo: {
        entry: 'a',
        nodes: {
          a: {
            text: 'x',
            condition: {
              flag: 'gate',
              anyOf: [
                null,
                {},
                { flag: 'a', notFlag: 'b' },
                {
                  anyOf: [
                    { itemId: 'herb', minItem: 2 },
                    { minGold: -5 },
                  ],
                },
              ],
            },
          },
        },
      },
    });
    const expected: DialogueCondition = {
      flag: 'gate',
      anyOf: [
        { flag: 'a', notFlag: 'b' },
        { anyOf: [{ itemId: 'herb', minItem: 2 }] },
      ],
    };
    expect(normalized.demo?.nodes.a?.condition).toEqual(expected);
    expect(
      normalizeDialogues(structuredClone(normalized)).demo?.nodes.a?.condition,
    ).toEqual(expected);

    const empty = normalizeDialogues({
      demo: {
        entry: 'a',
        nodes: { a: { text: 'x', condition: { anyOf: [] } } },
      },
    });
    expect(empty.demo?.nodes.a?.condition).toEqual({ anyOf: [] });

    const allowed = normalizeDialogues({
      demo: { entry: 'a', nodes: { a: { text: 'x', condition: wrap(4) } } },
    });
    expect(allowed.demo?.nodes.a?.condition).toEqual(wrap(4));

    const truncated = normalizeDialogues({
      demo: { entry: 'a', nodes: { a: { text: 'x', condition: wrap(5) } } },
    });
    expect(truncated.demo?.nodes.a?.condition).toBeUndefined();
    const withBase = normalizeDialogues({
      demo: {
        entry: 'a',
        nodes: {
          a: {
            text: 'x',
            condition: { flag: 'root', anyOf: [wrap(5)] },
          },
        },
      },
    });
    expect(withBase.demo?.nodes.a?.condition).toEqual({ flag: 'root' });
  });

  it('校验 anyOf 非空、非数组、嵌套深度与子条件数值', () => {
    const issues = validateDialogues({
      demo: {
        id: 'demo',
        entry: 'a',
        nodes: {
          a: {
            text: 'x',
            condition: {
              anyOf: [
                { minItem: 0 },
                { anyOf: [{ minAffinity: -1 }, { minGold: 1.5 }] },
              ],
            },
          },
        },
      },
    });
    expect(issues.some((issue) => issue.message.includes('minItem'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('minAffinity'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('minGold'))).toBe(true);

    const emptyIssues = validateDialogues({
      demo: {
        id: 'demo',
        entry: 'a',
        nodes: { a: { text: 'x', condition: { anyOf: [] } } },
      },
    });
    expect(
      emptyIssues.some(
        (issue) =>
          issue.severity === 'warning' && issue.message.includes('anyOf（任一满足）条件组为空'),
      ),
    ).toBe(true);

    const nonArrayIssues = validateDialogues({
      demo: {
        id: 'demo',
        entry: 'a',
        nodes: {
          a: {
            text: 'x',
            condition: { anyOf: 'bad' } as unknown as DialogueCondition,
          },
        },
      },
    });
    expect(
      nonArrayIssues.some((issue) => issue.message.includes('anyOf 必须是条件数组')),
    ).toBe(true);

    const depthIssues = validateDialogues({
      demo: {
        id: 'demo',
        entry: 'a',
        nodes: { a: { text: 'x', condition: wrap(5) } },
      },
    });
    expect(
      depthIssues.some((issue) => issue.message.includes('最大深度 4')),
    ).toBe(true);
    const withinDepth = validateDialogues({
      demo: {
        id: 'demo',
        entry: 'a',
        nodes: { a: { text: 'x', condition: wrap(4) } },
      },
    });
    expect(withinDepth.some((issue) => issue.message.includes('最大深度'))).toBe(false);

    const emptyChildIssues = validateDialogues({
      demo: {
        id: 'demo',
        entry: 'a',
        nodes: { a: { text: 'x', condition: { anyOf: [{}] } } },
      },
    });
    expect(
      emptyChildIssues.some(
        (issue) =>
          issue.severity === 'warning' && issue.message.includes('为空条件（恒成立）'),
      ),
    ).toBe(true);
  });

  it('摘要可读展示 OR 分组且递归收集引用', () => {
    const condition: DialogueCondition = {
      flag: 'gate',
      anyOf: [
        { flag: 'a' },
        { anyOf: [{ minGold: 10 }, { itemId: 'herb', minItem: 2 }] },
      ],
    };
    expect(conditionSummary(condition)).toBe(
      '有旗帜 gate 且 任一满足：[有旗帜 a；任一满足：[金币 ≥ 10；herb ≥ 2]]',
    );
    expect(conditionSummary({ anyOf: [] })).toBe('空条件');

    const refs = collectReferences({
      demo: {
        id: 'demo',
        entry: 'a',
        nodes: {
          a: {
            text: 'x',
            condition: {
              anyOf: [
                { flag: 'a', itemId: 'herb', questId: 'q1' },
                { anyOf: [{ killEnemyId: 'slime', affinityMemberId: 'selene' }] },
              ],
            },
            choices: [
              {
                label: '选项',
                condition: { anyOf: [{ itemId: 'potion' }, { flag: 'choice_or' }] },
              },
            ],
          },
        },
      },
    });
    expect(refs.flags).toEqual(['a', 'choice_or']);
    expect(refs.items).toEqual(['herb', 'potion']);
    expect(refs.quests).toEqual(['q1']);
    expect(refs.kills).toEqual(['slime']);
    expect(refs.members).toEqual(['selene']);
  });

  it('预览与选项条件递归支持 anyOf 与空数组语义', () => {
    const state = resources();
    state.flags.a = true;
    expect(
      checkCondition(
        { flag: 'gate', anyOf: [{ flag: 'a' }, { flag: 'b' }] },
        state,
      ),
    ).toBe(false);
    state.flags.gate = true;
    expect(
      checkCondition(
        { flag: 'gate', anyOf: [{ flag: 'a' }, { flag: 'b' }] },
        state,
      ),
    ).toBe(true);
    state.flags.a = false;
    state.flags.b = true;
    expect(
      checkCondition(
        { flag: 'gate', anyOf: [{ flag: 'a' }, { flag: 'b' }] },
        state,
      ),
    ).toBe(true);
    expect(
      checkCondition(
        {
          anyOf: [
            { flag: 'a' },
            { anyOf: [{ flag: 'b' }, { minGold: 20 }] },
          ],
        },
        state,
      ),
    ).toBe(true);
    expect(checkCondition({ anyOf: [] }, state)).toBe(true);
    expect(checkCondition({ flag: 'gate', anyOf: [] }, state)).toBe(true);
    expect(
      checkCondition(
        { anyOf: [{ minGold: 10 }, { itemId: 'herb', minItem: 2 }] },
        state,
      ),
    ).toBe(false);
    state.gold = 10;
    expect(
      checkCondition(
        { anyOf: [{ minGold: 10 }, { itemId: 'herb', minItem: 2 }] },
        state,
      ),
    ).toBe(true);

    const rawDialogue = {
      demo: {
        entry: 'start',
        nodes: {
          start: { text: '开始', next: 'route' },
          route: {
            text: '',
            condition: {
              anyOf: [
                { flag: 'a' },
                { anyOf: [{ flag: 'b' }, { minGold: 20 }] },
              ],
            },
            next: 'yes',
            fallback: 'no',
          },
          yes: { text: '满足' },
          no: { text: '不满足' },
          choices: {
            text: '请选择',
            choices: [
              {
                label: '条件 A',
                condition: {
                  flag: 'gate',
                  anyOf: [{ flag: 'a' }, { flag: 'b' }],
                },
                next: 'yes',
              },
              {
                label: '空 OR 组',
                condition: { anyOf: [] },
                next: 'no',
              },
            ],
          },
        },
      },
    };
    const normalized = normalizeDialogues(rawDialogue);
    const start = startPreview(normalized.demo!, resources());
    expect(start.nodeId).toBe('start');
    const route = advancePreview(normalized.demo!, start);
    // 默认无旗帜且金币为 0：route 条件不满足，落到 fallback
    expect(route.nodeId).toBe('no');

    const satisfied = resources();
    satisfied.flags.b = true;
    const matchedStart = startPreview(normalized.demo!, satisfied);
    const matched = advancePreview(normalized.demo!, matchedStart);
    expect(matched.nodeId).toBe('yes');

    const choiceNode = normalized.demo!.nodes.choices!;
    const choiceState = resources();
    choiceState.flags.gate = true;
    choiceState.flags.b = true;
    expect(visibleChoices(choiceNode, choiceState).map((choice) => choice.label)).toEqual([
      '条件 A',
      '空 OR 组',
    ]);
    choiceState.flags.gate = false;
    expect(visibleChoices(choiceNode, choiceState).map((choice) => choice.label)).toEqual([
      '空 OR 组',
    ]);
  });
});
