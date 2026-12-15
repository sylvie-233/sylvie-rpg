import type {
  AchievementDef,
  CharacterDef,
  CompanionDef,
  CraftingRecipeDef,
  CutsceneDef,
  DialogueDef,
  EncounterDef,
  EnemyDef,
  EquipmentSetDef,
  ItemDef,
  MapMeta,
  MiniGameDef,
  QuestDef,
  RpgContentPack,
  RpgInitialConfig,
  RpgLocaleDef,
  RpgRules,
  SkillDef,
  ShopDef,
} from '@sylvie/types';

import achievementsJson from './data/achievements.json';
import charactersJson from './data/characters.json';
import companionsJson from './data/companions.json';
import contentConfigJson from './data/content-config.json';
import cutscenesJson from './data/cutscenes.json';
import dialoguesJson from './data/dialogues.json';
import encountersJson from './data/encounters.json';
import enemiesJson from './data/enemies.json';
import itemsJson from './data/items.json';
import itemSetsJson from './data/itemSets.json';
import mapsJson from './data/maps.json';
import minigamesJson from './data/minigames.json';
import questsJson from './data/quests.json';
import recipesJson from './data/recipes.json';
import shopsJson from './data/shops.json';
import skillsJson from './data/skills.json';

/**
 * 新项目的内容包入口。
 * 数据以 `src/data/*.json` 为唯一来源，可直接用 Web 编辑器维护；
 * 角色、规则、初始状态与品牌配置集中在 `src/data/content-config.json` 等文件。
 */
export const CONTENT: RpgContentPack = {
  id: contentConfigJson.id,
  name: contentConfigJson.name,
  characters: charactersJson as unknown as Record<string, CharacterDef>,
  skills: skillsJson as unknown as Record<string, SkillDef>,
  items: itemsJson as unknown as Record<string, ItemDef>,
  enemies: enemiesJson as unknown as Record<string, EnemyDef>,
  encounters: encountersJson as unknown as Record<string, EncounterDef>,
  quests: questsJson as unknown as Record<string, QuestDef>,
  dialogues: dialoguesJson as unknown as Record<string, DialogueDef>,
  shops: shopsJson as unknown as Record<string, ShopDef>,
  maps: Object.fromEntries(
    (mapsJson as unknown as MapMeta[]).map((map) => [map.id, map]),
  ),
  achievements: achievementsJson as unknown as AchievementDef[],
  recipes: recipesJson as unknown as Record<string, CraftingRecipeDef>,
  cutscenes: cutscenesJson as unknown as Record<string, CutsceneDef>,
  miniGames: minigamesJson as unknown as Record<string, MiniGameDef>,
  itemSets: itemSetsJson as unknown as Record<string, EquipmentSetDef>,
  companions: companionsJson as unknown as Record<string, CompanionDef>,
  locales: contentConfigJson.locales as unknown as RpgLocaleDef[],
  initial: contentConfigJson.initial as unknown as RpgInitialConfig,
  rules: contentConfigJson.rules as unknown as RpgRules,
};

export default CONTENT;
