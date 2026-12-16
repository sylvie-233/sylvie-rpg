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

/** 区域事件负载：由 GridWorldController 进入区域时回调会话 */
export interface GameAreaPayload {
  area: {
    objectId: string;
    once: boolean;
    requiresFlag?: string;
    requiresWeather?: string[];
    flag?: string;
    cutsceneId?: string;
    encounterId?: string;
    text?: string;
  };
}

/** 《月影物语》地图对象负载：与通用控制器解耦 */
export interface GameWorldPayload {
  interaction: InteractionTarget;
  /** NPC 贴图；enemy:<id> 表示使用敌人图片 */
  sprite?: string;
}

const TILE = 32;

function parseWeatherList(value: string): string[] | undefined {
  const list = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return list.length > 0 ? [...new Set(list)] : undefined;
}

function readCommonEntityProps(object: RawWorldObject): {
  hideFlag?: string;
  revealFlag?: string;
  requiresWeather?: string[];
} {
  const hideFlag = getStringProperty(object, 'hideFlag') || undefined;
  const revealFlag = getStringProperty(object, 'revealFlag') || undefined;
  const requiresWeather = parseWeatherList(getStringProperty(object, 'requiresWeather'));
  return {
    ...(hideFlag ? { hideFlag } : {}),
    ...(revealFlag ? { revealFlag } : {}),
    ...(requiresWeather ? { requiresWeather } : {}),
  };
}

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
          ...(getStringProperty(object, 'hideFlag')
            ? { hideFlag: getStringProperty(object, 'hideFlag') }
            : {}),
          transition: {
            targetMap: getStringProperty(object, 'targetMap'),
            targetSpawn: getStringProperty(object, 'targetSpawn'),
            requiresFlag: getStringProperty(object, 'requiresFlag') || undefined,
            revealFlag: getStringProperty(object, 'revealFlag') || undefined,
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
          ...readCommonEntityProps(object),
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
          ...readCommonEntityProps(object),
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
      case 'gather':
      case 'breakable': {
        const itemId = getStringProperty(object, 'itemId');
        if (!itemId) break;
        const sprite = getStringProperty(object, 'sprite');
        const requiresFlag = getStringProperty(object, 'requiresFlag') || undefined;
        const requiresWeather = parseWeatherList(
          getStringProperty(object, 'requiresWeather'),
        );
        const count = Math.max(1, Math.round(getNumberProperty(object, 'count', 1)));
        const respawnMinutes = Math.max(
          0,
          Math.round(getNumberProperty(object, 'respawnMinutes', object.type === 'gather' ? 360 : 0)),
        );
        entities.push({
          id: object.name,
          tileX,
          tileY,
          solid: getBooleanProperty(object, 'solid', object.type === 'breakable'),
          ...readCommonEntityProps(object),
          ...(sprite
            ? { visual: readWorldVisual(object, { textureProperty: 'sprite' }) }
            : {}),
          payload: {
            ...(sprite ? { sprite } : {}),
            interaction: {
              kind: object.type === 'gather' ? ('gather' as const) : ('breakable' as const),
              objectId: object.name,
              name: getStringProperty(object, 'name', object.name),
              itemId,
              count,
              respawnMinutes,
              ...(requiresFlag ? { requiresFlag } : {}),
              ...(requiresWeather ? { requiresWeather } : {}),
            },
          } satisfies GameWorldPayload,
        });
        break;
      }
      case 'waystone': {
        const requiresFlag = getStringProperty(object, 'requiresFlag') || undefined;
        const sprite = getStringProperty(object, 'sprite');
        entities.push({
          id: object.name,
          tileX,
          tileY,
          solid: getBooleanProperty(object, 'solid', true),
          ...readCommonEntityProps(object),
          ...(sprite
            ? { visual: readWorldVisual(object, { textureProperty: 'sprite' }) }
            : {}),
          payload: {
            ...(sprite ? { sprite } : {}),
            interaction: {
              kind: 'waystone',
              objectId: object.name,
              name: getStringProperty(object, 'name', '传送石'),
              ...(requiresFlag ? { requiresFlag } : {}),
            },
          } satisfies GameWorldPayload,
        });
        break;
      }
      case 'secret': {
        const sprite = getStringProperty(object, 'sprite');
        const requiresFlag = getStringProperty(object, 'requiresFlag') || undefined;
        const requiresWeather = parseWeatherList(
          getStringProperty(object, 'requiresWeather'),
        );
        const itemId = getStringProperty(object, 'itemId') || undefined;
        entities.push({
          id: object.name,
          tileX,
          tileY,
          ...readCommonEntityProps(object),
          ...(sprite
            ? { visual: readWorldVisual(object, { textureProperty: 'sprite' }) }
            : {}),
          payload: {
            ...(sprite ? { sprite } : {}),
            interaction: {
              kind: 'secret',
              objectId: object.name,
              name: getStringProperty(object, 'name', '隐藏之处'),
              text: getStringProperty(object, 'text'),
              flag: getStringProperty(object, 'flag') || undefined,
              itemId,
              count: Math.max(1, Math.round(getNumberProperty(object, 'count', 1))),
              ...(requiresFlag ? { requiresFlag } : {}),
              ...(requiresWeather ? { requiresWeather } : {}),
            },
          } satisfies GameWorldPayload,
        });
        break;
      }
      case 'area_trigger': {
        const requiresFlag = getStringProperty(object, 'requiresFlag') || undefined;
        const requiresWeather = parseWeatherList(
          getStringProperty(object, 'requiresWeather'),
        );
        entities.push({
          id: object.name,
          tileX,
          tileY,
          width,
          height,
          areaTrigger: true,
          ...readCommonEntityProps(object),
          payload: {
            area: {
              objectId: object.name,
              once: getBooleanProperty(object, 'once', true),
              requiresFlag,
              requiresWeather,
              flag: getStringProperty(object, 'flag') || undefined,
              cutsceneId: getStringProperty(object, 'cutsceneId') || undefined,
              encounterId: getStringProperty(object, 'encounterId') || undefined,
              text: getStringProperty(object, 'text') || undefined,
            },
          },
          ...(getStringProperty(object, 'revealFlag')
            ? { revealFlag: getStringProperty(object, 'revealFlag') }
            : {}),
        });
        break;
      }
      case 'field_enemy': {
        const encounterId = getStringProperty(object, 'encounterId');
        if (!encounterId) break;
        const sprite = getStringProperty(object, 'sprite');
        const patrol = parsePatrolRoute(getStringProperty(object, 'patrol'));
        const wanderRadius = Math.max(0, getNumberProperty(object, 'wanderRadius', 0));
        const stepMs = Math.max(60, getNumberProperty(object, 'stepMs', 240));
        const pauseMs = Math.max(0, getNumberProperty(object, 'pauseMs', 700));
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
        const hostile = {
          objectId: object.name,
          encounterId,
          sightRadius: Math.max(1, Math.round(getNumberProperty(object, 'sightRadius', 4))),
          chaseRadius: Math.max(1, Math.round(getNumberProperty(object, 'chaseRadius', 6))),
          stepMs,
          respawnMinutes: Math.max(
            0,
            Math.round(getNumberProperty(object, 'respawnMinutes', 60)),
          ),
        };
        entities.push({
          id: object.name,
          tileX,
          tileY,
          solid: false,
          ...readCommonEntityProps(object),
          ...(movement ? { movement } : {}),
          hostile,
          ...(sprite && !sprite.startsWith('enemy:')
            ? { visual: readWorldVisual(object, { textureProperty: 'sprite' }) }
            : {}),
          payload: {
            ...(sprite ? { sprite } : {}),
          },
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
