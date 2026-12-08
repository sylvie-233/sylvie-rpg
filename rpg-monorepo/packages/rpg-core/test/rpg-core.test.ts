import { describe, expect, it } from 'vitest';

import type { DialogueDef, QuestDef, Stats } from '@sylvie/types';

import {
  DialogueRunner,
  EventBus,
  TurnBattle,
  addItem,
  advanceQuest,
  buildInventoryView,
  completeQuest,
  computeStats,
  countItem,
  expToNext,
  grantExperience,
  markEnemyDefeated,
  removeItem,
  requirementProgress,
  startQuest,
  unlockAchievements,
} from '../src';
import type { BattleContent, BattlePartyMember } from '../src';

const BASE: Stats = {
  maxHp: 40,
  maxMp: 10,
  attack: 10,
  defense: 5,
  magic: 5,
  spirit: 5,
  speed: 6,
  luck: 3,
};
const GROWTH: Stats = {
  maxHp: 10,
  maxMp: 3,
  attack: 2,
  defense: 1,
  magic: 1,
  spirit: 1,
  speed: 1,
  luck: 0.5,
};

describe('通用属性与背包', () => {
  it('按等级与加成计算属性', () => {
    const stats = computeStats(BASE, GROWTH, 3, [{ attack: 4 }, { maxHp: 20 }]);
    expect(stats.attack).toBe(18);
    expect(stats.maxHp).toBe(80);
  });

  it('经验曲线与连续升级', () => {
    expect(expToNext(1)).toBeGreaterThan(0);
    const progress = { level: 1, exp: 0, hp: 40, mp: 10 };
    const result = grantExperience(progress, 500, (level) => computeStats(BASE, GROWTH, level));
    expect(result.levels.length).toBeGreaterThan(1);
    expect(progress.hp).toBeGreaterThan(0);
  });

  it('背包增删与视图', () => {
    const stacks = [] as { itemId: string; count: number }[];
    expect(addItem(stacks, 'herb', 3)).toBe(true);
    expect(countItem(stacks, 'herb')).toBe(3);
    expect(removeItem(stacks, 'herb', 2)).toBe(true);
    expect(countItem(stacks, 'herb')).toBe(1);
    const view = buildInventoryView(
      stacks,
      (id) => ({ id, name: id }),
      () => 0,
    );
    expect(view[0]?.item.name).toBe('herb');
  });
});

describe('通用任务与成就', () => {
  const quest: QuestDef = {
    id: 'q',
    title: '测试',
    summary: '',
    kind: 'side',
    stages: [
      { objective: '收集' },
      { objective: '完成' },
    ],
  };

  it('任务开始、推进、完成', () => {
    const progress: Record<string, { status: 'active' | 'completed'; stage: number }> = {};
    expect(startQuest(progress, 'q')).toBe(true);
    expect(advanceQuest(progress, 'q', quest)).toBe('advanced');
    expect(advanceQuest(progress, 'q', quest)).toBe('completed');
    expect(progress.q?.status).toBe('completed');
    expect(completeQuest(progress, 'q')).toBe(false);
  });

  it('任务条件进度', () => {
    const result = requirementProgress(
      { type: 'kill', enemyId: 'wolf', count: 3, label: '野狼' },
      { flags: {}, kills: { wolf: 2 }, countItem: () => 0 },
    );
    expect(result).toMatchObject({ current: 2, target: 3, met: false });
  });

  it('成就解锁与图鉴记录', () => {
    const state = {};
    const unlocked = unlockAchievements(
      [
        {
          id: 'wolf',
          title: '猎手',
          description: '',
          condition: { type: 'kill', enemyId: 'wolf', count: 3 },
        },
      ],
      state,
      { flags: {}, kills: { wolf: 3 }, countItem: () => 0 },
      100,
    );
    expect(unlocked).toHaveLength(1);
    const bestiary: Record<
      string,
      { seen: number; defeated: number; firstSeenAt: number; firstDefeatedAt: number }
    > = {};
    markEnemyDefeated(bestiary, 'wolf', 1);
    markEnemyDefeated(bestiary, 'wolf', 2);
    expect(bestiary.wolf).toMatchObject({ seen: 1, defeated: 2 });
  });
});

describe('通用对话运行时', () => {
  it('条件路由、空节点与选项效果', () => {
    const def: DialogueDef = {
      id: 'd',
      entry: 'route',
      nodes: {
        route: { text: '', condition: { flag: 'met' }, next: 'yes', fallback: 'no' },
        yes: { text: '已认识', choices: [{ label: '离开' }] },
        no: { text: '初次见面', effects: [{ type: 'setFlag', flag: 'met' }] },
      },
    };
    const flags: Record<string, boolean> = {};
    const effects: string[] = [];
    const runner = new DialogueRunner({
      checkCondition: (condition) => (condition.flag ? Boolean(flags[condition.flag]) : true),
      applyEffects: (list) => {
        for (const effect of list) {
          effects.push(effect.type);
          if (effect.type === 'setFlag') flags[effect.flag] = true;
        }
      },
    });
    expect(runner.start(def)).toBe(true);
    expect(runner.current?.node.text).toBe('初次见面');
    runner.advance();
    expect(effects).toContain('setFlag');
    expect(runner.active).toBe(false);
  });

  it('空文本节点在跳转前执行效果', () => {
    const def: DialogueDef = {
      id: 'effect-route',
      entry: 'apply',
      nodes: {
        apply: {
          text: '',
          effects: [{ type: 'setFlag', flag: 'routed' }],
          next: 'line',
        },
        line: { text: '到达' },
      },
    };
    const flags: Record<string, boolean> = {};
    const runner = new DialogueRunner({
      checkCondition: () => true,
      applyEffects: (list) => {
        for (const effect of list) {
          if (effect.type === 'setFlag') flags[effect.flag] = true;
        }
      },
    });
    expect(runner.start(def)).toBe(true);
    expect(flags.routed).toBe(true);
    expect(runner.current?.nodeId).toBe('line');
  });
});

describe('通用事件与战斗', () => {
  it('事件总线订阅与退订', () => {
    const bus = new EventBus<number>();
    const values: number[] = [];
    const off = bus.on((value) => values.push(value));
    bus.emit(1);
    off();
    bus.emit(2);
    expect(values).toEqual([1]);
  });

  it('可注入内容与宿主的回合制战斗', () => {
    const content: BattleContent = {
      getSkill: (id) =>
        id === 'slash'
          ? {
              id: 'slash',
              name: '斩',
              description: '',
              mpCost: 0,
              target: 'enemy',
              kind: 'physical',
              element: 'physical',
              power: 2,
              icon: 'physical',
            }
          : undefined,
      getItem: () => undefined,
      getEnemy: (id) =>
        id === 'dummy'
          ? {
              id: 'dummy',
              name: '木桩',
              description: '',
              sprite: 'dummy',
              stats: { ...BASE, maxHp: 30 },
              element: 'physical',
              exp: 10,
              gold: 5,
              actions: [],
            }
          : undefined,
    };
    const party: BattlePartyMember[] = [
      {
        id: 'hero',
        name: '英雄',
        portrait: 'hero',
        sprite: 'hero',
        level: 1,
        stats: BASE,
        hp: BASE.maxHp,
        mp: BASE.maxMp,
        skills: [content.getSkill('slash')!],
      },
    ];
    let gold = 0;
    const battle = new TurnBattle({
      encounter: { id: 'test', enemies: ['dummy'], background: 'plains' },
      party,
      seed: 7,
      content,
      hooks: {
        countItem: () => 0,
        consumeItem: () => false,
        refundItem: () => undefined,
        addGold: (amount) => {
          gold += amount;
        },
        recordKill: () => undefined,
        grantDrop: () => undefined,
        grantExperience: () => ({ party, levelUps: [] }),
        syncParty: () => undefined,
        applyEffects: () => undefined,
        setFlag: () => undefined,
        notify: () => undefined,
      },
    });
    for (let guard = 0; guard < 30 && battle.battle.phase === 'command'; guard += 1) {
      battle.choose({ type: 'skill', skillId: 'slash', targetIndex: 0 });
    }
    expect(battle.battle.phase).toBe('victory');
    expect(gold).toBe(5);
  });

  it('技能可以施加通用状态效果', () => {
    const content: BattleContent = {
      getSkill: (id) =>
        id === 'stun_slash'
          ? {
              id: 'stun_slash',
              name: '麻痹斩',
              description: '',
              mpCost: 0,
              target: 'enemy',
              kind: 'physical',
              element: 'physical',
              power: 0.5,
              inflicts: [{ statusId: 'stun', chance: 1, duration: 1 }],
              icon: 'physical',
            }
          : undefined,
      getItem: () => undefined,
      getEnemy: (id) =>
        id === 'dummy'
          ? {
              id: 'dummy',
              name: '木桩',
              description: '',
              sprite: 'dummy',
              stats: { ...BASE, maxHp: 999 },
              element: 'physical',
              exp: 0,
              gold: 0,
              actions: [],
            }
          : undefined,
      getStatusEffect: (id) =>
        id === 'stun'
          ? {
              id: 'stun',
              name: '麻痹',
              description: '',
              icon: 'thunder',
              duration: 1,
              preventsAction: true,
            }
          : undefined,
    };
    const skill = content.getSkill('stun_slash')!;
    const party: BattlePartyMember[] = [
      {
        id: 'hero',
        name: '英雄',
        portrait: 'hero',
        sprite: 'hero',
        level: 1,
        stats: BASE,
        hp: BASE.maxHp,
        mp: BASE.maxMp,
        skills: [skill],
      },
    ];
    const battle = new TurnBattle({
      encounter: { id: 'status-test', enemies: ['dummy'], background: 'plains' },
      party,
      seed: 3,
      content,
      hooks: {
        countItem: () => 0,
        consumeItem: () => false,
        refundItem: () => undefined,
        addGold: () => undefined,
        recordKill: () => undefined,
        grantDrop: () => undefined,
        grantExperience: () => ({ party, levelUps: [] }),
        syncParty: () => undefined,
        applyEffects: () => undefined,
        setFlag: () => undefined,
        notify: () => undefined,
      },
    });
    battle.choose({ type: 'skill', skillId: 'stun_slash', targetIndex: 0 });
    const view = battle.getView();
    expect(view.enemies[0]?.statuses.some((status) => status.id === 'stun')).toBe(true);
  });

  it('未命中的伤害技能不会附加状态', () => {
    const skill = {
      id: 'miss_stun',
      name: '落空麻痹',
      description: '',
      mpCost: 0,
      target: 'enemy' as const,
      kind: 'physical' as const,
      element: 'physical' as const,
      power: 1,
      accuracy: 0,
      inflicts: [{ statusId: 'stun', chance: 1, duration: 1 }],
      icon: 'physical',
    };
    const content: BattleContent = {
      getSkill: (id) => (id === skill.id ? skill : undefined),
      getItem: () => undefined,
      getEnemy: (id) =>
        id === 'dummy'
          ? {
              id: 'dummy',
              name: '木桩',
              description: '',
              sprite: 'dummy',
              stats: { ...BASE, maxHp: 999 },
              element: 'physical',
              exp: 0,
              gold: 0,
              actions: [],
            }
          : undefined,
      getStatusEffect: (id) =>
        id === 'stun'
          ? {
              id: 'stun',
              name: '麻痹',
              description: '',
              icon: 'thunder',
              duration: 1,
              preventsAction: true,
            }
          : undefined,
    };
    const party: BattlePartyMember[] = [
      {
        id: 'hero',
        name: '英雄',
        portrait: 'hero',
        sprite: 'hero',
        level: 1,
        stats: BASE,
        hp: BASE.maxHp,
        mp: BASE.maxMp,
        skills: [skill],
      },
    ];
    const battle = new TurnBattle({
      encounter: { id: 'miss-test', enemies: ['dummy'], background: 'plains' },
      party,
      seed: 3,
      content,
      hooks: {
        countItem: () => 0,
        consumeItem: () => false,
        refundItem: () => undefined,
        addGold: () => undefined,
        recordKill: () => undefined,
        grantDrop: () => undefined,
        grantExperience: () => ({ party, levelUps: [] }),
        syncParty: () => undefined,
        applyEffects: () => undefined,
        setFlag: () => undefined,
        notify: () => undefined,
      },
    });
    battle.choose({ type: 'skill', skillId: skill.id, targetIndex: 0 });
    expect(battle.getView().enemies[0]?.statuses).toHaveLength(0);
  });

  it('没有合法目标时不会消耗战斗道具', () => {
    let consumed = false;
    const content: BattleContent = {
      getSkill: () => undefined,
      getItem: (id) =>
        id === 'revive'
          ? {
              id: 'revive',
              name: '复活草',
              description: '',
              kind: 'consumable',
              icon: 'herb',
              price: 10,
              reviveRatio: 1,
              usableInBattle: true,
            }
          : undefined,
      getEnemy: (id) =>
        id === 'dummy'
          ? {
              id: 'dummy',
              name: '木桩',
              description: '',
              sprite: 'dummy',
              stats: { ...BASE, maxHp: 30 },
              element: 'physical',
              exp: 0,
              gold: 0,
              actions: [],
            }
          : undefined,
    };
    const party: BattlePartyMember[] = [
      {
        id: 'hero',
        name: '英雄',
        portrait: 'hero',
        sprite: 'hero',
        level: 1,
        stats: BASE,
        hp: BASE.maxHp,
        mp: BASE.maxMp,
        skills: [],
      },
    ];
    const battle = new TurnBattle({
      encounter: { id: 'item-target-test', enemies: ['dummy'], background: 'plains' },
      party,
      seed: 3,
      content,
      hooks: {
        countItem: () => 1,
        consumeItem: () => {
          consumed = true;
          return true;
        },
        refundItem: () => undefined,
        addGold: () => undefined,
        recordKill: () => undefined,
        grantDrop: () => undefined,
        grantExperience: () => ({ party, levelUps: [] }),
        syncParty: () => undefined,
        applyEffects: () => undefined,
        setFlag: () => undefined,
        notify: () => undefined,
      },
    });
    battle.choose({ type: 'item', itemId: 'revive' });
    expect(consumed).toBe(false);
    expect(battle.battle.commands.size).toBe(0);
  });
});
