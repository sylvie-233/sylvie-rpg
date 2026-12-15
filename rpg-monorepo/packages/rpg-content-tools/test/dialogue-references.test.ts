import { describe, expect, it } from 'vitest';

import type {
  DialogueCondition,
  DialogueDef,
  GameEffect,
  PuzzleDef,
  RpgContentPack,
} from '@sylvie/types';

import {
  buildContentReferences,
  referenceSetsFromIndex,
  validateDialogueReferences,
} from '../src/references';
import type { DialogueReferenceSets } from '../src/references';

const BASE_SETS: DialogueReferenceSets = {
  items: ['herb'],
  quests: ['main'],
  shops: ['shop'],
  encounters: ['slime_encounter'],
  enemies: ['slime'],
  characters: ['hero', 'selene'],
  maps: ['village', 'forest'],
};

function singleDialogue(
  node: DialogueDef['nodes'][string],
): Record<string, DialogueDef> {
  return {
    demo: {
      id: 'demo',
      entry: 'start',
      nodes: { start: node },
    },
  };
}

describe('validateDialogueReferences 扩展校验', () => {
  it('报告空必填值（物品/任务/地图/角色/旗帜/出生点/提示文本）', () => {
    const dialogues = singleDialogue({
      text: '测试',
      condition: {
        itemId: '',
        questId: '',
        killEnemyId: '',
        flag: '',
        affinityMemberId: '',
      },
      effects: [
        { type: 'giveItem', itemId: '', count: 1 },
        { type: 'takeItem', itemId: '  ', count: 1 },
        { type: 'startQuest', questId: '' },
        { type: 'completeQuest', questId: '' },
        { type: 'warp', mapId: '', spawn: '' },
        { type: 'setFlag', flag: '' },
        { type: 'affinity', memberId: '', amount: 1 },
        { type: 'puzzleSwitch', puzzleId: '', switchId: '' },
        { type: 'notify', text: '' },
      ],
    });
    const issues = validateDialogueReferences(dialogues, BASE_SETS);
    const messages = issues.map((issue) => issue.message);
    expect(issues.every((issue) => issue.severity === 'error')).toBe(true);
    expect(messages).toContain('物品不能为空');
    expect(messages).toContain('任务不能为空');
    expect(messages).toContain('敌人不能为空');
    expect(messages).toContain('旗帜不能为空');
    expect(messages).toContain('羁绊角色不能为空');
    expect(messages).toContain('角色不能为空');
    expect(messages).toContain('出生点不能为空');
    expect(messages).toContain('提示文本不能为空');
    expect(messages).toContain('谜题不能为空');
    expect(messages.some((message) => message.includes('items') && message.includes('不能为空'))).toBe(true);
    expect(messages.some((message) => message.includes('quests') && message.includes('不能为空'))).toBe(true);
    expect(messages.some((message) => message.includes('maps') && message.includes('不能为空'))).toBe(true);
  });

  it('报告缺失必填字段的效果（未提供 itemId / spawn / switchId 等）', () => {
    const dialogues = singleDialogue({
      text: '缺失字段',
      effects: [
        { type: 'giveItem', count: 1 } as unknown as GameEffect,
        { type: 'warp', mapId: 'village' } as unknown as GameEffect,
        { type: 'puzzleSwitch', puzzleId: 'gate' } as unknown as GameEffect,
        { type: 'setFlag' } as unknown as GameEffect,
      ],
    });
    const messages = validateDialogueReferences(dialogues, BASE_SETS).map(
      (issue) => issue.message,
    );
    expect(messages).toContain('items不能为空');
    expect(messages).toContain('出生点不能为空');
    expect(messages).toContain('开关不能为空');
    expect(messages).toContain('旗帜不能为空');
  });

  it('校验羁绊条件与羁绊效果引用的角色是否存在', () => {
    const valid = singleDialogue({
      text: '羁绊',
      condition: { affinityMemberId: 'selene', minAffinity: 50 },
      effects: [{ type: 'affinity', memberId: 'hero', amount: 10 }],
    });
    expect(validateDialogueReferences(valid, BASE_SETS)).toEqual([]);

    const invalid = singleDialogue({
      text: '羁绊',
      condition: { affinityMemberId: 'nobody', minAffinity: 50 },
      choices: [
        {
          label: '接受',
          effects: [{ type: 'affinity', memberId: 'ghost', amount: 10 }],
        },
      ],
    });
    const issues = validateDialogueReferences(invalid, BASE_SETS);
    const messages = issues.map((issue) => issue.message);
    expect(messages).toContain('characters 引用了不存在的内容：nobody');
    expect(messages).toContain('characters 引用了不存在的内容：ghost');
    expect(issues).toHaveLength(2);
  });

  it('puzzleSwitch 在提供 puzzles 集合时校验谜题与开关，未提供时保持兼容', () => {
    const dialogues = singleDialogue({
      text: '机关',
      effects: [
        { type: 'puzzleSwitch', puzzleId: 'gate', switchId: 'sun' },
        { type: 'puzzleSwitch', puzzleId: 'missing', switchId: 'sun' },
        { type: 'puzzleSwitch', puzzleId: 'gate', switchId: 'bad' },
      ],
    });
    // 旧调用方不传 puzzles / puzzleSwitches 时，仅检查非空，不报不存在
    expect(validateDialogueReferences(dialogues, BASE_SETS)).toEqual([]);

    const setsWithPuzzles: DialogueReferenceSets = {
      ...BASE_SETS,
      puzzles: ['gate'],
      puzzleSwitches: { gate: ['sun', 'moon'] },
    };
    const issues = validateDialogueReferences(dialogues, setsWithPuzzles);
    const messages = issues.map((issue) => issue.message);
    expect(messages).toContain('puzzles 引用了不存在的内容：missing');
    expect(messages).toContain('puzzleSwitch 引用了不存在的开关：bad');
    expect(issues).toHaveLength(2);

    const validPuzzle = singleDialogue({
      text: '机关',
      effects: [{ type: 'puzzleSwitch', puzzleId: 'gate', switchId: 'moon' }],
    });
    expect(validateDialogueReferences(validPuzzle, setsWithPuzzles)).toEqual([]);
  });

  it('warp.spawn 在提供 mapSpawns 时校验出生点，未提供时兼容旧调用方', () => {
    const unknownSpawn = singleDialogue({
      text: '传送',
      effects: [{ type: 'warp', mapId: 'village', spawn: 'missing_spawn' }],
    });
    expect(validateDialogueReferences(unknownSpawn, BASE_SETS)).toEqual([]);

    const setsWithSpawns: DialogueReferenceSets = {
      ...BASE_SETS,
      mapSpawns: { village: ['start', 'inn'], forest: [] },
    };
    const issues = validateDialogueReferences(unknownSpawn, setsWithSpawns);
    expect(issues.map((issue) => issue.message)).toContain(
      'warp 引用了不存在的出生点：village/missing_spawn',
    );

    const validSpawn = singleDialogue({
      text: '传送',
      effects: [{ type: 'warp', mapId: 'village', spawn: 'start' }],
    });
    expect(validateDialogueReferences(validSpawn, setsWithSpawns)).toEqual([]);
  });

  it('从内容索引构建引用集合时包含机关与开关', () => {
    const puzzle: PuzzleDef = {
      id: 'gate',
      name: '月门',
      description: '',
      switches: [
        { id: 'sun', label: '日' },
        { id: 'moon', label: '月' },
      ],
      solvedFlag: 'gate_solved',
    };
    const content = {
      items: {},
      quests: {},
      shops: {},
      encounters: {},
      enemies: {},
      characters: {},
      maps: {},
      dialogues: {},
      skills: {},
      achievements: [],
      puzzles: { gate: puzzle },
    } as unknown as RpgContentPack;
    const index = buildContentReferences(content);
    expect(index.puzzles).toEqual([{ id: 'gate', name: '月门' }]);
    expect(index.puzzleSwitches).toEqual({ gate: ['sun', 'moon'] });
    const sets = referenceSetsFromIndex(index);
    expect(sets.puzzles).toEqual(['gate']);
    expect(sets.puzzleSwitches).toEqual({ gate: ['sun', 'moon'] });
  });

  it('递归校验 anyOf 子条件的引用、必填值与羁绊', () => {
    const valid = singleDialogue({
      text: 'OR 引用',
      condition: {
        anyOf: [
          { itemId: 'herb', minItem: 1 },
          {
            anyOf: [
              { questId: 'main', questStatus: 'active' },
              { killEnemyId: 'slime', minKills: 2 },
              { affinityMemberId: 'selene', minAffinity: 10 },
            ],
          },
        ],
      },
      choices: [
        {
          label: 'OR',
          condition: { anyOf: [{ itemId: 'herb' }, { questId: 'main' }] },
        },
      ],
    });
    expect(validateDialogueReferences(valid, BASE_SETS)).toEqual([]);

    const invalid = singleDialogue({
      text: 'OR 非法',
      condition: {
        anyOf: [
          { itemId: 'missing-item' },
          {
            anyOf: [
              { questId: 'missing-quest' },
              { killEnemyId: 'missing-enemy', minKills: 1 },
              { affinityMemberId: 'missing-member' },
            ],
          },
          { flag: '  ', itemId: '' },
        ],
      },
    });
    const messages = validateDialogueReferences(invalid, BASE_SETS).map(
      (issue) => issue.message,
    );
    expect(messages).toContain('items 引用了不存在的内容：missing-item');
    expect(messages).toContain('quests 引用了不存在的内容：missing-quest');
    expect(messages).toContain('enemies 引用了不存在的内容：missing-enemy');
    expect(messages).toContain('characters 引用了不存在的内容：missing-member');
    expect(messages).toContain('旗帜不能为空');
    expect(messages).toContain('物品不能为空');
  });

  it('报告 anyOf 非数组、空数组、空子条件与嵌套深度', () => {
    const nonArray = singleDialogue({
      text: '非数组',
      condition: { anyOf: 'bad' } as unknown as DialogueCondition,
    });
    expect(
      validateDialogueReferences(nonArray, BASE_SETS).some(
        (issue) => issue.severity === 'error' && issue.message.includes('anyOf 必须是条件数组'),
      ),
    ).toBe(true);

    const empty = singleDialogue({
      text: '空组',
      condition: { anyOf: [] },
    });
    const emptyIssues = validateDialogueReferences(empty, BASE_SETS);
    expect(emptyIssues).toEqual([
      expect.objectContaining({
        severity: 'warning',
        message: expect.stringContaining('anyOf（任一满足）条件组为空'),
      }),
    ]);

    const emptyChild = singleDialogue({
      text: '空子条件',
      condition: { anyOf: [{}] },
    });
    const emptyChildIssues = validateDialogueReferences(emptyChild, BASE_SETS);
    expect(
      emptyChildIssues.some(
        (issue) =>
          issue.severity === 'warning' && issue.message.includes('为空条件（恒成立）'),
      ),
    ).toBe(true);

    const wrap = (depth: number): DialogueCondition => {
      let condition: DialogueCondition = { flag: 'leaf' };
      for (let index = 0; index < depth; index += 1) {
        condition = { anyOf: [condition] };
      }
      return condition;
    };
    const within = singleDialogue({ text: '深度内', condition: wrap(4) });
    expect(validateDialogueReferences(within, BASE_SETS)).toEqual([]);
    const tooDeep = singleDialogue({ text: '超深', condition: wrap(5) });
    expect(
      validateDialogueReferences(tooDeep, BASE_SETS).some(
        (issue) => issue.severity === 'error' && issue.message.includes('最大深度 4'),
      ),
    ).toBe(true);
  });

  it('collectFlags 递归收集 anyOf 子条件与效果中的旗帜', () => {
    const dialogue: Record<string, DialogueDef> = {
      demo: {
        id: 'demo',
        entry: 'start',
        nodes: {
          start: {
            text: '',
            condition: {
              anyOf: [
                { flag: 'nested_flag_a' },
                { anyOf: [{ notFlag: 'nested_flag_b' }] },
              ],
            },
            effects: [{ type: 'setFlag', flag: 'effect_flag' }],
          },
        },
      },
    };
    const content = {
      items: {},
      quests: {},
      shops: {},
      encounters: {},
      enemies: {},
      characters: {},
      maps: {},
      dialogues: dialogue,
      skills: {},
      achievements: [],
    } as unknown as RpgContentPack;
    const references = buildContentReferences(content);
    expect(references.flags).toEqual(
      expect.arrayContaining(['nested_flag_a', 'nested_flag_b', 'effect_flag']),
    );
  });
});
