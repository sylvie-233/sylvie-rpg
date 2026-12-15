import type { RpgContentPack } from '@sylvie/types';

export type ContentAssetKind =
  | 'icon'
  | 'portrait'
  | 'character-sprite'
  | 'enemy-sprite'
  | 'background'
  | 'map';

export type PlaceholderAssetKind = Exclude<ContentAssetKind, 'map'>;

export interface ContentAssetRef {
  kind: ContentAssetKind;
  name: string;
  /** 相对 `contents/` 根目录的路径 */
  path: string;
  width?: number;
  height?: number;
  /** 引用该资源的内容路径，如 `items.herb.icon` */
  sources: string[];
}

interface AssetKindConfig {
  dir: string;
  extension: 'png' | 'json';
  width?: number;
  height?: number;
}

export const CONTENT_ASSET_KINDS: readonly ContentAssetKind[] = [
  'icon',
  'portrait',
  'character-sprite',
  'enemy-sprite',
  'background',
  'map',
];

export const CONTENT_ASSET_CONFIG: Record<ContentAssetKind, AssetKindConfig> = {
  icon: { dir: 'moonlit/ui/assets/icons', extension: 'png', width: 32, height: 32 },
  portrait: { dir: 'moonlit/ui/assets/portraits', extension: 'png', width: 64, height: 64 },
  'character-sprite': {
    dir: 'moonlit/game/assets/characters',
    extension: 'png',
    width: 128,
    height: 128,
  },
  'enemy-sprite': {
    dir: 'moonlit/game/assets/enemies',
    extension: 'png',
    width: 128,
    height: 128,
  },
  background: {
    dir: 'moonlit/game/assets/backgrounds',
    extension: 'png',
    width: 960,
    height: 540,
  },
  map: { dir: 'moonlit/game/assets/maps', extension: 'json' },
};

export const PLACEHOLDER_ASSET_KINDS: readonly PlaceholderAssetKind[] = [
  'icon',
  'portrait',
  'character-sprite',
  'enemy-sprite',
  'background',
];

export function isPlaceholderAsset(kind: ContentAssetKind): kind is PlaceholderAssetKind {
  return kind !== 'map';
}

export function contentAssetPath(
  kind: ContentAssetKind,
  name: string,
  game = 'moonlit',
): string {
  const config = CONTENT_ASSET_CONFIG[kind];
  const dir = config.dir.replace(/^moonlit\//, `${game}/`);
  return `${dir}/${name}.${config.extension}`;
}

export function contentAssetSize(
  kind: PlaceholderAssetKind,
): { width: number; height: number } | null {
  const config = CONTENT_ASSET_CONFIG[kind];
  return config.width && config.height
    ? { width: config.width, height: config.height }
    : null;
}

/**
 * 从内容包收集全部预期资源，并按「类型 + 名称」去重。
 * 不访问文件系统：CLI、编辑器和测试可共享同一份清单。
 */
export function collectContentAssets(
  content: RpgContentPack,
  options: { game?: string } = {},
): ContentAssetRef[] {
  const game = options.game ?? 'moonlit';
  const assets = new Map<string, ContentAssetRef>();
  const add = (kind: ContentAssetKind, name: string | null | undefined, source: string): void => {
    const value = name?.trim();
    if (!value) {
      return;
    }
    const key = `${kind}:${value}`;
    const existing = assets.get(key);
    if (existing) {
      if (!existing.sources.includes(source)) {
        existing.sources.push(source);
      }
      return;
    }
    const config = CONTENT_ASSET_CONFIG[kind];
    assets.set(key, {
      kind,
      name: value,
      path: contentAssetPath(kind, value, game),
      ...(config.width && config.height
        ? { width: config.width, height: config.height }
        : {}),
      sources: [source],
    });
  };

  for (const [id, item] of Object.entries(content.items)) {
    add('icon', item.icon, `items.${id}.icon`);
  }
  for (const [id, skill] of Object.entries(content.skills)) {
    add('icon', skill.icon, `skills.${id}.icon`);
  }
  for (const [id, status] of Object.entries(content.statusEffects ?? {})) {
    add('icon', status.icon, `statusEffects.${id}.icon`);
  }
  for (const [id, weather] of Object.entries(content.rules.weather?.weathers ?? {})) {
    add('icon', weather.icon, `rules.weather.weathers.${id}.icon`);
  }
  for (const [characterId, tree] of Object.entries(content.skillTrees ?? {})) {
    for (const [nodeId, node] of Object.entries(tree.nodes)) {
      add('icon', node.icon, `skillTrees.${characterId}.nodes.${nodeId}.icon`);
    }
  }

  for (const [id, character] of Object.entries(content.characters)) {
    add('portrait', character.portrait, `characters.${id}.portrait`);
    add('character-sprite', character.sprite, `characters.${id}.sprite`);
  }
  for (const [id, dialogue] of Object.entries(content.dialogues)) {
    add('portrait', dialogue.portrait, `dialogues.${id}.portrait`);
    for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
      add('portrait', node.portrait, `dialogues.${id}.nodes.${nodeId}.portrait`);
    }
  }

  for (const [id, enemy] of Object.entries(content.enemies)) {
    add('enemy-sprite', enemy.sprite, `enemies.${id}.sprite`);
  }
  for (const achievement of content.achievements) {
    if (achievement.icon) {
      add('icon', achievement.icon, `achievements.${achievement.id}.icon`);
    }
  }
  for (const [id, encounter] of Object.entries(content.encounters)) {
    add('background', encounter.background, `encounters.${id}.background`);
  }
  for (const id of Object.keys(content.maps)) {
    add('map', id, `maps.${id}`);
  }

  const kindOrder = new Map(CONTENT_ASSET_KINDS.map((kind, index) => [kind, index]));
  return [...assets.values()].sort((left, right) => {
    const kindDelta = (kindOrder.get(left.kind) ?? 0) - (kindOrder.get(right.kind) ?? 0);
    return kindDelta !== 0 ? kindDelta : left.name.localeCompare(right.name);
  });
}
