import type Phaser from 'phaser';

import type { InteractionTarget } from '@sylvie/types';
import {
  getBooleanProperty,
  getNumberProperty,
  getStringProperty,
  objectTile,
} from '@sylvie/rpg-phaser';
import type {
  ParsedWorld,
  RawWorldObject,
  WorldEntity,
} from '@sylvie/rpg-phaser';

/** 《月影物语》地图对象负载：与通用控制器解耦 */
export interface GameWorldPayload {
  interaction: InteractionTarget;
  /** NPC 贴图；enemy:<id> 表示使用敌人图片 */
  sprite?: string;
  /** 图集动画 key；提供时使用 atlas 首帧并循环播放 */
  animation?: string;
  /** 贴图缩放，用于比 32px 常规 NPC 更大的图集角色 */
  scale?: number;
}

const TILE = 32;

/**
 * 把 Tiled 对象层解释为本作实体。
 * 换成其它 RPG 时，只需要写一份新的 parseObjects，而不是重写移动/碰撞/交互。
 */
export function parseGameWorldObjects(objects: RawWorldObject[]): ParsedWorld {
  const spawns: ParsedWorld['spawns'] = [];
  const entities: WorldEntity[] = [];

  for (const object of objects) {
    const { tileX, tileY, width, height } = objectTile(object, TILE);
    switch (object.type) {
      case 'spawn':
        spawns.push({ name: object.name, x: tileX, y: tileY });
        break;
      case 'transition':
        entities.push({
          id: object.name,
          tileX,
          tileY,
          width,
          height,
          transition: {
            targetMap: getStringProperty(object, 'targetMap'),
            targetSpawn: getStringProperty(object, 'targetSpawn'),
            requiresFlag: getStringProperty(object, 'requiresFlag') || undefined,
            blockedText: getStringProperty(object, 'blockedText') || undefined,
          },
        });
        break;
      case 'npc': {
        const animation = getStringProperty(object, 'animation');
        const scale = getNumberProperty(object, 'scale', 1);
        entities.push({
          id: object.name,
          tileX,
          tileY,
          solid: getBooleanProperty(object, 'solid', true),
          hideFlag: getStringProperty(object, 'hideFlag') || undefined,
          payload: {
            sprite: getStringProperty(object, 'sprite', 'villager'),
            ...(animation ? { animation } : {}),
            ...(scale > 0 && scale !== 1 ? { scale } : {}),
            interaction: {
              kind: 'npc',
              objectId: object.name,
              name: getStringProperty(object, 'name', object.name),
              dialogueId: getStringProperty(object, 'dialogue'),
            },
          } satisfies GameWorldPayload,
        });
        break;
      }
      case 'chest': {
        const itemId = getStringProperty(object, 'itemId');
        if (!itemId) {
          break;
        }
        entities.push({
          id: object.name,
          tileX,
          tileY,
          payload: {
            interaction: {
              kind: 'chest',
              objectId: object.name,
              itemId,
              count: Math.max(1, Math.round(getNumberProperty(object, 'count', 1))),
            },
          } satisfies GameWorldPayload,
        });
        break;
      }
      case 'sign':
        entities.push({
          id: object.name,
          tileX,
          tileY,
          payload: {
            interaction: {
              kind: 'sign',
              objectId: object.name,
              text: getStringProperty(object, 'text'),
            },
          } satisfies GameWorldPayload,
        });
        break;
      case 'savepoint':
        entities.push({
          id: object.name,
          tileX,
          tileY,
          payload: {
            interaction: { kind: 'savepoint', objectId: object.name },
          } satisfies GameWorldPayload,
        });
        break;
      case 'spring':
        entities.push({
          id: object.name,
          tileX,
          tileY,
          payload: {
            interaction: { kind: 'spring', objectId: object.name },
          } satisfies GameWorldPayload,
        });
        break;
      default:
        break;
    }
  }

  return { spawns, entities };
}

/** 实体贴图工厂：只负责“长什么样”，行为交给 GridWorldController + hooks */
export function createGameEntitySprite(
  scene: Phaser.Scene,
  entity: WorldEntity,
  x: number,
  y: number,
): Phaser.GameObjects.GameObject | null {
  const payload = entity.payload as GameWorldPayload | undefined;
  const spriteName = payload?.sprite;
  if (!spriteName) {
    return null;
  }
  if (spriteName.startsWith('enemy:')) {
    const texture = spriteName.slice('enemy:'.length);
    if (!scene.textures.exists(texture)) {
      return null;
    }
    const image = scene.add.image(x, y, texture).setDisplaySize(52, 52).setDepth(100 + y);
    scene.tweens.add({
      targets: image,
      y: y - 3,
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    return image;
  }
  const hasTexture = scene.textures.exists(spriteName);
  const key = hasTexture ? spriteName : 'villager';
  const animation = payload?.animation;
  if (hasTexture && animation && scene.anims.exists(animation)) {
    const firstFrame = scene.textures.get(key).getFrameNames()[0] ?? 0;
    const sprite = scene.add.sprite(x, y, key, firstFrame).setDepth(100 + y);
    const scale = payload?.scale;
    if (scale !== undefined && Number.isFinite(scale) && scale > 0) {
      sprite.setScale(scale);
    }
    sprite.play(animation);
    return sprite;
  }
  return scene.add.sprite(x, y, key, 0).setDepth(100 + y);
}
