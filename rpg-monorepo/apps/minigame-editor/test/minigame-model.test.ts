import { describe, expect, it } from 'vitest';

import {
  computeFishingProbabilities,
  createDefaultFishingConfig,
  createNewMiniGameDef,
  difficultyStars,
  fishingSellPrice,
  FISHING_KIND,
  isKebabCaseId,
  isValidMiniGameId,
  nextAvailableId,
  normalizeMinigameMapForSave,
  readFishingConfigForm,
  safeNormalizeMinigameMap,
  toKebabCase,
  validateMiniGames,
  writeFishingConfigForm,
} from '../src/lib/minigame-model';
import type { MinigameItemLike } from '../src/lib/minigame-model';

const ITEMS: Record<string, MinigameItemLike> = {
  lake_minnow: {
    id: 'lake_minnow',
    name: '湖畔银鱼',
    kind: 'fish',
    price: 40,
    icon: 'fish-minnow',
    sellable: true,
  },
  river_trout: {
    id: 'river_trout',
    name: '月纹鳟',
    kind: 'fish',
    price: 90,
    icon: 'fish-trout',
    sellable: true,
  },
  rare_koi: {
    id: 'rare_koi',
    name: '星光锦鲤',
    kind: 'fish',
    price: 200,
    icon: 'fish-koi',
    sellable: true,
  },
  herb: {
    id: 'herb',
    name: '药草',
    kind: 'material',
    price: 10,
    icon: 'herb',
    sellable: true,
  },
  key_item: {
    id: 'key_item',
    name: '任务钥匙',
    kind: 'key',
    price: 0,
    icon: 'key',
    sellable: false,
  },
};

function validFishingConfig(): Record<string, unknown> {
  return {
    maxCasts: 3,
    waitMinMs: 700,
    waitMaxMs: 1800,
    biteWindowMs: 1200,
    reelDurationMs: 10000,
    fish: [
      { itemId: 'lake_minnow', weight: 48, difficulty: 1, minSize: 8, maxSize: 18 },
      { itemId: 'river_trout', weight: 30, difficulty: 2, minSize: 22, maxSize: 48 },
    ],
  };
}

function validMinigameMap(): Record<string, unknown> {
  return {
    lake_fishing: {
      id: 'lake_fishing',
      name: '星落湖垂钓',
      description: '在星落湖畔钓鱼',
      kind: 'fishing',
      config: validFishingConfig(),
      requiresFlag: 'met_keeper',
      cost: { gold: 10, itemId: 'herb', count: 1 },
    },
  };
}

describe('小游戏模型 · 规范化', () => {
  it('顶层不是对象时报错并返回空映射', () => {
    for (const raw of [null, [], 'x', 42]) {
      const result = safeNormalizeMinigameMap(raw);
      expect(result.minigames).toEqual({});
      expect(result.issues[0]?.severity).toBe('error');
      expect(result.issues[0]?.message).toContain('对象');
    }
  });

  it('规范化钓鱼配置：补齐缺失时间默认值并保持键为 ID', () => {
    const result = safeNormalizeMinigameMap({
      pond: {
        id: 'other_id',
        name: '  池塘  ',
        kind: 'fishing',
        config: {
          fish: [{ itemId: ' river_trout ', weight: 30, minSize: 20, maxSize: 40 }],
        },
      },
    });
    expect(result.issues).toEqual([]);
    const pond = result.minigames.pond;
    expect(pond?.id).toBe('pond');
    expect(pond?.name).toBe('池塘');
    expect(pond?.config).toMatchObject({
      maxCasts: 3,
      waitMinMs: 700,
      waitMaxMs: 1800,
      biteWindowMs: 1200,
      reelDurationMs: 10000,
    });
    expect(pond?.config.fish).toEqual([
      {
        itemId: 'river_trout',
        weight: 30,
        difficulty: 2,
        minSize: 20,
        maxSize: 40,
      },
    ]);
  });

  it('容错跳过非对象条目、记录字段类型问题并深拷贝自定义 config', () => {
    const customConfig = { bpm: 120, notes: [{ at: 1 }] };
    const result = safeNormalizeMinigameMap({
      broken: 'nope',
      custom: {
        id: 'custom',
        name: 123,
        kind: 'rhythm',
        config: customConfig,
        requiresFlag: false,
        cost: { gold: 'abc', itemId: '', count: 1.5 },
      },
    });
    expect(Object.keys(result.minigames)).toEqual(['custom']);
    expect(result.issues.some((issue) => issue.minigameId === 'broken')).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
    const custom = result.minigames.custom;
    expect(custom?.id).toBe('custom');
    expect(custom?.name).toBe('');
    expect(custom?.config).toEqual(customConfig);
    expect(custom?.config).not.toBe(customConfig);
    expect(custom?.requiresFlag).toBeUndefined();
    expect(custom?.cost).toEqual({});
  });

  it('保存规范化对齐键名并使用插件归一化钓鱼配置', () => {
    const normalized = normalizeMinigameMapForSave({
      pond: {
        id: 'legacy-id',
        name: ' 池塘 ',
        kind: FISHING_KIND,
        config: {
          fish: [{ itemId: 'lake_minnow', weight: 5 }],
        },
      },
      demo: {
        id: 'demo',
        name: '自定义',
        kind: 'rhythm',
        config: { bpm: 120 },
      },
    });
    expect(normalized.pond?.id).toBe('pond');
    expect(normalized.pond?.name).toBe('池塘');
    expect(normalized.pond?.config).toMatchObject({
      maxCasts: 3,
      waitMinMs: 700,
      waitMaxMs: 1800,
      biteWindowMs: 1200,
      reelDurationMs: 10000,
    });
    expect(normalized.pond?.config.fish).toEqual([
      {
        itemId: 'lake_minnow',
        weight: 5,
        difficulty: 2,
        minSize: 10,
        maxSize: 30,
      },
    ]);
    expect(normalized.demo?.config).toEqual({ bpm: 120 });
  });
});

describe('小游戏模型 · 钓鱼表单与概率', () => {
  it('表单读写保留数值并补默认值', () => {
    const form = readFishingConfigForm(validFishingConfig());
    expect(form.maxCasts).toBe(3);
    expect(form.fish).toHaveLength(2);
    const roundTrip = writeFishingConfigForm(form);
    expect(roundTrip).toMatchObject(validFishingConfig());
    const defaults = readFishingConfigForm({});
    expect(defaults.maxCasts).toBe(3);
    expect(defaults.fish).toEqual([]);
    expect(readFishingConfigForm(null)).toEqual(defaults);
  });

  it('概率按权重 / 总有效权重计算，忽略非正权重与非法条目', () => {
    const previews = computeFishingProbabilities({
      fish: [
        { itemId: 'lake_minnow', weight: 6, difficulty: 1 },
        { itemId: 'river_trout', weight: 2, difficulty: 3 },
        { itemId: 'rare_koi', weight: 2, difficulty: 5, requiresFlag: 'rare' },
        { itemId: 'bad', weight: -5, difficulty: 2 },
        'not-an-object',
      ],
    });
    expect(previews).toHaveLength(4);
    expect(previews[0]?.probability).toBeCloseTo(0.6);
    expect(previews[1]?.probability).toBeCloseTo(0.2);
    expect(previews[2]?.probability).toBeCloseTo(0.2);
    expect(previews[2]?.requiresFlag).toBe('rare');
    expect(previews[3]?.probability).toBe(0);
    expect(previews[1]?.reelParams.requiredHits).toBe(3);
    expect(previews[2]?.reelParams.maxMisses).toBe(2);
    expect(computeFishingProbabilities({})).toEqual([]);
    expect(
      computeFishingProbabilities({ fish: [{ itemId: 'a', weight: 0 }] })[0]
        ?.probability,
    ).toBe(0);
  });

  it('收购价与难度星级', () => {
    expect(fishingSellPrice(40)).toBe(20);
    expect(fishingSellPrice(90)).toBe(45);
    expect(fishingSellPrice(1)).toBe(1);
    expect(fishingSellPrice(0)).toBe(0);
    expect(fishingSellPrice(-10)).toBe(0);
    expect(difficultyStars(1)).toBe('★☆☆☆☆');
    expect(difficultyStars(9)).toBe('★★★★★');
  });
});

describe('小游戏模型 · 校验', () => {
  it('合法配置无任何错误与警告', () => {
    const issues = validateMiniGames(validMinigameMap(), { items: ITEMS });
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(issues.filter((issue) => issue.severity === 'warning')).toEqual([]);
  });

  it('校验通用字段、ID 对齐、cost 与空映射', () => {
    expect(validateMiniGames(null)[0]?.message).toContain('对象');
    expect(validateMiniGames([])[0]?.message).toContain('对象');
    expect(validateMiniGames({})[0]?.message).toContain('至少');

    const issues = validateMiniGames(
      {
        bad: {
          id: 'other',
          name: '   ',
          kind: '',
          description: 42,
          config: [],
          requiresFlag: '  ',
          cost: { gold: -1, itemId: '__missing__', count: 0 },
        },
        no_id: {
          name: '缺席 ID',
          kind: 'custom',
          config: {},
          cost: { count: 2 },
        },
        non_object: 'nope',
        weird_cost: {
          id: 'weird_cost',
          name: '怪消耗',
          kind: 'custom',
          config: {},
          cost: [],
        },
      },
      { items: ITEMS },
    );
    const messages = issues.map((issue) => issue.message);
    expect(messages).toContain('键名与小游戏 id 不一致');
    expect(messages).toContain('小游戏名称不能为空');
    expect(messages).toContain('小游戏类型不能为空');
    expect(messages).toContain('小游戏描述必须是字符串');
    expect(messages).toContain('小游戏 config 必须是对象');
    expect(messages).toContain('requiresFlag 必须是非空字符串');
    expect(messages).toContain('小游戏金币消耗不能为负数');
    expect(messages).toContain('小游戏消耗物品不存在：__missing__');
    expect(messages).toContain('小游戏消耗物品数量必须是正整数');
    expect(messages).toContain('小游戏缺少 id，将使用键名');
    expect(messages).toContain('设置了消耗数量但未设置消耗物品');
    expect(messages).toContain('小游戏定义格式无效');
    expect(messages).toContain('小游戏 cost 必须是对象');
  });

  it('校验钓鱼插件规则：权重、难度、尺寸、时间、物品与重复警告', () => {
    const issues = validateMiniGames(
      {
        pond: {
          id: 'pond',
          name: '池塘',
          kind: 'fishing',
          config: {
            maxCasts: 0,
            waitMinMs: 2000,
            waitMaxMs: 100,
            biteWindowMs: 50,
            reelDurationMs: 500,
            fish: [
              {
                itemId: 'lake_minnow',
                weight: 0,
                difficulty: 6,
                minSize: 30,
                maxSize: 10,
              },
              { itemId: 'lake_minnow', weight: 5, difficulty: 2 },
              { itemId: 'missing_fish', weight: 5, difficulty: 2 },
              { weight: 5, difficulty: 2 },
            ],
          },
        },
      },
      { items: ITEMS },
    );
    const errors = issues.filter((issue) => issue.severity === 'error');
    const warnings = issues.filter((issue) => issue.severity === 'warning');
    const errorMessages = errors.map((issue) => issue.message);
    expect(errorMessages).toContain('权重必须是大于 0 的数字');
    expect(errorMessages).toContain('难度必须是 1-5 的整数');
    expect(errorMessages).toContain('最小尺寸不能大于最大尺寸');
    expect(errorMessages).toContain('鱼类物品不存在：missing_fish');
    expect(errorMessages).toContain('鱼类缺少物品 ID');
    expect(errorMessages).toContain('每局抛竿次数必须是 1-10 的整数');
    expect(errorMessages).toContain('最长等待时间不能小于最短等待时间');
    expect(errorMessages).toContain('咬钩窗口必须是不小于 200 的毫秒数');
    expect(errorMessages).toContain('收线时限必须是不小于 1000 的毫秒数');
    expect(warnings.some((issue) => issue.message.includes('重复出现'))).toBe(true);
    expect(warnings.every((issue) => issue.minigameId === 'pond')).toBe(true);
    expect(errors.every((issue) => issue.path?.startsWith('miniGames.pond.config'))).toBe(true);

    const minWait = validateMiniGames(
      {
        pond: {
          id: 'pond',
          name: '池塘',
          kind: 'fishing',
          config: {
            waitMinMs: 50,
            waitMaxMs: 100,
            fish: [{ itemId: 'lake_minnow', weight: 1 }],
          },
        },
      },
      { items: ITEMS },
    );
    expect(minWait.some((issue) => issue.message === '最短等待时间必须是不小于 100 的毫秒数')).toBe(
      true,
    );
  });

  it('鱼类缺少 fish 数组或为空时由插件报错', () => {
    const noFish = validateMiniGames(
      {
        pond: {
          id: 'pond',
          name: '池塘',
          kind: 'fishing',
          config: { maxCasts: 3 },
        },
      },
      { items: ITEMS },
    );
    expect(noFish.some((issue) => issue.message === '至少需要配置一种鱼类')).toBe(true);

    const nonArray = validateMiniGames(
      {
        pond: {
          id: 'pond',
          name: '池塘',
          kind: 'fishing',
          config: { fish: 'nope' },
        },
      },
      { items: ITEMS },
    );
    expect(nonArray.some((issue) => issue.message === '至少需要配置一种鱼类')).toBe(true);
  });

  it('鱼类物品非 fish / 不可出售 / 售价 <= 0 时给出警告', () => {
    const issues = validateMiniGames(
      {
        pond: {
          id: 'pond',
          name: '池塘',
          kind: 'fishing',
          config: {
            fish: [
              { itemId: 'herb', weight: 5 },
              { itemId: 'key_item', weight: 5 },
            ],
          },
        },
      },
      { items: ITEMS },
    );
    const warnings = issues
      .filter((issue) => issue.severity === 'warning')
      .map((issue) => issue.message);
    expect(warnings.some((warning) => warning.includes('不是 fish 类型'))).toBe(true);
    expect(warnings.some((warning) => warning.includes('不可出售'))).toBe(true);
    expect(warnings.some((warning) => warning.includes('售价为 0'))).toBe(true);
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('支持仅传 hasItem 回调校验消耗物品与鱼类存在性', () => {
    const issues = validateMiniGames(
      {
        pond: {
          id: 'pond',
          name: '池塘',
          kind: 'fishing',
          config: { fish: [{ itemId: 'ghost', weight: 1 }] },
          cost: { itemId: 'ghost' },
        },
      },
      { hasItem: (id) => id !== 'ghost' },
    );
    expect(issues.filter((issue) => issue.severity === 'error')).toHaveLength(2);
  });

  it('校验骰子插件配置，并在新建 dice 时提供默认配置', () => {
    const valid = validateMiniGames(
      {
        'lucky-dice': {
          id: 'lucky-dice',
          name: '星灯骰子',
          kind: 'dice',
          config: { rounds: 3, diceSides: 6, payout: 25 },
        },
      },
      { items: ITEMS },
    );
    expect(valid).toEqual([]);

    const invalid = validateMiniGames(
      {
        'lucky-dice': {
          id: 'lucky-dice',
          name: '星灯骰子',
          kind: 'dice',
          config: { rounds: 0, diceSides: 30, payout: 0 },
        },
      },
      { items: ITEMS },
    );
    const errors = invalid.filter((issue) => issue.severity === 'error');
    expect(errors.length).toBeGreaterThanOrEqual(3);
    expect(errors.every((issue) => issue.path?.startsWith('miniGames.lucky-dice.config'))).toBe(
      true,
    );
    expect(createNewMiniGameDef('dice', '骰子', 'dice').config).toEqual({
      rounds: 3,
      diceSides: 6,
      payout: 25,
    });
  });

  it('自定义 kind 只校验通用字段', () => {
    const issues = validateMiniGames(
      {
        rhythm: {
          id: 'rhythm',
          name: '节奏小游戏',
          kind: 'rhythm',
          config: { bpm: 'fast' },
        },
      },
      { items: ITEMS },
    );
    expect(issues).toEqual([]);
  });
});

describe('小游戏模型 · ID 与新建辅助', () => {
  it('校验 kebab-case 与兼容 ID', () => {
    expect(isKebabCaseId('lake-fishing')).toBe(true);
    expect(isKebabCaseId('lake-fishing-2')).toBe(true);
    expect(isKebabCaseId('lake_fishing')).toBe(false);
    expect(isKebabCaseId('Lake-Fishing')).toBe(false);
    expect(isKebabCaseId('-bad')).toBe(false);
    expect(isKebabCaseId('')).toBe(false);
    expect(isValidMiniGameId('lake_fishing')).toBe(true);
    expect(isValidMiniGameId('lake-fishing')).toBe(true);
    expect(isValidMiniGameId('Lake')).toBe(false);
  });

  it('转换、避让重复 ID 与创建默认配置', () => {
    expect(toKebabCase('Lake Fishing')).toBe('lake-fishing');
    expect(toKebabCase('lake_fishing')).toBe('lake-fishing');
    expect(toKebabCase('2nd game')).toBe('mg-2nd-game');
    expect(toKebabCase('***')).toBe('');
    expect(nextAvailableId(['lake-fishing'], 'lake-fishing')).toBe('lake-fishing-2');
    expect(nextAvailableId({ 'lake-fishing': {} }, 'lake-fishing')).toBe('lake-fishing-2');
    expect(nextAvailableId(['lake-fishing', 'lake-fishing-2'], 'lake-fishing')).toBe(
      'lake-fishing-3',
    );
    expect(nextAvailableId([], 'New Game')).toBe('new-game');
    const created = createNewMiniGameDef('pond', ' 池塘 ', 'fishing');
    expect(created).toEqual({
      id: 'pond',
      name: '池塘',
      kind: 'fishing',
      config: createDefaultFishingConfig(),
    });
    expect(created.config).not.toBe(createDefaultFishingConfig());
    const custom = createNewMiniGameDef('rhythm', '节奏', 'rhythm');
    expect(custom.config).toEqual({});
  });
});
