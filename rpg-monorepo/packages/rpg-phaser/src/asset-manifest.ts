import type Phaser from 'phaser';

export interface SpritesheetAsset {
  url: string;
  frameWidth: number;
  frameHeight: number;
  margin?: number;
  spacing?: number;
}

export interface AtlasAsset {
  image: string;
  data: string;
}

/** 图集内单个动画的可选播放参数；缺省按 frameRate 8、repeat -1、yoyo false。 */
export interface AtlasAnimationSetting {
  frameRate?: number;
  repeat?: number;
  yoyo?: boolean;
}

/** TexturePacker JSON Hash 的最小子集；额外字段由编辑器保留。 */
export interface AtlasDefinition {
  frames?: Record<string, unknown>;
  animations?: Record<string, string[]>;
  animationSettings?: Record<string, AtlasAnimationSetting>;
  meta?: {
    image?: string;
    size?: { w: number; h: number };
    [key: string]: unknown;
  };
}

export interface AnimationAsset {
  key: string;
  texture: string;
  startFrame?: number;
  endFrame?: number;
  /** TexturePacker atlas 的帧名；提供时优先于 startFrame/endFrame */
  frames?: string[];
  frameRate?: number;
  repeat?: number;
  /** 是否往返播放（Phaser AnimationConfig.yoyo） */
  yoyo?: boolean;
}

export interface AssetManifest {
  images?: Record<string, string>;
  spritesheets?: Record<string, SpritesheetAsset>;
  atlases?: Record<string, AtlasAsset>;
  tilemaps?: Record<string, string>;
  animations?: AnimationAsset[];
}

/**
 * 按清单加载资源；游戏只需要维护一份纯数据 manifest。
 * 适用于任何 Phaser 项目，不依赖本作的具体贴图/地图。
 */
export function loadAssetManifest(scene: Phaser.Scene, manifest: AssetManifest): void {
  for (const [key, url] of Object.entries(manifest.images ?? {})) {
    scene.load.image(key, url);
  }
  for (const [key, asset] of Object.entries(manifest.spritesheets ?? {})) {
    scene.load.spritesheet(key, asset.url, {
      frameWidth: asset.frameWidth,
      frameHeight: asset.frameHeight,
      margin: asset.margin ?? 0,
      spacing: asset.spacing ?? 0,
    });
  }
  for (const [key, asset] of Object.entries(manifest.atlases ?? {})) {
    scene.load.atlas(key, asset.image, asset.data);
  }
  for (const [key, url] of Object.entries(manifest.tilemaps ?? {})) {
    scene.load.tilemapTiledJSON(key, url);
  }
}

function safeFrameRate(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 8;
}

function safeRepeat(value: number | undefined): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= -1 ? value : -1;
}

export function registerManifestAnimations(
  scene: Phaser.Scene,
  animations: AnimationAsset[] | undefined,
): void {
  for (const animation of animations ?? []) {
    if (scene.anims.exists(animation.key)) {
      continue;
    }
    const frames = animation.frames
      ? animation.frames.map((frame) => ({ key: animation.texture, frame }))
      : scene.anims.generateFrameNumbers(animation.texture, {
          start: animation.startFrame ?? 0,
          end: animation.endFrame ?? animation.startFrame ?? 0,
        });
    scene.anims.create({
      key: animation.key,
      frames,
      frameRate: safeFrameRate(animation.frameRate),
      repeat: safeRepeat(animation.repeat),
      yoyo: animation.yoyo === true,
    });
  }
}
