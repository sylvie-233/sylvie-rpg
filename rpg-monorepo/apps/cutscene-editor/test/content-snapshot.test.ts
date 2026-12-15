import { describe, expect, it } from 'vitest';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';

import {
  createEffectiveContent,
  parseAchievementsData,
  parseDialoguesData,
  parseMapsData,
  parseQuestsData,
} from '../src/lib/content-snapshot';

describe('磁盘内容快照解析', () => {
  it('解析 dialogues.json 的节点与选项 effects，并容忍坏条目', () => {
    const result = parseDialoguesData({
      elder: {
        id: 'elder',
        entry: 'intro',
        speaker: '村长',
        nodes: {
          intro: {
            text: '你好',
            effects: [
              { type: 'setFlag', flag: 'met_elder' },
              { type: 'playCutscene', cutsceneId: 'opening' },
              { flag: 'broken_without_type' },
            ],
            choices: [
              {
                label: '接受',
                effects: [{ type: 'playCutscene', cutsceneId: 'accepted' }],
              },
              'not-an-object',
            ],
            next: 'done',
          },
          done: { text: '再见', condition: { flag: 'met_elder' } },
        },
      },
      broken: 'nope',
    });

    expect(result.value?.elder?.id).toBe('elder');
    expect(result.value?.elder?.nodes.intro?.effects).toEqual([
      { type: 'setFlag', flag: 'met_elder' },
      { type: 'playCutscene', cutsceneId: 'opening' },
    ]);
    expect(result.value?.elder?.nodes.intro?.choices?.[0]?.effects).toEqual([
      { type: 'playCutscene', cutsceneId: 'accepted' },
    ]);
    expect(result.value?.elder?.nodes.intro?.choices).toHaveLength(1);
    expect(result.value?.elder?.nodes.done?.condition).toEqual({
      flag: 'met_elder',
    });
    expect(result.warnings.some((warning) => warning.includes('缺少 type'))).toBe(
      true,
    );
    expect(result.warnings.some((warning) => warning.includes('broken'))).toBe(
      true,
    );

    expect(parseDialoguesData([]).value).toBeUndefined();
    expect(parseDialoguesData(null).warnings.length).toBeGreaterThan(0);
  });

  it('解析 maps.json 元数据并跳过重复或损坏的地图', () => {
    const result = parseMapsData([
      {
        id: 'village',
        name: '风见村',
        width: 40,
        height: 30,
        safe: true,
        encounterRate: 0,
        encounters: [{ encounterId: 'slimes', weight: 2 }],
      },
      { id: 'village', name: '重复' },
      { name: '缺少 id' },
      { id: 'plains' },
    ]);
    expect(result.value?.map((map) => map.id)).toEqual(['village', 'plains']);
    expect(result.value?.[0]?.encounters).toEqual([
      { encounterId: 'slimes', weight: 2 },
    ]);
    expect(result.value?.[1]).toMatchObject({
      id: 'plains',
      name: 'plains',
      width: 0,
      safe: false,
    });
    expect(result.warnings.some((warning) => warning.includes('重复'))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('缺少地图 id'))).toBe(
      true,
    );
    expect(parseMapsData({}).value).toBeUndefined();
  });

  it('解析 achievements.json 的嵌套条件，非法条件保留成就但标记问题', () => {
    const result = parseAchievementsData([
      {
        id: 'two',
        title: '两个条件',
        description: '说明',
        condition: {
          type: 'all',
          conditions: [
            { type: 'flag', flag: 'a' },
            { type: 'quest', questId: 'main', status: 'completed' },
            { type: 'nope' },
          ],
        },
      },
      { id: 'bad', condition: 'invalid' },
      { title: '缺少 id' },
    ]);
    const two = result.value?.find((entry) => entry.id === 'two');
    expect(two?.condition).toMatchObject({
      type: 'all',
      conditions: [
        { type: 'flag', flag: 'a' },
        { type: 'quest', questId: 'main', status: 'completed' },
      ],
    });
    const bad = result.value?.find((entry) => entry.id === 'bad');
    expect(bad?.condition).toEqual({ type: 'custom', key: 'invalid_condition' });
    expect(result.value).toHaveLength(2);
    expect(result.warnings.some((warning) => warning.includes('条件类型未知'))).toBe(
      true,
    );
    expect(parseAchievementsData({}).value).toBeUndefined();
  });

  it('解析 quests.json 的阶段、条件与奖励，并保留坏条目的告警', () => {
    const result = parseQuestsData({
      main: {
        id: 'main',
        title: '主线',
        summary: '摘要',
        kind: 'main',
        stages: [
          { objective: '找村长' },
          {
            objective: '找猫',
            requirement: { type: 'flag', flag: 'cat_found', label: '找到猫' },
          },
          { objective: '坏条件', requirement: { type: 'item' } },
        ],
        rewards: { gold: 10, items: [{ itemId: 'herb', count: 2 }] },
      },
      bad: 1,
    });
    expect(result.value?.main?.stages).toEqual([
      { objective: '找村长' },
      {
        objective: '找猫',
        requirement: { type: 'flag', flag: 'cat_found', label: '找到猫' },
      },
      { objective: '坏条件' },
    ]);
    expect(result.value?.main?.rewards).toEqual({
      gold: 10,
      items: [{ itemId: 'herb', count: 2 }],
    });
    expect(result.warnings.some((warning) => warning.includes('缺少 itemId'))).toBe(
      true,
    );
    expect(result.warnings.some((warning) => warning.includes('bad'))).toBe(true);
    expect(parseQuestsData([]).value).toBeUndefined();
  });

  it('createEffectiveContent 仅覆盖提供的部分内容', () => {
    const content = createEffectiveContent(MOONLIT_CONTENT, {
      dialogues: {},
      maps: [
        {
          id: 'new_map',
          name: '新地图',
          width: 10,
          height: 10,
          safe: false,
          encounterRate: 0,
          encounters: [],
        },
      ],
    });
    expect(content.dialogues).toEqual({});
    expect(Object.keys(content.maps)).toEqual(['new_map']);
    expect(content.achievements).toBe(MOONLIT_CONTENT.achievements);
    expect(content.quests).toBe(MOONLIT_CONTENT.quests);
  });
});
