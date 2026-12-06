import blacksmithUrl from '../assets/characters/blacksmith.png';
import catUrl from '../assets/characters/cat.png';
import elderUrl from '../assets/characters/elder.png';
import garethUrl from '../assets/characters/gareth.png';
import girlUrl from '../assets/characters/girl.png';
import guardUrl from '../assets/characters/guard.png';
import herbalistUrl from '../assets/characters/herbalist.png';
import heroUrl from '../assets/characters/hero.png';
import hunterUrl from '../assets/characters/hunter.png';
import innkeeperUrl from '../assets/characters/innkeeper.png';
import merchantUrl from '../assets/characters/merchant.png';
import seleneUrl from '../assets/characters/selene.png';
import villagerUrl from '../assets/characters/villager.png';

import caveBgUrl from '../assets/backgrounds/cave.png';
import forestBgUrl from '../assets/backgrounds/forest.png';
import plainsBgUrl from '../assets/backgrounds/plains.png';
import titleBgUrl from '../assets/backgrounds/title.png';

import battleGarethUrl from '../assets/battle/gareth.png';
import battleHeroUrl from '../assets/battle/hero.png';
import battleSeleneUrl from '../assets/battle/selene.png';

import batUrl from '../assets/enemies/bat.png';
import blueSlimeUrl from '../assets/enemies/blue_slime.png';
import crystalGolemUrl from '../assets/enemies/crystal_golem.png';
import goblinUrl from '../assets/enemies/goblin.png';
import golemUrl from '../assets/enemies/golem.png';
import impUrl from '../assets/enemies/imp.png';
import mushroomUrl from '../assets/enemies/mushroom.png';
import shadowKnightUrl from '../assets/enemies/shadow_knight.png';
import skeletonUrl from '../assets/enemies/skeleton.png';
import slimeUrl from '../assets/enemies/slime.png';
import spiderUrl from '../assets/enemies/spider.png';
import treantUrl from '../assets/enemies/treant.png';
import wolfUrl from '../assets/enemies/wolf.png';
import wraithUrl from '../assets/enemies/wraith.png';

import caveMapUrl from '../assets/maps/cave.json?url';
import elderHouseMapUrl from '../assets/maps/elder_house.json?url';
import forestMapUrl from '../assets/maps/forest.json?url';
import innMapUrl from '../assets/maps/inn.json?url';
import plainsMapUrl from '../assets/maps/plains.json?url';
import seleneHouseMapUrl from '../assets/maps/selene_house.json?url';
import shopMapUrl from '../assets/maps/shop.json?url';
import villageMapUrl from '../assets/maps/village.json?url';

import type { AnimationAsset, AssetManifest } from '@sylvie/rpg-phaser';

import tilesetUrl from '../assets/tilesets/main.png';
import promptUrl from '../assets/ui/prompt.png';

export const CHARACTER_ASSETS: Record<string, string> = {
  hero: heroUrl,
  selene: seleneUrl,
  gareth: garethUrl,
  elder: elderUrl,
  merchant: merchantUrl,
  innkeeper: innkeeperUrl,
  herbalist: herbalistUrl,
  blacksmith: blacksmithUrl,
  guard: guardUrl,
  villager: villagerUrl,
  girl: girlUrl,
  hunter: hunterUrl,
  cat: catUrl,
};

export const BATTLE_CHARACTER_ASSETS: Record<string, string> = {
  hero: battleHeroUrl,
  selene: battleSeleneUrl,
  gareth: battleGarethUrl,
};

export const ENEMY_ASSETS: Record<string, string> = {
  slime: slimeUrl,
  blue_slime: blueSlimeUrl,
  bat: batUrl,
  wolf: wolfUrl,
  goblin: goblinUrl,
  mushroom: mushroomUrl,
  spider: spiderUrl,
  skeleton: skeletonUrl,
  golem: golemUrl,
  wraith: wraithUrl,
  imp: impUrl,
  treant: treantUrl,
  crystal_golem: crystalGolemUrl,
  shadow_knight: shadowKnightUrl,
};

export const BACKGROUND_ASSETS: Record<string, string> = {
  title: titleBgUrl,
  plains: plainsBgUrl,
  forest: forestBgUrl,
  cave: caveBgUrl,
};

export const MAP_ASSETS: Record<string, string> = {
  village: villageMapUrl,
  elder_house: elderHouseMapUrl,
  selene_house: seleneHouseMapUrl,
  shop: shopMapUrl,
  inn: innMapUrl,
  plains: plainsMapUrl,
  forest: forestMapUrl,
  cave: caveMapUrl,
};

export const TILESET_URL = tilesetUrl;
export const PROMPT_URL = promptUrl;

const DIRECTION_ROWS = ['down', 'right', 'up', 'left'] as const;

const characterAnimations: AnimationAsset[] = Object.keys(CHARACTER_ASSETS).flatMap((characterId) =>
  DIRECTION_ROWS.map((direction, row) => ({
    key: `${characterId}-walk-${direction}`,
    texture: characterId,
    startFrame: row * 4,
    endFrame: row * 4 + 3,
    frameRate: 8,
  })),
);

/** 纯数据资源清单；BootScene 只负责交给通用加载器 */
export const ASSET_MANIFEST: AssetManifest = {
  images: {
    tileset: TILESET_URL,
    prompt: PROMPT_URL,
    ...Object.fromEntries(
      Object.entries(BACKGROUND_ASSETS).map(([key, url]) => [`bg-${key}`, url]),
    ),
    ...Object.fromEntries(
      Object.entries(BATTLE_CHARACTER_ASSETS).map(([key, url]) => [`battle-${key}`, url]),
    ),
    ...ENEMY_ASSETS,
  },
  spritesheets: Object.fromEntries(
    Object.entries(CHARACTER_ASSETS).map(([key, url]) => [
      key,
      { url, frameWidth: 32, frameHeight: 32 },
    ]),
  ),
  tilemaps: MAP_ASSETS,
  animations: characterAnimations,
};
