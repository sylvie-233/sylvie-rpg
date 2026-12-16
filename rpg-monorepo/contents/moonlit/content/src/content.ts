import type { RpgContentPack } from '@sylvie/types';

import { ACHIEVEMENTS } from './data/achievements';
import { CHARACTERS } from './data/characters';
import { COMPANIONS } from './data/companions';
import { CUTSCENES } from './data/cutscenes';
import { DIALOGUES } from './data/dialogues';
import { ENCOUNTERS } from './data/encounters';
import { ENHANCEMENTS } from './data/enhancements';
import { ENEMIES } from './data/enemies';
import { ITEMS } from './data/items';
import { ITEM_SETS } from './data/itemSets';
import { MAPS } from './data/maps';
import { MINIGAMES } from './data/minigames';
import { MOONLIT_LOCALES } from './i18n';
import { PUZZLES } from './data/puzzles';
import { QUESTS } from './data/quests';
import { RECIPES } from './data/recipes';
import { SHOPS } from './data/shops';
import { SKILL_TREES } from './data/skillTrees';
import { SKILLS } from './data/skills';
import { STATUS_EFFECTS } from './data/statusEffects';
import { WEATHER_RULES } from './data/weathers';

/**
 * 《月影物语》内容包。
 * 这是新 RPG 项目唯一需要“换掉”的核心数据对象：
 * 角色、技能、物品、敌人、遭遇、任务、对话、商店、地图、成就、初始状态与规则。
 */
export const MOONLIT_CONTENT: RpgContentPack = {
  id: 'moonlit-tale',
  name: '月影物语',
  characters: CHARACTERS,
  skills: SKILLS,
  items: ITEMS,
  enemies: ENEMIES,
  encounters: ENCOUNTERS,
  quests: QUESTS,
  dialogues: DIALOGUES,
  shops: SHOPS,
  maps: MAPS,
  achievements: ACHIEVEMENTS,
  cutscenes: CUTSCENES,
  miniGames: MINIGAMES,
  recipes: RECIPES,
  enhancements: ENHANCEMENTS,
  puzzles: PUZZLES,
  statusEffects: STATUS_EFFECTS,
  itemSets: ITEM_SETS,
  companions: COMPANIONS,
  locales: MOONLIT_LOCALES,
  skillTrees: SKILL_TREES,
  initial: {
    party: [{ characterId: 'hero', level: 1 }],
    inventory: [
      { itemId: 'herb', count: 3 },
      { itemId: 'potion', count: 1 },
    ],
    gold: 60,
    mapId: 'village',
    spawn: 'start',
    quests: ['main_moon', 'world_guide'],
    intro: '旅程开始了。先与村长交谈吧。',
  },
  rules: {
    maxParty: 3,
    maxReserve: 2,
    maxLevel: 30,
    saveVersion: 3,
    expCurve: { base: 24, exponent: 1.55, maxLevel: 30 },
    mainQuestId: 'main_moon',
    display: { width: 960, height: 540, tileSize: 32 },
    joinRules: {
      selene: { minLevel: 2, levelOffset: 0 },
      gareth: { minLevel: 4, levelOffset: 0 },
      star_seer: { minLevel: 12, levelOffset: 0 },
    },
    time: {
      startDay: 1,
      startHour: 8,
      startMinute: 0,
      minutesPerStep: 1,
      dayStartHour: 6,
      nightStartHour: 18,
    },
    weather: WEATHER_RULES,
    skillTree: { pointsPerLevel: 1, initialPoints: 1 },
    newGamePlus: { enemyStatsMultiplier: 1.25, expMultiplier: 1.2, goldMultiplier: 1.2 },
    difficulties: {
      story: {
        id: 'story',
        name: '故事',
        description: '敌人更弱，适合专注剧情与探索。',
        enemyStatsMultiplier: 0.8,
        expMultiplier: 1.15,
      },
      normal: {
        id: 'normal',
        name: '标准',
        description: '推荐难度，敌人数值与奖励保持基准。',
      },
      hard: {
        id: 'hard',
        name: '困难',
        description: '敌人更强，金币奖励略高。',
        enemyStatsMultiplier: 1.25,
        goldMultiplier: 1.15,
      },
    },
    defaultDifficultyId: 'normal',
    defaultLocaleId: 'zh-CN',
    branding: {
      kicker: 'MOONLIT TALE',
      title: '月影物语',
      subtitle: '月の涙',
      windowTitle: '月影物语 · Moonlit Tale',
      tagline: [
        '风见村的守护水晶黯淡了。',
        '循着月光，踏上夺回「月之泪」的旅程。',
      ],
    },
    ending: {
      title: '月之泪 · 完',
      paragraphs: [
        '月之泪重新亮起，柔和的光辉洒满风见村。',
        '森林的结界恢复了平静，清风平原上的旅人又能安心赶路。',
        '艾伦与同伴们站在广场的水井旁，望着夜空中明亮的月亮。',
        '这段旅程会被村民们传唱很久，很久。',
        '',
        '感谢游玩《月影物语》。',
      ],
      variants: [
        {
          id: 'selene_bond',
          affinityMemberId: 'selene',
          minAffinity: 50,
          title: '月之泪 · 双月之约',
          paragraphs: [
            '月之泪重新亮起，柔和的光辉洒满风见村。',
            '塞琳站在艾伦身旁，法杖尖端仍残留着星见石的微光。',
            '“无论下一次月亮缺角是什么时候，我都会和你一起把它补回来。”',
            '夜风吹过广场，两道影子在月光下并肩而立。',
            '',
            '感谢游玩《月影物语》。',
          ],
        },
      ],
    },
  },
};

export const CONTENT = MOONLIT_CONTENT;

export const MOONLIT_DISPLAY = MOONLIT_CONTENT.rules.display;
