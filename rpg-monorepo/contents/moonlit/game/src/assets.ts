import type {
  AnimationAsset,
  AssetManifest,
  AtlasDefinition,
} from '@sylvie/rpg-phaser';

/**
 * 资源清单由 Vite glob 自动收集：
 * 在 assets/characters、enemies、battle、backgrounds、maps 下新增文件即可自动进入加载清单，
 * 不再需要手改 import 列表。
 */

function byBasename(
  modules: Record<string, string>,
  extension: string,
  prefix = '',
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [path, url] of Object.entries(modules)) {
    const name = path.split('/').pop()?.replace(extension, '') ?? path;
    result[`${prefix}${name}`] = url;
  }
  return result;
}

const characterModules = import.meta.glob('../assets/characters/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
const battleModules = import.meta.glob('../assets/battle/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
const enemyModules = import.meta.glob('../assets/enemies/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
const backgroundModules = import.meta.glob('../assets/backgrounds/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
const mapModules = import.meta.glob('../assets/maps/*.json', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const tilesetModules = import.meta.glob('../assets/tilesets/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
const uiModules = import.meta.glob('../assets/ui/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
const atlasImageModules = import.meta.glob('../assets/atlases/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
const atlasDataModules = import.meta.glob('../assets/atlases/*.json', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const atlasDefinitionModules = import.meta.glob('../assets/atlases/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, AtlasDefinition>;

export const CHARACTER_ASSETS = byBasename(characterModules, '.png');
export const BATTLE_CHARACTER_ASSETS = byBasename(battleModules, '.png');
export const ENEMY_ASSETS = byBasename(enemyModules, '.png');
export const BACKGROUND_ASSETS = byBasename(backgroundModules, '.png');
export const MAP_ASSETS = byBasename(mapModules, '.json');
export const TILESET_URL = tilesetModules['../assets/tilesets/main.png'] ?? '';
export const PROMPT_URL = uiModules['../assets/ui/prompt.png'] ?? '';

function atlasKey(path: string): string {
  return path.split('/').pop()?.replace(/\.(png|json)$/i, '') ?? path;
}

const ATLAS_ASSETS = Object.fromEntries(
  [...new Set([...Object.keys(atlasImageModules), ...Object.keys(atlasDataModules)])]
    .map((path) => atlasKey(path))
    .filter(
      (key) =>
        Object.entries(atlasImageModules).some(([path]) => atlasKey(path) === key) &&
        Object.entries(atlasDataModules).some(([path]) => atlasKey(path) === key),
    )
    .map((key) => {
      const imagePath = Object.keys(atlasImageModules).find(
        (path) => atlasKey(path) === key,
      );
      const dataPath = Object.keys(atlasDataModules).find(
        (path) => atlasKey(path) === key,
      );
      return [
        key,
        {
          image: imagePath ? (atlasImageModules[imagePath] ?? '') : '',
          data: dataPath ? (atlasDataModules[dataPath] ?? '') : '',
        },
      ];
    }),
);

const ATLAS_KEYS = new Set(Object.keys(ATLAS_ASSETS));

const atlasAnimations: AnimationAsset[] = Object.entries(atlasDefinitionModules).flatMap(
  ([path, definition]) => {
    const key = atlasKey(path);
    if (!ATLAS_KEYS.has(key)) {
      return [];
    }
    return Object.entries(definition.animations ?? {}).map(([name, frames]) => {
      const setting = definition.animationSettings?.[name];
      const frameRate =
        typeof setting?.frameRate === 'number' &&
        Number.isFinite(setting.frameRate) &&
        setting.frameRate > 0
          ? setting.frameRate
          : 8;
      const repeat =
        typeof setting?.repeat === 'number' &&
        Number.isInteger(setting.repeat) &&
        setting.repeat >= -1
          ? setting.repeat
          : -1;
      return {
        key: `${key}-${name}`,
        texture: key,
        frames,
        frameRate,
        repeat,
        ...(setting?.yoyo === true ? { yoyo: true } : {}),
      };
    });
  },
);

const DIRECTION_ROWS = ['down', 'right', 'up', 'left'] as const;

const characterAnimations: AnimationAsset[] = Object.keys(CHARACTER_ASSETS).flatMap(
  (characterId) =>
    DIRECTION_ROWS.map((direction, row) => ({
      key: `${characterId}-walk-${direction}`,
      texture: characterId,
      startFrame: row * 4,
      endFrame: row * 4 + 3,
      frameRate: 8,
    })),
);

/** 纯数据资源清单；由 BootScene 交给通用加载器 */
export const ASSET_MANIFEST: AssetManifest = {
  images: {
    tileset: TILESET_URL,
    prompt: PROMPT_URL,
    ...(BACKGROUND_ASSETS.title ? { 'bg-title': BACKGROUND_ASSETS.title } : {}),
  },
  spritesheets: Object.fromEntries(
    Object.entries(CHARACTER_ASSETS).map(([key, url]) => [
      key,
      { url, frameWidth: 32, frameHeight: 32 },
    ]),
  ),
  atlases: ATLAS_ASSETS,
  animations: [...characterAnimations, ...atlasAnimations],
};
