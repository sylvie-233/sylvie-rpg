import type Phaser from 'phaser';

export interface SpritesheetAsset {
  url: string;
  frameWidth: number;
  frameHeight: number;
  margin?: number;
  spacing?: number;
}

export interface AnimationAsset {
  key: string;
  texture: string;
  startFrame: number;
  endFrame: number;
  frameRate?: number;
  repeat?: number;
}

export interface AssetManifest {
  images?: Record<string, string>;
  spritesheets?: Record<string, SpritesheetAsset>;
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
  for (const [key, url] of Object.entries(manifest.tilemaps ?? {})) {
    scene.load.tilemapTiledJSON(key, url);
  }
}

export function registerManifestAnimations(
  scene: Phaser.Scene,
  animations: AnimationAsset[] | undefined,
): void {
  for (const animation of animations ?? []) {
    if (scene.anims.exists(animation.key)) {
      continue;
    }
    scene.anims.create({
      key: animation.key,
      frames: scene.anims.generateFrameNumbers(animation.texture, {
        start: animation.startFrame,
        end: animation.endFrame,
      }),
      frameRate: animation.frameRate ?? 8,
      repeat: animation.repeat ?? -1,
    });
  }
}
