import type Phaser from 'phaser';

import type { InteractionTarget } from '@sylvie/types';
import {
  parseActiveHours,
  parseNpcSchedule,
  parsePatrolRoute,
} from '@sylvie/rpg-world';
import {
  createWorldEntitySprite,
  getBooleanProperty,
  getNumberProperty,
  getStringProperty,
  objectTile,
  readWorldVisual,
} from '@sylvie/rpg-phaser-world';
import type {
  ParsedWorld,
  RawWorldObject,
  WorldEntity,
  WorldEntityMovement,
} from '@sylvie/rpg-phaser-world';

/** 《月影物语》地图对象负载：与通用控制器解耦 */
export interface GameWorldPayload {
  interaction: InteractionTarget;
  /** NPC 贴图；enemy:<id> 表示使用敌人图片 */
  sprite?: string;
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
        const sprite = getStringProperty(object, 'sprite', 'villager');
        const patrol = parsePatrolRoute(getStringProperty(object, 'patrol'));
        const wanderRadius = Math.max(0, getNumberProperty(object, 'wanderRadius', 0));
        const stepMs = Math.max(60, getNumberProperty(object, 'stepMs', 220));
        const pauseMs = Math.max(0, getNumberProperty(object, 'pauseMs', 600));
        let movement: WorldEntityMovement | undefined;
        if (patrol.length > 0) {
          movement = { kind: 'patrol', patrol, stepMs, pauseMs };
        } else if (wanderRadius > 0) {
          movement = {
            kind: 'wander',
            radius: Math.min(20, Math.round(wanderRadius)),
            stepMs,
            pauseMs,
          };
        }
        const parsedHours = parseActiveHours(getStringProperty(object, 'activeHours'));
        const activeHours =
          parsedHours.valid && !parsedHours.always ? parsedHours.ranges : undefined;
        entities.push({
          id: object.name,
          tileX,
          tileY,
          solid: getBooleanProperty(object, 'solid', true),
          hideFlag: getStringProperty(object, 'hideFlag') || undefined,
          visiblePhases: parseNpcSchedule(getStringProperty(object, 'schedule')) ?? undefined,
          ...(activeHours ? { activeHours } : {}),
          ...(movement ? { movement } : {}),
          visual: sprite.startsWith('enemy:')
            ? undefined
            : readWorldVisual(object, { textureProperty: 'sprite' }),
          payload: {
            sprite,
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
      case 'minigame': {
        const minigameId = getStringProperty(object, 'minigameId');
        if (!minigameId) {
          break;
        }
        const sprite = getStringProperty(object, 'sprite');
        entities.push({
          id: object.name,
          tileX,
          tileY,
          solid: getBooleanProperty(object, 'solid', true),
          hideFlag: getStringProperty(object, 'hideFlag') || undefined,
          ...(sprite
            ? { visual: readWorldVisual(object, { textureProperty: 'sprite' }) }
            : {}),
          payload: {
            ...(sprite ? { sprite } : {}),
            interaction: {
              kind: 'minigame',
              objectId: object.name,
              minigameId,
              name: getStringProperty(object, 'name', object.name),
            },
          } satisfies GameWorldPayload,
        });
        break;
      }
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
  return createWorldEntitySprite(scene, entity, x, y);
}
