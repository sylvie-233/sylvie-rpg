import { describe, expect, it } from 'vitest';

import type {
  CharacterDef,
  DialogueCondition,
  DialogueDef,
  EnemyDef,
  GameState,
  ItemDef,
  MapMeta,
  QuestDef,
  RpgContentPack,
  SkillDef,
  SkillTreeDef,
  Stats,
  WeatherRules,
} from '@sylvie/types';

import {
  addExpToMember,
  createGameSaveService,
  normalizeLoadedState,
  RpgSession,
} from '../src';
import type { SaveStorage } from '@sylvie/rpg-save';

const STATS: Stats = {
  maxHp: 30,
  maxMp: 10,
  attack: 10,
  defense: 5,
  magic: 5,
  spirit: 5,
  speed: 6,
  luck: 3,
};

const GROWTH: Stats = {
  maxHp: 8,
  maxMp: 2,
  attack: 2,
  defense: 1,
  magic: 1,
  spirit: 1,
  speed: 1,
  luck: 0,
};

const skill: SkillDef = {
  id: 'slash',
  name: '斩',
  description: '',
  mpCost: 0,
  target: 'enemy',
  kind: 'physical',
  element: 'physical',
  power: 1.6,
  icon: 'physical',
};

const hero: CharacterDef = {
  id: 'hero',
  name: '测试勇者',
  title: '勇者',
  portrait: 'hero',
  sprite: 'hero',
  baseStats: STATS,
  growth: GROWTH,
  initialEquipment: {},
  skills: [{ level: 1, skillId: 'slash' }],
};

const item: ItemDef = {
  id: 'herb',
  name: '药草',
  description: '',
  kind: 'consumable',
  icon: 'herb',
  price: 10,
  healHp: 20,
  usableInBattle: true,
  usableInField: true,
};

const trout: ItemDef = {
  id: 'trout',
  name: '月纹鳟',
  description: '',
  kind: 'fish',
  icon: 'fish-trout',
  price: 100,
  sellable: true,
};

const enemy: EnemyDef = {
  id: 'slime',
  name: '测试史莱姆',
  description: '',
  sprite: 'slime',
  stats: { ...STATS, maxHp: 20, attack: 5, speed: 3 },
  element: 'physical',
  exp: 10,
  gold: 5,
  actions: [],
};

const quest: QuestDef = {
  id: 'quest1',
  title: '测试任务',
  summary: '',
  kind: 'main',
  stages: [{ objective: '与 NPC 对话' }],
};

const dialogue: DialogueDef = {
  id: 'intro',
  entry: 'start',
  speaker: 'NPC',
  nodes: {
    start: {
      text: '欢迎来到测试村。',
      effects: [
        { type: 'setFlag', flag: 'met_npc' },
        { type: 'giveItem', itemId: 'herb', count: 1 },
      ],
    },
  },
};

const cutsceneDialogue: DialogueDef = {
  id: 'cutscene_intro',
  entry: 'start',
  nodes: {
    start: {
      text: '准备开演。',
      effects: [{ type: 'playCutscene', cutsceneId: 'flag_story' }],
    },
  },
};

const miniDialogue: DialogueDef = {
  id: 'mini_intro',
  entry: 'start',
  nodes: {
    start: {
      text: '去湖边试试手气吧。',
      effects: [{ type: 'startMiniGame', miniGameId: 'demo_fishing' }],
    },
  },
};

const customScreenDialogue: DialogueDef = {
  id: 'custom_intro',
  entry: 'start',
  nodes: {
    start: {
      text: '打开自定义界面。',
      effects: [
        { type: 'openCustomScreen', screenId: 'slot_machine', payload: { bet: 10 } },
      ],
    },
  },
};

const village: MapMeta = {
  id: 'village',
  name: '测试村',
  width: 10,
  height: 10,
  safe: true,
  encounterRate: 0,
  encounters: [],
};

const CONTENT: RpgContentPack = {
  id: 'test-pack',
  name: '测试内容包',
  characters: { hero },
  skills: { slash: skill },
  items: { herb: item, trout },
  enemies: { slime: enemy },
  encounters: {
    slime1: { id: 'slime1', enemies: ['slime'], background: 'plains' },
  },
  quests: { quest1: quest },
  dialogues: {
    intro: dialogue,
    cutscene_intro: cutsceneDialogue,
    mini_intro: miniDialogue,
    custom_intro: customScreenDialogue,
  },
  shops: { shop1: { id: 'shop1', name: '测试商店', itemIds: ['herb'] } },
  maps: { village },
  achievements: [
    {
      id: 'first_talk',
      title: '初次交谈',
      description: '',
      points: 15,
      category: '剧情',
      condition: { type: 'flag', flag: 'met_npc' },
    },
    {
      id: 'custom_ready',
      title: '自定义条件',
      description: '',
      condition: { type: 'custom', key: 'special_ready' },
    },
  ],
  miniGames: {
    demo_fishing: {
      id: 'demo_fishing',
      name: '测试垂钓',
      description: '在测试湖边钓鱼。',
      kind: 'fishing',
      config: {
        maxCasts: 1,
        fish: [{ itemId: 'trout', weight: 1 }],
      },
    },
    paid_fishing: {
      id: 'paid_fishing',
      name: '付费垂钓',
      kind: 'fishing',
      requiresFlag: 'fishing_unlocked',
      cost: { gold: 5, itemId: 'herb', count: 1 },
      config: { fish: [{ itemId: 'trout', weight: 1 }] },
    },
  },
  cutscenes: {
    flag_story: {
      id: 'flag_story',
      title: '旗帜演出',
      triggers: [{ type: 'flag', flag: 'story_trigger' }],
      once: true,
      steps: [
        { type: 'text', text: '第一幕', duration: 100 },
        {
          type: 'command',
          command: 'camera.shake',
          args: { duration: 100 },
          effects: [{ type: 'setFlag', flag: 'story_finished' }],
        },
      ],
    },
    achievement_story: {
      id: 'achievement_story',
      triggers: [{ type: 'achievement', achievementId: 'first_talk' }],
      once: true,
      steps: [{ type: 'wait', duration: 100 }],
    },
  },
  locales: [
    { id: 'zh-CN', name: '简体中文' },
    {
      id: 'en',
      name: 'English',
      messages: {
        '药草': 'Herb',
        '测试勇者': 'Test Hero',
        '勇者': 'Hero',
        '测试村': 'Test Village',
        '测试任务': 'Test Quest',
        '测试商店': 'Test Shop',
        '初次交谈': 'First Talk',
        '测试开始。': 'Test start.',
        '欢迎来到测试村。': 'Welcome to Test Village.',
        '测试结束': 'Test End',
      },
    },
  ],
  initial: {
    party: [{ characterId: 'hero', level: 1 }],
    inventory: [{ itemId: 'herb', count: 1 }],
    gold: 10,
    mapId: 'village',
    spawn: 'start',
    quests: ['quest1'],
    intro: '测试开始。',
  },
  rules: {
    maxParty: 2,
    maxLevel: 10,
    saveVersion: 2,
    expCurve: { base: 10, exponent: 1.5, maxLevel: 10 },
    mainQuestId: 'quest1',
    display: { width: 320, height: 180, tileSize: 16 },
    defaultLocaleId: 'zh-CN',
    ending: { title: '测试结束', paragraphs: ['完'] },
  },
};

class MemoryStorage implements SaveStorage {
  private readonly values = new Map<number, string>();

  async read(slot: number): Promise<string | null> {
    return this.values.get(slot) ?? null;
  }

  async write(slot: number, data: string): Promise<boolean> {
    this.values.set(slot, data);
    return true;
  }

  async remove(slot: number): Promise<boolean> {
    this.values.delete(slot);
    return true;
  }
}

describe('通用会话引擎（不依赖月影物语内容）', () => {
  it('语言设置驱动快照内容翻译并可回退原文', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    const chinese = session.buildSnapshot(true, [], false);
    expect(chinese.settings.localeId).toBe('zh-CN');
    expect(chinese.inventory[0]?.item.name).toBe('药草');

    session.setLocale('en');
    session.startDialogue('intro');
    const english = session.buildSnapshot(true, [], false);
    expect(english.settings.localeId).toBe('en');
    expect(english.locales?.map((locale) => locale.id)).toEqual(['zh-CN', 'en']);
    expect(english.inventory[0]?.item.name).toBe('Herb');
    expect(english.quests[0]?.title).toBe('Test Quest');
    expect(english.locationName).toBe('Test Village');
    expect(english.dialogue?.text).toBe('Welcome to Test Village.');

    session.setLocale('missing');
    expect(session.buildSnapshot(true, [], false).settings.localeId).toBe('en');
  });

  it('从内容包初始化世界、队伍与任务', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    const state = session.getState()!;
    expect(state.version).toBe(2);
    expect(state.party[0]?.id).toBe('hero');
    expect(state.gold).toBe(10);
    expect(state.currentMap).toBe('village');
    expect(state.quests.quest1?.status).toBe('active');
  });

  it('对话条件 anyOf 支持基础匹配、嵌套、AND 组合与空数组语义', () => {
    const createSession = (condition: DialogueCondition): RpgSession => {
      const content: RpgContentPack = {
        ...CONTENT,
        dialogues: {
          ...CONTENT.dialogues,
          condition_route: {
            id: 'condition_route',
            entry: 'route',
            nodes: {
              route: {
                text: '',
                condition,
                next: 'matched',
                fallback: 'missed',
              },
              matched: { text: '条件满足' },
              missed: { text: '条件不满足' },
            },
          },
        },
      };
      const session = new RpgSession(content, { now: () => 1000 });
      session.newGame();
      return session;
    };
    const resolveText = (
      condition: DialogueCondition,
      setup: (session: RpgSession) => void = () => undefined,
    ): string | undefined => {
      const session = createSession(condition);
      setup(session);
      session.startDialogue('condition_route');
      return session.buildSnapshot(true, [], false).dialogue?.text;
    };
    const setFlags = (session: RpgSession, flags: Record<string, boolean>): void => {
      Object.assign(session.getState()!.flags, flags);
    };

    const nested: DialogueCondition = {
      anyOf: [
        { flag: 'a' },
        { anyOf: [{ flag: 'b' }, { flag: 'c' }] },
      ],
    };
    expect(resolveText(nested)).toBe('条件不满足');
    expect(resolveText(nested, (s) => setFlags(s, { a: true }))).toBe('条件满足');
    expect(resolveText(nested, (s) => setFlags(s, { b: true }))).toBe('条件满足');
    expect(resolveText(nested, (s) => setFlags(s, { c: true }))).toBe('条件满足');

    // 条件自身字段与 anyOf 是 AND 关系
    const andCondition: DialogueCondition = {
      flag: 'gate',
      anyOf: [{ flag: 'a' }, { flag: 'b' }],
    };
    expect(resolveText(andCondition, (s) => setFlags(s, { a: true }))).toBe(
      '条件不满足',
    );
    expect(
      resolveText(andCondition, (s) => setFlags(s, { gate: true, a: true })),
    ).toBe('条件满足');
    expect(
      resolveText(andCondition, (s) => setFlags(s, { gate: true, b: true })),
    ).toBe('条件满足');
    expect(resolveText(andCondition, (s) => setFlags(s, { gate: true }))).toBe(
      '条件不满足',
    );

    // 子条件内的金币、物品等字段沿用原有语义
    const childFields: DialogueCondition = {
      anyOf: [{ minGold: 15 }, { itemId: 'herb', minItem: 2 }],
    };
    expect(resolveText(childFields)).toBe('条件不满足');
    expect(resolveText(childFields, (s) => { s.getState()!.gold = 15; })).toBe(
      '条件满足',
    );
    expect(
      resolveText(childFields, (s) => {
        s.getState()!.inventory[0]!.count = 2;
      }),
    ).toBe('条件满足');

    // 空数组按无额外约束处理
    expect(resolveText({ anyOf: [] })).toBe('条件满足');
    expect(
      resolveText({ flag: 'gate', anyOf: [] }, (s) => setFlags(s, { gate: true })),
    ).toBe('条件满足');
    expect(resolveText({ flag: 'gate', anyOf: [] })).toBe('条件不满足');
  });

  it('对话效果、成就与图鉴都走通用模块', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    session.startDialogue('intro');
    session.advanceDialogue();
    const state = session.getState()!;
    expect(state.flags.met_npc).toBe(true);
    expect(state.inventory.find((entry) => entry.itemId === 'herb')?.count).toBe(2);
    session.checkAchievements();
    expect(state.achievements.first_talk?.unlockedAt).toBe(1000);
    const achievementView = session
      .buildSnapshot(true, [], false)
      .achievements.find((entry) => entry.id === 'first_talk');
    expect(achievementView?.points).toBe(15);
    expect(achievementView?.category).toBe('剧情');

    session.setCustomKey('special_ready');
    session.checkAchievements();
    const customView = session
      .buildSnapshot(true, [], false)
      .achievements.find((entry) => entry.id === 'custom_ready');
    expect(customView?.met).toBe(true);
    expect(customView?.unlocked).toBe(true);

    session.startBattle('slime1', 3);
    expect(state.bestiary.slime?.seen).toBe(1);
    for (let guard = 0; guard < 30 && session.getBattlePhase() === 'command'; guard += 1) {
      session.battleAction({ type: 'attack', targetIndex: 0 });
    }
    expect(state.bestiary.slime?.defeated).toBe(1);
  });

  it('世界时间随移动推进、可跨天并进入 UI 快照', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    const state = session.getState()!;
    expect(state.time).toEqual({ day: 1, minuteOfDay: 8 * 60 });
    session.setPosition(state.playerX + 1, state.playerY, 'right');
    expect(state.time.minuteOfDay).toBe(8 * 60 + 1);
    session.advanceTime(24 * 60);
    expect(state.time.day).toBe(2);
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.clock.day).toBe(2);
    expect(snapshot.clock.label).toContain('第 2 天');
  });

  it('出战/后备成员可以互换并提升队长', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    const state = session.getState()!;
    const leader = state.party[0]!;
    const reserve = structuredClone(leader);
    reserve.id = 'reserve_member';
    state.reserve.push(reserve);

    session.swapPartyMember(leader.id, reserve.id);
    expect(session.getState()!.party[0]?.id).toBe('reserve_member');
    expect(session.getState()!.reserve[0]?.id).toBe(leader.id);

    const second = structuredClone(session.getState()!.party[0]!);
    second.id = 'second_active';
    session.getState()!.party.push(second);
    session.setPartyLeader('second_active');
    expect(session.getState()!.party[0]?.id).toBe('second_active');
  });

  it('装备按角色隔离，并允许后备成员换装', () => {
    const weapon: ItemDef = {
      id: 'test-sword',
      name: '测试剑',
      description: '',
      kind: 'weapon',
      icon: 'iron-sword',
      price: 100,
      stats: { attack: 5 },
    };
    const ally: CharacterDef = {
      ...hero,
      id: 'ally',
      name: '测试同伴',
      initialEquipment: {},
    };
    const equipmentContent: RpgContentPack = {
      ...CONTENT,
      characters: { ...CONTENT.characters, ally },
      items: { ...CONTENT.items, [weapon.id]: weapon },
      initial: {
        ...CONTENT.initial,
        party: [
          { characterId: 'hero', level: 1 },
          { characterId: 'ally', level: 1 },
        ],
        inventory: [{ itemId: weapon.id, count: 1 }],
      },
    };
    const session = new RpgSession(equipmentContent, { now: () => 1000 });
    session.newGame();
    const state = session.getState()!;

    session.equipItem('hero', 'weapon', weapon.id);
    expect(state.party[0]?.equipment.weapon).toBe(weapon.id);
    expect(state.party[1]?.equipment.weapon).toBeNull();
    const snapshot = session.buildSnapshot(false, [], false);
    expect(snapshot.party[0]?.stats.attack).toBe(STATS.attack + 5);
    expect(snapshot.party[1]?.stats.attack).toBe(STATS.attack);

    // 只有一把剑时，其他角色不能重复装备
    session.equipItem('ally', 'weapon', weapon.id);
    expect(state.party[1]?.equipment.weapon).toBeNull();

    // 后备成员也可以单独换装
    session.equipItem('hero', 'weapon', null);
    const reserve = state.party.pop()!;
    state.reserve.push(reserve);
    session.equipItem('ally', 'weapon', weapon.id);
    expect(state.reserve[0]?.equipment.weapon).toBe(weapon.id);
  });

  it('战斗外解毒类道具没有实际效果时不消耗', () => {
    const antidote: ItemDef = {
      ...item,
      id: 'antidote',
      name: '解毒草',
      curePoison: true,
      healHp: undefined,
      healMp: undefined,
      price: 25,
    };
    const content: RpgContentPack = {
      ...CONTENT,
      items: { ...CONTENT.items, antidote },
      initial: {
        ...CONTENT.initial,
        inventory: [{ itemId: 'antidote', count: 1 }],
      },
    };
    const session = new RpgSession(content, { now: () => 1000 });
    session.newGame();
    session.useFieldItem('antidote', 'hero');
    expect(
      session.getState()!.inventory.find((entry) => entry.itemId === 'antidote')
        ?.count,
    ).toBe(1);
  });

  it('天气随时间推进、进入快照并影响遇敌倍率', () => {
    const weather: WeatherRules = {
      weathers: {
        clear: { id: 'clear', name: '晴朗', icon: 'weather-clear', effect: 'clear' },
        rain: {
          id: 'rain',
          name: '细雨',
          icon: 'weather-rain',
          effect: 'rain',
          encounterMultiplier: 1.25,
        },
      },
      initial: 'clear',
      minDurationMinutes: 1,
      maxDurationMinutes: 1,
      cycle: ['clear', 'rain'],
    };
    const content: RpgContentPack = {
      ...CONTENT,
      rules: { ...CONTENT.rules, weather },
    };
    const session = new RpgSession(content, { now: () => 1000 });
    session.newGame();
    expect(session.getState()!.weather?.id).toBe('clear');

    session.advanceTime(1);
    expect(session.getState()!.weather?.id).toBe('rain');
    expect(session.buildSnapshot(false, [], false).weather).toMatchObject({
      id: 'rain',
      name: '细雨',
      effect: 'rain',
    });
    expect(session.getWeatherEncounterMultiplier()).toBe(1.25);
  });

  it('天赋点可解锁天赋并影响属性，升级会获得点数', () => {
    const tree: SkillTreeDef = {
      id: 'hero',
      name: '测试天赋',
      nodes: {
        attack: {
          id: 'attack',
          name: '攻击训练',
          description: '',
          icon: 'physical',
          cost: 1,
          maxRank: 2,
          statsPerRank: { attack: 2 },
        },
      },
    };
    const content: RpgContentPack = {
      ...CONTENT,
      skillTrees: { hero: tree },
      rules: {
        ...CONTENT.rules,
        skillTree: { initialPoints: 1, pointsPerLevel: 1 },
      },
    };
    const session = new RpgSession(content, { now: () => 1000 });
    session.newGame();
    const state = session.getState()!;
    expect(state.party[0]?.skillTree?.points).toBe(1);
    const legacy = structuredClone(state);
    delete legacy.party[0]!.skillTree;
    expect(normalizeLoadedState(content, legacy)?.party[0]?.skillTree).toEqual({
      points: 1,
      ranks: {},
    });

    session.unlockSkillNode('hero', 'attack');
    expect(state.party[0]?.skillTree).toMatchObject({
      points: 0,
      ranks: { attack: 1 },
    });
    expect(session.buildSnapshot(false, [], false).party[0]?.stats.attack).toBe(
      STATS.attack + 2,
    );

    const beforeLevel = state.party[0]!.level;
    const levels = addExpToMember(content, state.party[0]!, 1000).levels.length;
    expect(levels).toBeGreaterThan(0);
    expect(state.party[0]!.level).toBe(beforeLevel + levels);
    expect(state.party[0]?.skillTree?.points).toBe(levels);

    session.respecSkillTree('hero');
    expect(state.party[0]?.skillTree).toMatchObject({
      points: levels + 1,
      ranks: {},
    });
  });

  it('旧存档缺少 time 时自动补默认世界时间', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    const legacy = structuredClone(session.getState()!) as unknown as Record<
      string,
      unknown
    >;
    delete legacy.time;
    delete legacy.reserve;
    legacy.playerX = 999;
    legacy.playerY = 999;
    const missingMap = structuredClone(legacy);
    missingMap.currentMap = 'removed-map';
    expect(normalizeLoadedState(CONTENT, missingMap)).toBeNull();
    const legacyParty = legacy.party as Record<string, unknown>[];
    delete legacyParty[0]!.hp;
    delete legacyParty[0]!.mp;
    delete legacyParty[0]!.equipment;
    const normalized = normalizeLoadedState(CONTENT, legacy);
    expect(normalized?.time).toEqual({ day: 1, minuteOfDay: 8 * 60 });
    expect(normalized?.reserve).toEqual([]);
    expect(normalized?.party[0]?.hp).toBe(1);
    expect(normalized?.party[0]?.equipment).toEqual({
      weapon: null,
      armor: null,
      accessory: null,
    });
    expect(normalized?.playerX).toBe(9);
    expect(normalized?.playerY).toBe(9);
  });

  it('通用 SaveService 可写入/读取任意内容包状态', async () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    const storage = new MemoryStorage();
    const service = createGameSaveService(CONTENT, storage, () => 2000);
    expect(await service.write(1, session.getState()!)).toBe(true);
    const file = await service.read(1);
    expect(file?.summary.leaderName).toBe('测试勇者');
    expect(file?.summary.locationName).toBe('测试村');
    expect(file?.state.version).toBe(2);
  });

  it('状态机覆盖商店、存档读档、结局与回标题', async () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    session.openShopById('shop1');
    expect(session.getMode()).toBe('shop');
    session.shopBuy('herb');
    session.closeShop();
    expect(session.getMode()).toBe('explore');

    session.startDialogue('intro');
    session.advanceDialogue();
    expect(session.getMode()).toBe('explore');

    const storage = new MemoryStorage();
    const service = createGameSaveService(CONTENT, storage, () => 1000);
    expect(await service.write(1, session.getState()!)).toBe(true);
    const file = await service.read(1);
    expect(file?.state.gold).toBe(session.getState()?.gold);

    session.returnToTitle();
    expect(session.getMode()).toBe('title');
    session.loadState(file!.state);
    expect(session.getMode()).toBe('explore');

    session.debugTriggerEnding();
    expect(session.getMode()).toBe('ending');
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.ending?.title).toBe(CONTENT.rules.ending?.title);
  });

  it('商店营业时间外拒绝进入并给出提示', () => {
    const content: RpgContentPack = {
      ...CONTENT,
      shops: {
        shop1: { ...CONTENT.shops.shop1!, hours: '08:00-20:00' },
      },
    };
    const session = new RpgSession(content, { now: () => 1000 });
    session.newGame();
    expect(session.getState()?.time.minuteOfDay).toBe(480);
    session.openShopById('shop1');
    expect(session.getMode()).toBe('shop');
    session.closeShop();
    session.advanceTime(13 * 60); // 21:00
    session.openShopById('shop1');
    expect(session.getMode()).toBe('explore');
    const notification = session.buildSnapshot(true, [], false).notification;
    expect(notification?.text).toContain('打烊');
  });

  it('世界对象：采集冷却、传送石、秘密与区域事件', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    const herbCount = (): number =>
      session.getState()?.inventory.find((entry) => entry.itemId === 'herb')?.count ?? 0;
    expect(herbCount()).toBe(1);

    session.interact({
      kind: 'gather',
      objectId: 'herb_node',
      itemId: 'herb',
      count: 2,
      respawnMinutes: 60,
    });
    expect(session.getMode()).toBe('dialogue');
    session.advanceDialogue();
    expect(herbCount()).toBe(3);
    expect(session.getState()?.worldObjects?.herb_node?.respawnAtMinute).toBe(
      1440 + 8 * 60 + 60,
    );
    // 冷却中重复交互不发放物品
    session.interact({
      kind: 'gather',
      objectId: 'herb_node',
      itemId: 'herb',
      count: 2,
      respawnMinutes: 60,
    });
    session.advanceDialogue();
    expect(herbCount()).toBe(3);
    session.advanceTime(60);
    session.interact({
      kind: 'gather',
      objectId: 'herb_node',
      itemId: 'herb',
      count: 2,
      respawnMinutes: 60,
    });
    session.advanceDialogue();
    expect(herbCount()).toBe(5);

    // 可破坏物一次性刷新与冷却
    session.interact({
      kind: 'breakable',
      objectId: 'crate_1',
      itemId: 'trout',
      count: 1,
      respawnMinutes: 0,
    });
    session.advanceDialogue();
    expect(
      session.getState()?.inventory.find((entry) => entry.itemId === 'trout')?.count,
    ).toBe(1);

    // 传送石激活并记录访问地图
    session.interact({ kind: 'waystone', objectId: 'waystone_1', name: '村口传送石' });
    session.advanceDialogue();
    expect(session.getState()?.flags['waystone:village']).toBe(true);
    expect(session.getState()?.visitedMaps?.village).toBe(true);

    // 隐藏之处只发放一次奖励
    const beforeSecret = herbCount();
    session.interact({
      kind: 'secret',
      objectId: 'secret_1',
      name: '树洞',
      text: '发现了树洞。',
      flag: 'secret_cache_found',
      itemId: 'herb',
      count: 1,
    });
    session.advanceDialogue();
    expect(session.getState()?.flags.secret_cache_found).toBe(true);
    expect(herbCount()).toBe(beforeSecret + 1);
    session.interact({
      kind: 'secret',
      objectId: 'secret_1',
      name: '树洞',
      text: '发现了树洞。',
      flag: 'secret_cache_found',
      itemId: 'herb',
      count: 1,
    });
    session.advanceDialogue();
    expect(herbCount()).toBe(beforeSecret + 1);

    // 区域事件 once 与条件
    session.interact({
      kind: 'areaTrigger',
      objectId: 'plains_wind',
      once: true,
      flag: 'plains_wind_seen',
    });
    expect(session.getMode()).toBe('explore');
    expect(session.getState()?.flags.plains_wind_seen).toBe(true);
    session.interact({
      kind: 'areaTrigger',
      objectId: 'blocked_event',
      once: true,
      requiresFlag: 'not_yet',
      flag: 'should_not_set',
    });
    expect(session.getState()?.flags.should_not_set).toBeUndefined();
    session.interact({
      kind: 'areaTrigger',
      objectId: 'wind_text',
      once: true,
      text: '风吹过草尖。',
    });
    expect(session.getMode()).toBe('dialogue');
    session.advanceDialogue();
  });

  it('明雷敌人战斗保存先手标记，胜利后按刷新时间进入冷却', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    expect(
      session.startFieldEncounter('enemy_1', 'slime1', {
        ambush: 'party',
        respawnMinutes: 30,
      }),
    ).toBe(true);
    expect(session.getMode()).toBe('battle');
    expect(session.buildSnapshot(true, [], false).battle?.modifiers?.ambush).toBe(
      'party',
    );
    let guard = 0;
    while (
      session.getMode() === 'battle' &&
      guard < 20 &&
      session.buildSnapshot(true, [], false).battle?.phase === 'command'
    ) {
      session.battleAction({ type: 'attack', targetIndex: 0 });
      guard += 1;
    }
    expect(session.buildSnapshot(true, [], false).battle?.phase).toBe('victory');
    const result = session.finishBattle();
    expect(result?.outcome).toBe('victory');
    expect(result?.fieldBattle).toEqual({ objectId: 'enemy_1', outcome: 'victory' });
    expect(session.isWorldObjectAvailable('enemy_1')).toBe(false);
    expect(session.getState()?.worldObjects?.enemy_1?.respawnAtMinute).toBe(
      1440 + 8 * 60 + 30,
    );
    // 冷却中不能再次触发
    expect(
      session.startFieldEncounter('enemy_1', 'slime1', {
        ambush: 'enemy',
        respawnMinutes: 30,
      }),
    ).toBe(false);
    session.advanceTime(30);
    expect(session.isWorldObjectAvailable('enemy_1')).toBe(true);
    expect(
      session.startFieldEncounter('enemy_1', 'slime1', {
        ambush: 'enemy',
        respawnMinutes: 30,
      }),
    ).toBe(true);
    expect(session.buildSnapshot(true, [], false).battle?.modifiers?.ambush).toBe(
      'enemy',
    );
  });

  it('世界地图探索度、任务标记与快速旅行事件', () => {
    const villageWithWorld: MapMeta = {
      ...village,
      world: { x: 1, y: 2, region: '风见村周边' },
      fastTravel: { name: '测试村', spawn: 'start' },
    };
    const plains: MapMeta = {
      id: 'plains',
      name: '清风平原',
      width: 8,
      height: 8,
      safe: false,
      encounterRate: 0,
      encounters: [],
      world: { x: 3, y: 2, region: '风见村周边' },
      fastTravel: { name: '清风平原', spawn: 'entry' },
    };
    const hiddenHouse: MapMeta = {
      id: 'house',
      name: '小屋',
      width: 4,
      height: 4,
      safe: true,
      encounterRate: 0,
      encounters: [],
      world: { x: 1, y: 2, region: '风见村周边', hidden: true },
    };
    const content: RpgContentPack = {
      ...CONTENT,
      quests: {
        quest1: {
          ...quest,
          stages: [
            {
              objective: '前往村口',
              marker: { mapId: 'village', x: 3, y: 3, label: '村口' },
            },
          ],
        },
      },
      maps: { village: villageWithWorld, plains, house: hiddenHouse },
    };
    const session = new RpgSession(content, { now: () => 1000 });
    session.newGame();
    const snap = session.buildSnapshot(true, [], false);
    expect(snap.trackedQuest?.marker).toEqual({
      mapId: 'village',
      mapName: '测试村',
      x: 3,
      y: 3,
      label: '村口',
    });
    expect(snap.quests[0]?.marker?.mapName).toBe('测试村');
    expect(snap.worldMap?.nodes.map((node) => node.mapId)).toEqual(['village', 'plains']);
    expect(snap.worldMap?.totalCount).toBe(2);
    expect(snap.worldMap?.visitedCount).toBe(1);
    expect(snap.worldMap?.completion).toBe(50);
    expect(snap.worldMap?.regions[0]?.completion).toBe(50);
    expect(
      snap.worldMap?.nodes.find((node) => node.mapId === 'plains')?.fastTravel?.unlocked,
    ).toBe(false);

    expect(session.fastTravel('plains')).toBe(false);
    session.debugSetFlag('waystone:plains', true);
    session.openMenu('map');
    session.drainGameEvents();
    expect(session.fastTravel('plains')).toBe(true);
    expect(session.getMode()).toBe('explore');
    expect(session.getState()?.currentMap).toBe('plains');
    expect(session.getState()?.visitedMaps?.plains).toBe(true);
    expect(session.drainGameEvents()).toEqual([
      { type: 'enter-world', mapId: 'plains', spawn: 'entry' },
    ]);
    const after = session.buildSnapshot(true, [], false);
    expect(after.worldMap?.completion).toBe(100);
    expect(after.worldMap?.unlockedFastTravelCount).toBe(1);
    expect(after.locationName).toBe('清风平原');
  });

  it('区域事件支持天气条件，世界对象状态可随存档保留', () => {
    const weather = {
      weathers: {
        clear: { id: 'clear', name: '晴朗', icon: 'weather-clear', effect: 'clear' as const },
        rain: { id: 'rain', name: '细雨', icon: 'weather-rain', effect: 'rain' as const },
      },
      initial: 'clear',
    };
    const content: RpgContentPack = {
      ...CONTENT,
      rules: { ...CONTENT.rules, weather },
    };
    const session = new RpgSession(content, { now: () => 1000 });
    session.newGame();
    session.interact({
      kind: 'areaTrigger',
      objectId: 'rain_event',
      once: true,
      requiresWeather: ['rain'],
      flag: 'rain_event_seen',
    });
    expect(session.getState()?.flags.rain_event_seen).toBeUndefined();
    const state = session.getState()!;
    state.weather = { id: 'rain', remainingMinutes: 120 };
    session.interact({
      kind: 'areaTrigger',
      objectId: 'rain_event',
      once: true,
      requiresWeather: ['rain'],
      flag: 'rain_event_seen',
    });
    expect(session.getState()?.flags.rain_event_seen).toBe(true);

    session.interact({
      kind: 'gather',
      objectId: 'herb_node',
      itemId: 'herb',
      count: 1,
      respawnMinutes: 120,
    });
    session.advanceDialogue();
    const saved = JSON.parse(JSON.stringify(session.getState())) as GameState;
    session.loadState(saved);
    expect(session.getState()?.worldObjects?.herb_node?.respawnAtMinute).toBeDefined();
    expect(session.getState()?.visitedMaps?.village).toBe(true);
  });
});

describe('RpgSession 剧情演出', () => {
  it('旗帜触发一次剧情演出，逐步应用步骤效果并恢复探索模式', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    expect(session.pollCutsceneTriggers()).toEqual([]);
    expect(session.getMode()).toBe('explore');

    session.debugSetFlag('story_trigger', true);
    const queued = session.pollCutsceneTriggers();
    expect(queued).toEqual(['flag_story']);
    expect(session.getMode()).toBe('cutscene');
    const first = session.buildSnapshot(true, [], false).cutscene;
    expect(first?.id).toBe('flag_story');
    expect(first?.step.type).toBe('text');
    expect(first?.stepIndex).toBe(0);

    session.advanceCutscene();
    expect(session.getState()?.flags.story_finished).toBe(true);
    expect(session.getCutsceneView()?.step.type).toBe('command');
    session.advanceCutscene();
    expect(session.getMode()).toBe('explore');
    expect(session.buildSnapshot(true, [], false).cutscene).toBeNull();
    expect(session.getState()?.playedCutscenes?.flag_story?.playedAt).toBe(1000);

    // 一次性演出不会再次自动触发，但可手动重播
    session.debugSetFlag('story_trigger', false);
    session.pollCutsceneTriggers();
    session.debugSetFlag('story_trigger', true);
    expect(session.pollCutsceneTriggers()).toEqual([]);
    expect(session.playCutscene('flag_story')).toBe(true);
    expect(session.getMode()).toBe('cutscene');
    session.skipCutscene();
    expect(session.getMode()).toBe('explore');
  });

  it('成就解锁触发对应演出，读档时不会重复触发已播放演出', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    session.pollCutsceneTriggers();
    session.startDialogue('intro');
    session.advanceDialogue();
    session.checkAchievements();
    expect(session.getState()?.achievements.first_talk).toBeTruthy();
    expect(session.pollCutsceneTriggers()).toEqual(['achievement_story']);
    expect(session.getMode()).toBe('cutscene');
    expect(session.getCutsceneView()?.step.type).toBe('wait');
    session.advanceCutscene();
    expect(session.getMode()).toBe('explore');

    const raw = JSON.parse(JSON.stringify(session.getState())) as unknown;
    const normalized = normalizeLoadedState(CONTENT, raw);
    expect(normalized?.playedCutscenes?.achievement_story).toBeTruthy();
    const loaded = new RpgSession(CONTENT, { now: () => 2000 });
    loaded.loadState(normalized!);
    expect(loaded.pollCutsceneTriggers()).toEqual([]);
    expect(loaded.getMode()).toBe('explore');
  });

  it('跳过演出仍会应用剩余步骤的状态效果', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    session.pollCutsceneTriggers();
    session.debugSetFlag('story_trigger', true);
    session.pollCutsceneTriggers();
    expect(session.getState()?.flags.story_finished).toBeUndefined();
    session.skipCutscene();
    expect(session.getMode()).toBe('explore');
    expect(session.getState()?.flags.story_finished).toBe(true);
  });

  it('对话效果 playCutscene 会排队并在刷新周期启动演出', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    session.pollCutsceneTriggers();
    session.startDialogue('cutscene_intro');
    expect(session.getCutsceneView()).toBeNull();
    session.advanceDialogue();
    expect(session.getMode()).toBe('explore');
    expect(session.pollCutsceneTriggers()).toEqual([]);
    expect(session.getMode()).toBe('cutscene');
    expect(session.getCutsceneView()?.id).toBe('flag_story');
    session.skipCutscene();
    expect(session.getMode()).toBe('explore');
  });
});

describe('RpgSession 小游戏', () => {
  it('通过地图交互进入小游戏，快照包含配置与物品，结算发放奖励', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    session.interact({
      kind: 'minigame',
      objectId: 'spot',
      minigameId: 'demo_fishing',
      name: '钓点',
    });
    expect(session.getMode()).toBe('minigame');
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.minigame).toMatchObject({
      id: 'demo_fishing',
      name: '测试垂钓',
      description: '在测试湖边钓鱼。',
      kind: 'fishing',
    });
    expect(snapshot.minigame?.items.trout?.name).toBe('月纹鳟');
    expect(snapshot.minigame?.config.maxCasts).toBe(1);
    expect(snapshot.minigame?.flags).toEqual(session.getState()?.flags);

    // 小游戏期间地图交互被忽略
    session.interact({
      kind: 'minigame',
      objectId: 'spot',
      minigameId: 'demo_fishing',
    });
    expect(session.getMode()).toBe('minigame');

    session.finishMiniGame({
      outcome: 'completed',
      rewards: [
        { itemId: 'trout', count: 2 },
        { itemId: 'unknown', count: 5 },
      ],
      gold: 7,
      flags: { caught_fish: true },
    });
    expect(session.getMode()).toBe('explore');
    expect(session.buildSnapshot(true, [], false).minigame).toBeNull();
    const state = session.getState()!;
    expect(session.hasItem('trout', 2)).toBe(true);
    expect(session.hasItem('unknown', 1)).toBe(false);
    expect(state.gold).toBe(17);
    expect(state.flags.caught_fish).toBe(true);
    expect(session.buildSnapshot(true, [], false).notification?.text).toContain(
      '月纹鳟',
    );
  });

  it('小游戏需要旗帜并扣除进入消耗，结算为空时不发放奖励', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    expect(session.startMiniGame('demo_fishing')).toBe(true);
    session.finishMiniGame({ outcome: 'abandoned', rewards: [] });
    expect(session.getMode()).toBe('explore');

    expect(session.startMiniGame('missing')).toBe(false);
    expect(session.startMiniGame('paid_fishing')).toBe(false);
    expect(session.getMode()).toBe('explore');
    session.debugSetFlag('fishing_unlocked', true);
    expect(session.startMiniGame('paid_fishing')).toBe(true);
    expect(session.getState()?.gold).toBe(5);
    expect(session.hasItem('herb', 1)).toBe(false);
    // 非探索/对话模式不能重复启动
    expect(session.startMiniGame('demo_fishing')).toBe(false);
    session.finishMiniGame({ outcome: 'completed', rewards: [], gold: -10 });
    expect(session.getState()?.gold).toBe(5);
    expect(session.getMode()).toBe('explore');
  });

  it('剧情演出步骤效果 startMiniGame 在演出结束后进入小游戏', () => {
    const content = structuredClone(CONTENT) as RpgContentPack;
    content.cutscenes = {
      ...(content.cutscenes ?? {}),
      cutscene_fishing: {
        id: 'cutscene_fishing',
        title: '垂钓邀请',
        triggers: [{ type: 'flag', flag: 'fishing_invite' }],
        once: true,
        steps: [
          {
            type: 'text',
            text: '去湖边钓鱼吧。',
            duration: 100,
            effects: [{ type: 'startMiniGame', miniGameId: 'demo_fishing' }],
          },
        ],
      },
    };
    const session = new RpgSession(content, { now: () => 1000 });
    session.newGame();
    session.pollCutsceneTriggers();
    session.debugSetFlag('fishing_invite', true);
    expect(session.pollCutsceneTriggers()).toEqual(['cutscene_fishing']);
    expect(session.getMode()).toBe('cutscene');
    session.advanceCutscene();
    expect(session.getMode()).toBe('minigame');
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.minigame?.id).toBe('demo_fishing');
    session.finishMiniGame({ outcome: 'abandoned', rewards: [] });
    expect(session.getMode()).toBe('explore');
  });

  it('对话效果 openCustomScreen 进入自定义界面并携带负载，关闭后返回探索', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    session.startDialogue('custom_intro');
    session.advanceDialogue();
    expect(session.getMode()).toBe('custom');
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.customScreen).toEqual({ id: 'slot_machine', payload: { bet: 10 } });
    expect(snapshot.dialogue).toBeNull();
    // 自定义界面模式不能开启小游戏
    expect(session.startMiniGame('demo_fishing')).toBe(false);
    session.closeCustomScreen();
    expect(session.getMode()).toBe('explore');
    expect(session.buildSnapshot(true, [], false).customScreen).toBeNull();
  });

  it('对话效果 startMiniGame 结束对话并进入小游戏，读档会清理活动小游戏', () => {
    const session = new RpgSession(CONTENT, { now: () => 1000 });
    session.newGame();
    session.startDialogue('mini_intro');
    session.advanceDialogue();
    expect(session.getMode()).toBe('minigame');
    expect(session.buildSnapshot(true, [], false).dialogue).toBeNull();
    const saved = JSON.parse(JSON.stringify(session.getState())) as GameState;
    const loaded = new RpgSession(CONTENT, { now: () => 2000 });
    loaded.loadState(saved);
    expect(loaded.getMode()).toBe('explore');
    expect(loaded.buildSnapshot(true, [], false).minigame).toBeNull();
  });
});
