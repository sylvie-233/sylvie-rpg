import { describe, expect, it } from 'vitest';

import type { GameState, PartyMemberState, RpgContentPack } from '@sylvie/types';

import {
  MOONLIT_CONTENT,
  ENCOUNTERS,
} from '../src';
import {
  BattleSystem,
  DEFAULT_SETTINGS,
  RpgSession,
  addExpToMember,
  addItem,
  buildBattleParty,
  countItem,
  createPartyMember,
  createSavePayload,
  equip,
  freeCount,
  getLearnedSkills,
  memberStats,
  parseSavePayload,
  serializeSavePayload,
} from '@sylvie/rpg-session';

const CONTENT = MOONLIT_CONTENT;

function runDialogue(engine: RpgSession, dialogueId: string, choices: number[] = []): void {
  engine.startDialogue(dialogueId);
  let choiceIndex = 0;
  for (let guard = 0; guard < 30 && engine.getMode() === 'dialogue'; guard += 1) {
    const view = engine.buildSnapshot(true, [], false).dialogue;
    if (!view) {
      break;
    }
    if (view.choices.length > 0) {
      const pick = choices[choiceIndex] ?? 0;
      choiceIndex += 1;
      engine.chooseDialogue(pick);
    } else {
      engine.advanceDialogue();
    }
  }
}

function makeBattleState(party: PartyMemberState[], gold = 0): GameState {
  return {
    version: 1,
    party,
    reserve: [],
    inventory: [],
    gold,
    flags: {},
    kills: {},
    quests: {},
    achievements: {},
    bestiary: {},
    currentMap: 'plains',
    playerX: 1,
    playerY: 1,
    facing: 'down',
    time: { day: 1, minuteOfDay: 8 * 60 },
    playtime: 0,
    settings: { ...DEFAULT_SETTINGS },
    createdAt: 1,
    updatedAt: 1,
  };
}

function strongHero(): PartyMemberState {
  const hero = createPartyMember(CONTENT, 'hero', 20);
  if (!hero) {
    throw new Error('hero missing');
  }
  hero.equipment = {
    weapon: 'flame-blade',
    armor: 'knight-plate',
    accessory: 'power-ring',
  };
  const stats = memberStats(CONTENT, hero);
  hero.hp = stats.maxHp;
  hero.mp = stats.maxMp;
  return hero;
}

describe('养成与背包', () => {
  it('按等级与装备计算属性', () => {
    const hero = createPartyMember(CONTENT, 'hero', 5);
    expect(hero).not.toBeNull();
    const stats = memberStats(CONTENT, hero!);
    expect(stats.attack).toBeGreaterThan(20);
    expect(stats.maxHp).toBeGreaterThan(80);
    expect(getLearnedSkills(CONTENT, hero!).map((skill) => skill.id)).toContain('power_slash');
  });

  it('装备套装按件数提供累计属性加成', () => {
    const bare = createPartyMember(CONTENT, 'hero', 5)!;
    bare.equipment = { weapon: null, armor: null, accessory: null };
    const baseline = memberStats(CONTENT, bare);

    const twoPieces = createPartyMember(CONTENT, 'hero', 5)!;
    twoPieces.equipment = {
      weapon: 'knight-lance',
      armor: 'knight-plate',
      accessory: null,
    };
    const two = memberStats(CONTENT, twoPieces);
    expect(two.attack - baseline.attack).toBe(16);
    expect(two.defense - baseline.defense).toBe(32);
    expect(two.spirit - baseline.spirit).toBe(6);

    const threePieces = createPartyMember(CONTENT, 'hero', 5)!;
    threePieces.equipment = {
      weapon: 'knight-lance',
      armor: 'knight-plate',
      accessory: 'guard-ring',
    };
    const full = memberStats(CONTENT, threePieces);
    expect(full.defense - baseline.defense).toBe(46);
    expect(full.maxHp - baseline.maxHp).toBe(40);
  });

  it('伙伴解锁后提供全队光环并随存档保存', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    const before = session.buildSnapshot(true, [], false);
    expect(before.activeCompanionId).toBeUndefined();

    session.setActiveCompanion('luna');
    expect(session.buildSnapshot(true, [], false).activeCompanionId).toBeUndefined();

    session.debugSetFlag('met_elder', true);
    session.setActiveCompanion('luna');
    const after = session.buildSnapshot(true, [], false);
    expect(after.activeCompanionId).toBe('luna');
    expect(after.companions?.find((companion) => companion.id === 'luna')?.active).toBe(true);
    expect(after.companions?.find((companion) => companion.id === 'star_cat')?.unlocked).toBe(
      false,
    );

    const baseline = before.party[0]!;
    const boosted = after.party[0]!;
    expect(boosted.maxMp - baseline.maxMp).toBe(12);
    expect(boosted.stats.magic - baseline.stats.magic).toBe(3);
    expect(boosted.stats.spirit - baseline.stats.spirit).toBe(2);

    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    const raw = serializeSavePayload(createSavePayload(CONTENT, state, 1, 1));
    const parsed = parseSavePayload(CONTENT, raw);
    expect(parsed?.state.companions?.activeId).toBe('luna');
  });

  it('读取 v1 存档时通过迁移补齐伙伴状态', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    const legacy = JSON.parse(JSON.stringify(state)) as GameState;
    delete legacy.companions;
    delete legacy.worldObjects;
    delete legacy.visitedMaps;
    const raw = JSON.stringify({
      version: 1,
      savedAt: 1,
      state: legacy,
      summary: { slot: 1 },
    });
    const parsed = parseSavePayload(CONTENT, raw, {
      migrations: [
        {
          from: 1,
          to: 2,
          migrate: (input) => ({
            ...(input as Record<string, unknown>),
            companions: { activeId: 'luna' },
          }),
        },
        {
          from: 2,
          to: 3,
          migrate: (input) => {
            const record = input as Record<string, unknown>;
            return {
              ...record,
              worldObjects: {},
              visitedMaps: { [String(record.currentMap ?? '')]: true },
            };
          },
        },
      ],
    });
    expect(parsed?.version).toBe(CONTENT.rules.saveVersion);
    expect(parsed?.state.companions?.activeId).toBe('luna');
    expect(parsed?.state.worldObjects).toEqual({});
    expect(parsed?.state.visitedMaps?.village).toBe(true);
  });

  it('同行的战斗伙伴作为 guest 加入战斗队伍', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    session.debugSetFlag('met_elder', true);
    session.setActiveCompanion('luna');
    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    const party = buildBattleParty(CONTENT, state);
    const guest = party.find((member) => member.guest);
    expect(party).toHaveLength(state.party.length + 1);
    expect(guest).toMatchObject({
      id: 'companion:luna',
      name: '月灵·露娜',
      guest: true,
    });
    expect(guest?.skills.map((skill) => skill.id)).toEqual(
      expect.arrayContaining(['heal', 'ice']),
    );
  });

  it('喂食提升伙伴好感并增强光环，随存档保存', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    session.debugSetFlag('met_elder', true);
    session.setActiveCompanion('luna');
    session.debugGiveItem('ether', 10);
    const before = session.buildSnapshot(true, [], false);

    for (let index = 0; index < 10; index += 1) {
      session.feedCompanion('luna');
    }
    const after = session.buildSnapshot(true, [], false);
    expect(after.companions?.find((companion) => companion.id === 'luna')?.affection).toBe(100);
    expect(countItem(session.getState()!, 'ether')).toBe(0);
    expect(after.party[0]!.maxMp - before.party[0]!.maxMp).toBe(6);
    expect(after.party[0]!.stats.magic - before.party[0]!.stats.magic).toBe(2);

    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    const parsed = parseSavePayload(
      CONTENT,
      serializeSavePayload(createSavePayload(CONTENT, state, 1, 1)),
    );
    expect(parsed?.state.companions?.affection?.luna).toBe(100);
  });

  it('月影试炼对话开启任务与战斗', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    runDialogue(session, 'trial_keeper', [0]);
    expect(session.getMode()).toBe('battle');
    expect(session.getState()?.quests.trial_moon?.status).toBe('active');
    expect(CONTENT.enemies.moon_echo?.phases?.[0]?.name).toBe('回响');
    expect(CONTENT.encounters.trial_moon?.victoryFlag).toBe('trial_moon_cleared');
  });

  it('伙伴主动技能回复全队并按天冷却', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    session.debugSetFlag('met_elder', true);
    session.setActiveCompanion('luna');
    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    state.party[0]!.hp = 1;
    session.useCompanionSkill();
    expect(state.party[0]!.hp).toBeGreaterThan(1);
    const view = session.buildSnapshot(true, [], false);
    expect(view.companions?.find((companion) => companion.id === 'luna')?.fieldCooldown).toBe(1);

    const healed = state.party[0]!.hp;
    session.useCompanionSkill();
    expect(state.party[0]!.hp).toBe(healed);

    session.advanceTime(24 * 60);
    state.party[0]!.hp = 1;
    session.useCompanionSkill();
    expect(state.party[0]!.hp).toBeGreaterThan(1);
  });

  it('天气修正会注入战斗', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    state.weather = { id: 'storm', remainingMinutes: 100 };
    session.startBattle('plains_slimes', 1);
    const battle = session.buildSnapshot(true, [], false).battle;
    expect(battle?.modifiers?.elementDamage?.thunder).toBe(1.35);
    expect(battle?.modifiers?.accuracyModifier).toBe(-0.05);
  });

  it('难度设置缩放敌人并默认使用内容包难度', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    const before = session.buildSnapshot(true, [], false);
    expect(before.settings.difficultyId).toBe('normal');

    session.setDifficulty('hard');
    expect(session.getState()?.settings.difficultyId).toBe('hard');
    session.startBattle('plains_slimes', 1);
    const hard = session.buildSnapshot(true, [], false).battle;
    const base = CONTENT.enemies.slime?.stats.maxHp ?? 0;
    expect(hard?.enemies[0]?.maxHp).toBe(Math.round(base * 1.25));

    session.setDifficulty('story');
    session.startBattle('plains_slimes', 1);
    const story = session.buildSnapshot(true, [], false).battle;
    expect(story?.enemies[0]?.maxHp).toBe(Math.round(base * 0.8));

    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    const parsed = parseSavePayload(
      CONTENT,
      serializeSavePayload(createSavePayload(CONTENT, state, 1, 1)),
    );
    expect(parsed?.state.settings.difficultyId).toBe('story');
  });

  it('二周目战斗按规则缩放敌人属性与奖励', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    session.newGamePlus();
    const state = session.getState();
    expect(state?.flags.new_game_plus).toBe(true);
    session.startBattle('plains_slimes', 1);
    const battle = session.buildSnapshot(true, [], false).battle;
    const base = CONTENT.enemies.slime?.stats.maxHp ?? 0;
    expect(battle?.enemies[0]?.maxHp).toBe(Math.round(base * 1.25));
    expect(battle?.enemies[0]?.maxHp).toBeGreaterThan(base);
  });

  it('队伍前后排设置进入面板、战斗与存档', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    session.setPartyRow('hero', 'back');
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.party[0]?.row).toBe('back');

    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    expect(buildBattleParty(CONTENT, state)[0]?.row).toBe('back');
    const parsed = parseSavePayload(
      CONTENT,
      serializeSavePayload(createSavePayload(CONTENT, state, 1, 1)),
    );
    expect(parsed?.state.party[0]?.row).toBe('back');
  });

  it('星光试炼需要先通过月影试炼', () => {
    const locked = new RpgSession(CONTENT);
    locked.newGame();
    locked.debugSetFlag('eclipse_stone_found', true);
    runDialogue(locked, 'star_seer', [0]);
    expect(locked.getMode()).toBe('explore');
    expect(locked.getState()?.quests.star_trial).toBeUndefined();

    const unlocked = new RpgSession(CONTENT);
    unlocked.newGame();
    unlocked.debugSetFlag('eclipse_stone_found', true);
    unlocked.debugSetFlag('trial_moon_cleared', true);
    runDialogue(unlocked, 'star_seer', [0]);
    expect(unlocked.getMode()).toBe('battle');
    expect(unlocked.getState()?.quests.star_trial?.status).toBe('active');
    expect(CONTENT.enemies.star_echo?.phases?.[0]?.name).toBe('星陨');
  });

  it('切换英文后翻译内容快照与对话', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    session.setLocale('en');
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.settings.localeId).toBe('en');
    expect(snapshot.locationName).toBe('Kazami Village');
    expect(snapshot.inventory.find((entry) => entry.item.id === 'herb')?.item.name).toBe(
      'Herb',
    );
    expect(snapshot.quests.find((quest) => quest.id === 'main_moon')?.title).toBe(
      'Tears of the Moon',
    );
    expect(snapshot.party[0]?.name).toBe('Allen');
    expect(snapshot.difficulties?.find((entry) => entry.id === 'story')?.name).toBe(
      'Story',
    );

    session.startDialogue('elder');
    const dialogue = session.buildSnapshot(true, [], false).dialogue;
    expect(dialogue?.speaker).toBe('Elder');
    expect(dialogue?.text).toBe('Allen, you came at the right time.');

    session.setLocale('zh-CN');
    expect(session.buildSnapshot(true, [], false).locationName).toBe('风见村');
  });

  it('英文多行对话使用完整文本作为词条 key', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    session.setLocale('en');
    session.startDialogue('star_seer');
    const dialogue = session.buildSnapshot(true, [], false).dialogue;
    expect(dialogue?.text).toBe(
      'The lake has not answered you yet.\nReturn on the day the Tears of the Moon truly recovers.',
    );
  });

  it('星光试炼后可进入星见之间并获得星冠', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    session.debugSetFlag('star_echo_cleared', true);
    session.travel('star_sanctum');
    expect(session.getState()?.currentMap).toBe('star_sanctum');
    expect(CONTENT.maps.star_sanctum?.safe).toBe(true);

    runDialogue(session, 'star_sanctum_keeper', [0]);
    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    expect(state.flags.star_sanctum_entered).toBe(true);
    expect(state.flags.star_diadem_taken).toBe(true);
    expect(countItem(state, 'astral-diadem')).toBe(1);
    session.checkAchievements();
    expect(state.achievements.star_sanctum_found?.unlockedAt).toBeTruthy();
  });

  it('星辉秘仪套装与星见狐奖励生效', () => {
    const bare = createPartyMember(CONTENT, 'hero', 5)!;
    bare.equipment = { weapon: null, armor: null, accessory: null };
    const baseline = memberStats(CONTENT, bare);

    const equipped = createPartyMember(CONTENT, 'hero', 5)!;
    equipped.equipment = {
      weapon: 'crystal-staff',
      armor: 'moon-robe',
      accessory: 'star-pendant',
    };
    const stats = memberStats(CONTENT, equipped);
    expect(stats.magic - baseline.magic).toBe(70);
    expect(stats.spirit - baseline.spirit).toBe(34);
    expect(stats.luck - baseline.luck).toBe(5);
    expect(stats.maxMp - baseline.maxMp).toBe(30);
    expect(stats.defense - baseline.defense).toBe(12);

    const session = new RpgSession(CONTENT);
    session.newGame();
    session.debugSetFlag('star_echo_cleared', true);
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.companions?.find((companion) => companion.id === 'star_fox')?.unlocked).toBe(
      true,
    );
  });

  it('星光试炼后可邀请星见者入队', () => {
    const session = new RpgSession(CONTENT);
    session.newGame();
    session.debugSetFlag('eclipse_stone_found', true);
    session.debugSetFlag('trial_moon_cleared', true);
    session.debugSetFlag('star_echo_cleared', true);
    runDialogue(session, 'star_seer', [1]);
    const state = session.getState();
    if (!state) {
      throw new Error('缺少游戏状态');
    }
    expect(state.flags.joined_star_seer).toBe(true);
    const member = [...state.party, ...state.reserve].find((entry) => entry.id === 'star_seer');
    expect(member).toBeTruthy();
    expect(member!.level).toBeGreaterThanOrEqual(12);
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.party.concat(snapshot.reserve).some((view) => view.id === 'star_seer')).toBe(
      true,
    );
  });

  it('升级时增加上限并回复差额，死亡成员不因升级复活', () => {
    const alive = createPartyMember(CONTENT, 'hero', 1)!;
    const before = memberStats(CONTENT, alive);
    const result = addExpToMember(CONTENT, alive, 2000);
    expect(result.levels.length).toBeGreaterThan(0);
    expect(memberStats(CONTENT, alive).maxHp).toBeGreaterThan(before.maxHp);
    expect(alive.hp).toBeGreaterThan(0);

    const dead = createPartyMember(CONTENT, 'hero', 1)!;
    dead.hp = 0;
    addExpToMember(CONTENT, dead, 2000);
    expect(dead.hp).toBe(0);
  });

  it('战斗状态在场景中继续结算，解毒草可解除', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    const hero = state.party[0]!;
    hero.hp = memberStats(CONTENT, hero).maxHp;
    hero.statuses = [{ id: 'poison', remaining: 2, appliedRound: 0 }];
    const before = hero.hp;

    engine.advanceTime(1);
    expect(hero.hp).toBeLessThan(before);
    expect(hero.statuses?.[0]?.remaining).toBe(1);

    const damaged = hero.hp;
    addItem(state, CONTENT, 'antidote', 1);
    engine.useFieldItem('antidote', hero.id);
    expect(hero.statuses).toBeUndefined();
    expect(hero.hp).toBe(damaged);
  });

  it('装备强化消耗源装备、材料与金币', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.gold = 100;
    const initialWooden = countItem(state, 'wooden-sword');
    addItem(state, CONTENT, 'wooden-sword', 1);
    addItem(state, CONTENT, 'iron-ore', 2);

    const before = engine.buildSnapshot(true, [], false).enhancements;
    expect(before?.find((entry) => entry.id === 'wooden-to-iron')?.canEnhance).toBe(true);

    engine.enhanceItem('wooden-to-iron');
    expect(countItem(state, 'wooden-sword')).toBe(initialWooden);
    expect(countItem(state, 'iron-ore')).toBe(0);
    expect(countItem(state, 'iron-sword')).toBe(1);
    expect(state.gold).toBe(20);
    expect(engine.buildSnapshot(true, [], false).notification?.text).toContain('强化');
  });

  it('快捷道具自动选择受伤队友，满血时不消耗', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    const hero = state.party[0]!;
    const potionBefore = countItem(state, 'potion');
    addItem(state, CONTENT, 'potion', 1);
    hero.hp = 1;

    engine.useQuickItem('potion');
    expect(hero.hp).toBeGreaterThan(1);
    expect(countItem(state, 'potion')).toBe(potionBefore);

    const snapshot = engine.buildSnapshot(true, [], false);
    expect(snapshot.quickSlots?.some((slot) => slot.item.id === 'herb')).toBe(true);

    addItem(state, CONTENT, 'potion', 1);
    hero.hp = memberStats(CONTENT, hero).maxHp;
    const before = countItem(state, 'potion');
    engine.useQuickItem('potion');
    expect(countItem(state, 'potion')).toBe(before);
  });

  it('装备数量校验与已装备数量', () => {
    const state = makeBattleState([createPartyMember(CONTENT, 'hero', 1)!]);
    addItem(state, CONTENT, 'iron-sword', 1);
    expect(equip(state, CONTENT, 'hero', 'weapon', 'iron-sword')).toBe(true);
    expect(freeCount(state, 'iron-sword')).toBe(0);
    addItem(state, CONTENT, 'iron-sword', 1);
    expect(freeCount(state, 'iron-sword')).toBe(1);
    expect(equip(state, CONTENT, 'hero', 'weapon', 'iron-sword')).toBe(true);
  });
});

describe('对话、任务与商店', () => {
  it('与村长对话开启主线并推进到寻找塞琳', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    runDialogue(engine, 'elder');
    const state = engine.getState()!;
    expect(state.flags.met_elder).toBe(true);
    expect(state.quests.main_moon?.stage).toBe(1);
    expect(countItem(state, 'herb')).toBe(5);
  });

  it('塞琳与加雷斯按剧情入队', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    runDialogue(engine, 'elder');
    runDialogue(engine, 'selene');
    expect(engine.getState()!.party.map((member) => member.id)).toEqual(['hero', 'selene']);
    expect(engine.getState()!.party[1]!.level).toBeGreaterThanOrEqual(2);
    expect(engine.getState()!.quests.main_moon?.stage).toBe(2);

    runDialogue(engine, 'gareth');
    expect(engine.getState()!.party.map((member) => member.id)).toEqual([
      'hero',
      'selene',
      'gareth',
    ]);
    expect(engine.getState()!.party[2]!.level).toBeGreaterThanOrEqual(4);
    expect(engine.getState()!.quests.main_moon?.stage).toBe(3);
    expect(engine.getState()!.affinity?.selene).toBe(20);
    expect(engine.getState()!.affinity?.gareth).toBe(20);
    const snapshot = engine.buildSnapshot(true, [], false);
    expect(snapshot.affinities?.find((entry) => entry.memberId === 'selene')).toMatchObject({
      value: 20,
      label: '相识',
    });
  });

  it('羁绊达到门槛后触发专属对话且奖励只发放一次', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    runDialogue(engine, 'elder');
    runDialogue(engine, 'selene');
    const state = engine.getState()!;
    state.affinity = { ...(state.affinity ?? {}), selene: 50 };
    const before = countItem(state, 'elixir');

    runDialogue(engine, 'selene');
    expect(state.flags.selene_bond_50).toBe(true);
    expect(countItem(state, 'elixir')).toBe(before + 1);

    runDialogue(engine, 'selene');
    expect(countItem(state, 'elixir')).toBe(before + 1);
  });

  it('符文机关按开关组合完成并发放奖励', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    expect(state.gold).toBe(60);

    runDialogue(engine, 'ruins_runes', [0]);
    expect(state.puzzles?.moon_gate?.switches.sun).toBe(true);
    expect(state.flags.moon_gate_solved).toBeUndefined();

    runDialogue(engine, 'ruins_runes', [1]);
    expect(state.puzzles?.moon_gate?.switches.moon).toBe(true);

    runDialogue(engine, 'ruins_runes', [2]);
    expect(state.puzzles?.moon_gate?.solved).toBe(true);
    expect(state.flags.moon_gate_solved).toBe(true);
    expect(state.gold).toBe(360);
    expect(countItem(state, 'elixir')).toBe(1);
  });

  it('草药支线可接取、交付并获得奖励', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    runDialogue(engine, 'herbalist', [0]);
    expect(engine.getState()!.quests.herb_quest?.status).toBe('active');
    addItem(engine.getState()!, CONTENT, 'forest-herb', 3);
    runDialogue(engine, 'herbalist', [0]);
    const state = engine.getState()!;
    expect(state.quests.herb_quest?.status).toBe('completed');
    expect(countItem(state, 'forest-herb')).toBe(0);
    expect(countItem(state, 'potion')).toBe(3);
    expect(state.gold).toBe(180);
  });

  it('商店买卖与金币结算', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    runDialogue(engine, 'merchant');
    expect(engine.getMode()).toBe('shop');
    engine.shopBuy('herb', 2);
    expect(engine.getState()!.gold).toBe(20);
    expect(countItem(engine.getState()!, 'herb')).toBe(5);
    engine.shopSell('herb', 1);
    expect(engine.getState()!.gold).toBe(30);
    expect(countItem(engine.getState()!, 'herb')).toBe(4);
  });

  it('星落湖钓到的鱼可在商店按不同价格出售', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const fishIds = [
      'lake_minnow',
      'river_trout',
      'golden_carp',
      'moon_carp',
      'starlight_koi',
    ];
    for (const id of fishIds) {
      expect(CONTENT.items[id]?.kind).toBe('fish');
      expect(CONTENT.items[id]?.sellable).not.toBe(false);
      engine.debugGiveItem(id, 1);
    }
    engine.openShopById('village_shop');
    const view = engine.buildSnapshot(true, [], false).shop!;
    const sellPrices = fishIds.map((id) => {
      const entry = view.sell.find((item) => item.item.id === id);
      expect(entry).toBeDefined();
      return entry!.price;
    });
    expect(sellPrices.every((price) => price > 0)).toBe(true);
    expect(new Set(sellPrices).size).toBe(fishIds.length);
    expect(sellPrices).toEqual([20, 45, 90, 210, 600]);

    const beforeGold = engine.getState()!.gold;
    engine.shopSell('starlight_koi', 1);
    expect(engine.getState()!.gold).toBe(beforeGold + 600);
    expect(engine.hasItem('starlight_koi', 1)).toBe(false);
  });

  it('商店限购、每日补货与铁匠铺价格倍率', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.gold = 5000;

    const initialPotions = countItem(state, 'potion');
    engine.openShopById('village_shop');
    engine.shopBuy('potion', 10);
    expect(countItem(state, 'potion')).toBe(initialPotions + 10);
    engine.shopBuy('potion', 1);
    expect(countItem(state, 'potion')).toBe(initialPotions + 10);
    expect(state.gold).toBe(5000 - 600);
    let view = engine.buildSnapshot(true, [], false).shop;
    expect(view?.buy.find((entry) => entry.item.id === 'potion')?.stock).toBe(0);

    engine.closeShop();
    state.time.day += 1;
    engine.openShopById('village_shop');
    view = engine.buildSnapshot(true, [], false).shop;
    expect(view?.buy.find((entry) => entry.item.id === 'potion')?.stock).toBe(10);

    engine.closeShop();
    engine.openShopById('blacksmith_shop');
    view = engine.buildSnapshot(true, [], false).shop;
    expect(view?.buy.find((entry) => entry.item.id === 'iron-sword')?.price).toBe(220);
  });

  it('特殊货币商店使用银币购买且不影响金币', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.gold = 0;
    addItem(state, CONTENT, 'silver-coin', 10);

    engine.openShopById('traveler_shop');
    const view = engine.buildSnapshot(true, [], false).shop;
    expect(view?.currency).toMatchObject({ itemId: 'silver-coin', owned: 10 });

    engine.shopBuy('flame-blade', 1);
    expect(countItem(state, 'silver-coin')).toBe(2);
    expect(countItem(state, 'flame-blade')).toBe(1);
    expect(state.gold).toBe(0);

    engine.shopBuy('flame-blade', 1);
    expect(countItem(state, 'flame-blade')).toBe(1);
    expect(countItem(state, 'silver-coin')).toBe(2);

    addItem(state, CONTENT, 'silver-coin', 10);
    engine.shopBuy('elixir', 3);
    expect(countItem(state, 'elixir')).toBe(3);
    expect(countItem(state, 'silver-coin')).toBe(6);
  });

  it('共享库存组在道具店与集市摊位之间同步', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.gold = 5000;

    engine.openShopById('village_shop');
    engine.shopBuy('potion', 4);
    engine.closeShop();
    engine.openShopById('village_market_stall');
    const stall = engine.buildSnapshot(true, [], false).shop;
    expect(stall?.buy.find((entry) => entry.item.id === 'potion')?.stock).toBe(6);
    expect(stall?.buy.find((entry) => entry.item.id === 'potion')?.price).toBe(63);

    engine.shopBuy('potion', 1);
    engine.closeShop();
    engine.openShopById('village_shop');
    const shop = engine.buildSnapshot(true, [], false).shop;
    expect(shop?.buy.find((entry) => entry.item.id === 'potion')?.stock).toBe(5);
    expect(state.gold).toBe(5000 - 4 * 60 - 63);
  });

  it('旅店休息恢复队伍并扣费', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const hero = engine.getState()!.party[0]!;
    hero.hp = 1;
    hero.mp = 0;
    runDialogue(engine, 'innkeeper', [0]);
    expect(hero.hp).toBe(memberStats(CONTENT, hero).maxHp);
    expect(hero.mp).toBe(memberStats(CONTENT, hero).maxMp);
    expect(engine.getState()!.gold).toBe(40);
    expect(engine.getState()!.time.minuteOfDay).toBe(16 * 60);
  });
});

describe('合成', () => {
  it('配方扣除材料与金币并产出成品', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    const snapshot = engine.buildSnapshot(true, [], false);
    const potionRecipe = snapshot.crafting.find((recipe) => recipe.id === 'potion');
    expect(potionRecipe?.canCraft).toBe(true);
    expect(potionRecipe?.maxCrafts).toBe(1);

    engine.craftItem('potion');
    expect(countItem(state, 'herb')).toBe(1);
    expect(countItem(state, 'potion')).toBe(2);
    expect(state.gold).toBe(50);
  });

  it('配方按剧情旗帜或队长等级解锁', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    addItem(state, CONTENT, 'herb', 2);
    addItem(state, CONTENT, 'crystal-shard', 1);

    let view = engine.buildSnapshot(true, [], false).crafting;
    expect(view.find((recipe) => recipe.id === 'ether')).toMatchObject({
      locked: true,
      canCraft: false,
      unlockHint: '击败森林守护者后解锁',
    });
    engine.craftItem('ether');
    expect(countItem(state, 'ether')).toBe(0);

    state.flags.treant_defeated = true;
    view = engine.buildSnapshot(true, [], false).crafting;
    expect(view.find((recipe) => recipe.id === 'ether')?.locked).toBe(false);
    engine.craftItem('ether');
    expect(countItem(state, 'ether')).toBe(1);
  });
  it('二周目继承等级/背包/成就并重置剧情', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.party[0]!.level = 10;
    state.party[0]!.exp = 123;
    state.gold = 777;
    addItem(state, CONTENT, 'flame-blade', 1);
    state.achievements.moon_savior = { unlockedAt: 1 };
    state.bestiary.slime = {
      seen: 2,
      defeated: 1,
      firstSeenAt: 1,
      firstDefeatedAt: 2,
    };
    state.flags.main_completed = true;
    state.quests.main_moon = { status: 'completed', stage: 6 };

    engine.newGamePlus();
    const next = engine.getState()!;
    expect(engine.getMode()).toBe('explore');
    expect(next.currentMap).toBe('village');
    expect(next.party[0]?.level).toBe(10);
    expect(next.party[0]?.exp).toBe(123);
    expect(next.gold).toBe(777);
    expect(countItem(next, 'flame-blade')).toBe(1);
    expect(next.achievements.moon_savior?.unlockedAt).toBe(1);
    expect(next.bestiary.slime?.defeated).toBe(1);
    expect(next.flags.main_completed).toBeUndefined();
    expect(next.flags.new_game_plus).toBe(true);
    expect(next.quests.main_moon).toMatchObject({ status: 'active', stage: 0 });
    expect(next.playtime).toBe(0);
  });

  it('第二章可从村长对话开启，并衔接到星见者与星见石', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.flags.met_elder = true;
    state.flags.treant_defeated = true;
    state.flags.golem_defeated = true;
    state.quests.main_moon = { status: 'active', stage: 5 };

    runDialogue(engine, 'elder');
    expect(state.quests.main_moon?.status).toBe('completed');
    expect(state.quests.eclipse_moon).toMatchObject({ status: 'active', stage: 1 });
    expect(state.flags.eclipse_started).toBe(true);

    runDialogue(engine, 'star_seer');
    expect(state.flags.eclipse_stone_found).toBe(true);
    expect(state.quests.eclipse_moon).toMatchObject({ status: 'active', stage: 2 });
    expect(countItem(state, 'star-stone')).toBe(1);
  });
});

describe('队伍编组', () => {
  it('出战满员时新成员进入后备并可互换', () => {
    const content = structuredClone(CONTENT) as RpgContentPack;
    content.rules.maxParty = 1;
    content.rules.maxReserve = 1;
    const engine = new RpgSession(content, { now: () => 1000 });
    engine.newGame();
    runDialogue(engine, 'elder');
    runDialogue(engine, 'selene');
    const state = engine.getState()!;
    expect(state.party.map((member) => member.id)).toEqual(['hero']);
    expect(state.reserve.map((member) => member.id)).toEqual(['selene']);
    expect(countItem(state, 'oak-staff')).toBe(1);
    expect(freeCount(state, 'oak-staff')).toBe(0);

    engine.swapPartyMember('hero', 'selene');
    expect(state.party.map((member) => member.id)).toEqual(['selene']);
    expect(state.reserve.map((member) => member.id)).toEqual(['hero']);
  });
});

describe('回合制战斗', () => {
  it('攻击可击败史莱姆并获得经验、金币与击杀数', () => {
    const hero = createPartyMember(CONTENT, 'hero', 5)!;
    const state = makeBattleState([hero]);
    const battle = new BattleSystem({
      content: CONTENT,
      state,
      encounter: ENCOUNTERS.plains_slimes!,
      seed: 7,
    });
    for (let guard = 0; guard < 200 && battle.battle.phase === 'command'; guard += 1) {
      if (!battle.battle.actorId) {
        break;
      }
      battle.choose({ type: 'attack', targetIndex: 0 });
    }
    expect(battle.battle.phase).toBe('victory');
    expect(battle.battle.rewards?.exp).toBeGreaterThan(0);
    expect(battle.battle.rewards?.gold).toBeGreaterThan(0);
    expect(state.gold).toBeGreaterThan(0);
    expect(state.kills.slime).toBe(2);
  });

  it('BOSS 胜利会触发剧情效果与任务推进', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.party = [strongHero()];
    state.quests.main_moon = { status: 'active', stage: 3 };
    engine.startBattle('boss_treant', 11);
    for (let guard = 0; guard < 100 && engine.getBattlePhase() === 'command'; guard += 1) {
      engine.battleAction({ type: 'skill', skillId: 'flame_slash', targetIndex: 0 });
    }
    expect(engine.getBattlePhase()).toBe('victory');
    expect(state.flags.treant_defeated).toBe(true);
    expect(countItem(state, 'ancient-key')).toBe(1);
    expect(state.quests.main_moon?.stage).toBe(4);
    engine.finishBattle();
    expect(engine.getMode()).toBe('explore');
  });

  it('队伍全灭时进入败北', () => {
    const hero = createPartyMember(CONTENT, 'hero', 1)!;
    hero.hp = 1;
    const state = makeBattleState([hero]);
    const battle = new BattleSystem({
      content: CONTENT,
      state,
      encounter: ENCOUNTERS.boss_golem!,
      seed: 21,
    });
    for (let guard = 0; guard < 20 && battle.battle.phase === 'command'; guard += 1) {
      battle.choose({ type: 'defend' });
    }
    expect(battle.battle.phase).toBe('defeat');
    expect(state.party[0]!.hp).toBe(0);
  });

  it('战斗中使用回复药会消耗背包物品', () => {
    const hero = createPartyMember(CONTENT, 'hero', 5)!;
    hero.hp = 10;
    const state = makeBattleState([hero]);
    addItem(state, CONTENT, 'potion', 2);
    const battle = new BattleSystem({
      content: CONTENT,
      state,
      encounter: ENCOUNTERS.plains_goblin!,
      seed: 31,
    });
    battle.choose({ type: 'item', itemId: 'potion', targetIndex: 0 });
    expect(countItem(state, 'potion')).toBe(1);
    for (let guard = 0; guard < 50 && battle.battle.phase === 'command'; guard += 1) {
      battle.choose({ type: 'attack', targetIndex: 0 });
    }
    expect(battle.battle.phase).toBe('victory');
    expect(state.party[0]!.hp).toBeGreaterThan(10);
  });
});

describe('成就与图鉴', () => {
  it('旗帜触发成就，战斗记录图鉴发现与击败', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    engine.getState()!.flags.joined_selene = true;
    engine.checkAchievements();
    expect(engine.getState()!.achievements.selene_joined?.unlockedAt).toBe(1000);

    engine.startBattle('plains_slimes', 7);
    expect(engine.getState()!.bestiary.slime?.seen).toBe(2);
    for (let guard = 0; guard < 80 && engine.getBattlePhase() === 'command'; guard += 1) {
      engine.battleAction({ type: 'attack', targetIndex: 0 });
    }
    expect(engine.getState()!.bestiary.slime?.defeated).toBeGreaterThan(0);
    const snapshot = engine.buildSnapshot(true, [], false);
    expect(snapshot.achievements.length).toBeGreaterThan(0);
    expect(snapshot.bestiary.length).toBeGreaterThan(0);
  });

  it('塞琳高羁绊触发专属结局文本', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.flags.main_completed = true;
    state.flags.eclipse_started = true;
    state.flags.eclipse_guardian_defeated = true;
    state.quests.eclipse_moon = { status: 'active', stage: 3 };
    state.affinity = { ...(state.affinity ?? {}), selene: 50 };

    runDialogue(engine, 'elder');
    expect(engine.getMode()).toBe('ending');
    expect(engine.getEnding()?.title).toBe('月之泪 · 双月之约');
    expect(engine.getEnding()?.paragraphs.join('')).toContain('塞琳站在艾伦身旁');
  });

  it('第二章剧情、BOSS 与双章通关解锁新成就', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;

    state.flags.eclipse_stone_found = true;
    engine.checkAchievements();
    expect(state.achievements.star_seer_met?.unlockedAt).toBe(1000);

    state.party = [strongHero()];
    state.quests.eclipse_moon = { status: 'active', stage: 2 };
    engine.startBattle('boss_eclipse_guardian', 5);
    for (let guard = 0; guard < 200 && engine.getBattlePhase() === 'command'; guard += 1) {
      engine.battleAction({ type: 'attack', targetIndex: 0 });
    }
    expect(engine.getBattlePhase()).toBe('victory');
    expect(state.flags.eclipse_guardian_defeated).toBe(true);
    engine.checkAchievements();
    expect(state.achievements.eclipse_guardian_defeated?.unlockedAt).toBe(1000);

    state.quests.main_moon = { status: 'completed', stage: 5 };
    state.quests.eclipse_moon = { status: 'completed', stage: 3 };
    engine.checkAchievements();
    expect(state.achievements.eclipse_savior?.unlockedAt).toBe(1000);
    expect(state.achievements.two_chapters?.unlockedAt).toBe(1000);
  });
});

describe('存档', () => {
  it('序列化与解析保留队伍、地图与摘要', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.gold = 321;
    state.playtime = 120;
    const payload = createSavePayload(CONTENT, state, 2, 5000);
    const parsed = parseSavePayload(CONTENT, serializeSavePayload(payload));
    expect(parsed).not.toBeNull();
    expect(parsed!.state.gold).toBe(321);
    expect(parsed!.state.currentMap).toBe('village');
    expect(parsed!.summary.slot).toBe(2);
    expect(parsed!.summary.locationName).toBe('风见村');
    expect(parsed!.summary.leaderName).toBe('艾伦');
  });

  it('读档恢复状态并切换到探索模式', () => {
    const engine = new RpgSession(CONTENT, { now: () => 1000 });
    engine.newGame();
    const state = engine.getState()!;
    state.gold = 999;
    const payload = createSavePayload(CONTENT, state, 1, 2000);
    const parsed = parseSavePayload(CONTENT, serializeSavePayload(payload))!;
    engine.returnToTitle();
    engine.loadState(parsed.state);
    expect(engine.getMode()).toBe('explore');
    expect(engine.getState()!.gold).toBe(999);
  });
});
