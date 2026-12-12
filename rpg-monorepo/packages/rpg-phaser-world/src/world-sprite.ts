import type Phaser from 'phaser';

import type { RawWorldObject, WorldEntity } from './grid-world';
import { getObjectProperty, getStringProperty } from './object-properties';

/** 精灵缩放/显示尺寸/原点，可复用于地图实体与玩家角色 */
export interface WorldSpriteSizing {
  /** 直接缩放；优先于 displayWidth / displayHeight */
  scale?: number;
  /** 目标显示宽度（像素） */
  displayWidth?: number;
  /** 目标显示高度（像素） */
  displayHeight?: number;
  originX?: number;
  originY?: number;
}

/** 地图实体的贴图描述；外部大图角色可只给 displayHeight 让引擎等比缩放 */
export interface WorldVisual extends WorldSpriteSizing {
  texture: string;
  /** 指定帧名或数字帧；缺省使用动画首帧，否则使用 0 */
  frame?: string | number;
  /** 图集动画 key */
  animation?: string;
  offsetX?: number;
  offsetY?: number;
  depth?: number;
}

export interface ReadWorldVisualOptions {
  /** Tiled 属性名，默认 `texture`；本作 NPC 使用 `sprite` */
  textureProperty?: string;
}

function optionalNumber(object: RawWorldObject, name: string): number | undefined {
  const value = getObjectProperty(object, name);
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function positiveNumber(object: RawWorldObject, name: string): number | undefined {
  const value = optionalNumber(object, name);
  return value !== undefined && value > 0 ? value : undefined;
}

function readFrame(object: RawWorldObject): string | number | undefined {
  const value = getObjectProperty(object, 'frame');
  if (typeof value === 'string') {
    const frame = value.trim();
    return frame || undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return optionalNumber(object, 'frameNumber');
}

/**
 * 从 Tiled 对象属性读取通用贴图描述。
 * 支持 texture / sprite、animation、frame、scale、displayWidth/Height、
 * originX/Y、offsetX/Y、depth。
 */
export function readWorldVisual(
  object: RawWorldObject,
  options: ReadWorldVisualOptions = {},
): WorldVisual | undefined {
  const texture = getStringProperty(object, options.textureProperty ?? 'texture');
  if (!texture) {
    return undefined;
  }
  const frame = readFrame(object);
  const animation = getStringProperty(object, 'animation');
  const scale = positiveNumber(object, 'scale');
  const displayWidth = positiveNumber(object, 'displayWidth');
  const displayHeight = positiveNumber(object, 'displayHeight');
  const originX = optionalNumber(object, 'originX');
  const originY = optionalNumber(object, 'originY');
  const offsetX = optionalNumber(object, 'offsetX');
  const offsetY = optionalNumber(object, 'offsetY');
  const depth = optionalNumber(object, 'depth');
  return {
    texture,
    ...(frame !== undefined ? { frame } : {}),
    ...(animation ? { animation } : {}),
    ...(scale !== undefined ? { scale } : {}),
    ...(displayWidth !== undefined ? { displayWidth } : {}),
    ...(displayHeight !== undefined ? { displayHeight } : {}),
    ...(originX !== undefined ? { originX } : {}),
    ...(originY !== undefined ? { originY } : {}),
    ...(offsetX !== undefined ? { offsetX } : {}),
    ...(offsetY !== undefined ? { offsetY } : {}),
    ...(depth !== undefined ? { depth } : {}),
  };
}

/** 应用缩放/显示尺寸；displayHeight 会保持原始宽高比 */
export function applyWorldSpriteSizing(
  sprite: Phaser.GameObjects.Sprite,
  sizing: WorldSpriteSizing | undefined,
): void {
  if (!sizing) {
    return;
  }
  if (sizing.scale !== undefined && sizing.scale > 0) {
    sprite.setScale(sizing.scale);
    return;
  }
  const { displayWidth, displayHeight } = sizing;
  if (displayWidth !== undefined && displayHeight !== undefined) {
    sprite.setDisplaySize(displayWidth, displayHeight);
  } else if (displayHeight !== undefined) {
    sprite.setScale(displayHeight / Math.max(1, sprite.height));
  } else if (displayWidth !== undefined) {
    sprite.setScale(displayWidth / Math.max(1, sprite.width));
  }
}

/** 默认实体贴图工厂；游戏可继续用 createEntitySprite 覆盖特殊实体 */
export function createWorldEntitySprite(
  scene: Phaser.Scene,
  entity: WorldEntity,
  x: number,
  y: number,
): Phaser.GameObjects.GameObject | null {
  const visual = entity.visual;
  if (!visual || !scene.textures.exists(visual.texture)) {
    return null;
  }
  const animation = visual.animation;
  const playAnimation = Boolean(animation && scene.anims.exists(animation));
  const frames = scene.textures.get(visual.texture).getFrameNames();
  const frame = visual.frame ?? (playAnimation ? frames[0] ?? 0 : 0);
  const sprite = scene.add
    .sprite(
      x + (visual.offsetX ?? 0),
      y + (visual.offsetY ?? 0),
      visual.texture,
      frame,
    )
    .setDepth(visual.depth ?? 100 + y);

  if (visual.originX !== undefined || visual.originY !== undefined) {
    sprite.setOrigin(visual.originX ?? 0.5, visual.originY ?? 0.5);
  }
  applyWorldSpriteSizing(sprite, visual);
  if (playAnimation && animation) {
    sprite.play(animation);
  }
  return sprite;
}
