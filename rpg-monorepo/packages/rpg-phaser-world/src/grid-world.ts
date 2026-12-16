import Phaser from 'phaser';

import { InputBindings } from '@sylvie/rpg-input';
import {
  findGridPath,
  findRandomWalkableNear,
  hasLineOfSight,
  isWithinActiveHours,
} from '@sylvie/rpg-world';
import type { ActiveHoursRange, GridPoint } from '@sylvie/rpg-world';
import type { DayPhase, Direction } from '@sylvie/types';

import {
  consumeAction,
  createActionKeyMap,
  isActionDown,
  isActionJustDown,
} from './action-keys';
import type { ActionKeyMap } from './action-keys';
import { applyWorldSpriteSizing, createWorldEntitySprite } from './world-sprite';
import type { WorldSpriteSizing, WorldVisual } from './world-sprite';

export interface RawWorldProperty {
  name: string;
  value: unknown;
}

export interface RawWorldObject {
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  properties?: RawWorldProperty[];
}

export interface WorldSpawn {
  name: string;
  x: number;
  y: number;
}

export interface WorldTransition {
  targetMap: string;
  targetSpawn: string;
  requiresFlag?: string;
  /** 仅在旗帜为 true 后此传送区域才生效（用于隐藏通路） */
  revealFlag?: string;
  blockedText?: string;
}

export interface WorldEntityMovement {
  /** patrol 沿路点循环巡逻；wander 在出生点半径内随机游荡 */
  kind: 'patrol' | 'wander';
  /** patrol 路点（绝对格坐标） */
  patrol?: GridPoint[];
  /** wander 半径（曼哈顿距离，默认 2） */
  radius?: number;
  /** 每格移动耗时（毫秒，默认 220） */
  stepMs?: number;
  /** 到达/驻足停留时间（毫秒） */
  pauseMs?: number;
}

/** 地图实体：传送门带 transition，其余实体通过 payload 交给游戏解释 */
export interface WorldHostileConfig {
  objectId: string;
  encounterId: string;
  /** 视野半径（切比雪夫距离，格） */
  sightRadius: number;
  /** 追击半径（格）；超过后返回出生点 */
  chaseRadius: number;
  /** 追击/返回每格移动耗时 */
  stepMs: number;
  /** 击败后的刷新分钟数 */
  respawnMinutes: number;
}

export interface WorldEntity {
  id: string;
  tileX: number;
  tileY: number;
  width?: number;
  height?: number;
  solid?: boolean;
  hideFlag?: string;
  /** 仅在指定昼夜阶段出现；缺省始终可见 */
  visiblePhases?: DayPhase[];
  /** 仅在指定营业/出现时间窗口内可见；空/缺省表示全天 */
  activeHours?: ActiveHoursRange[];
  /** 满足旗帜后才显现（与 hideFlag 相反） */
  revealFlag?: string;
  /** 仅在这些天气 id 中可见/可交互；空/缺省表示不限天气 */
  requiresWeather?: string[];
  /** 区域触发对象：玩家进入矩形区域时回调，不作为普通可交互物 */
  areaTrigger?: boolean;
  /** 明雷敌人配置：视野/追击/击败刷新，不参与普通交互 */
  hostile?: WorldHostileConfig;
  /** 可移动 NPC/实体行为；缺省为固定站位 */
  movement?: WorldEntityMovement;
  payload?: unknown;
  transition?: WorldTransition;
  /** 通用贴图描述；未提供 createEntitySprite 时由框架默认工厂创建 */
  visual?: WorldVisual;
}

export interface ParsedWorld {
  spawns: WorldSpawn[];
  entities: WorldEntity[];
}

export interface GridWorldEntry {
  mapKey: string;
  spawn?: string;
  position: { x: number; y: number; facing: Direction };
}

export interface GridWorldHooks {
  getMode(): string;
  hasFlag(flag: string): boolean;
  /** 当前昼夜阶段；未提供时忽略昼夜日程 */
  getDayPhase?(): DayPhase;
  /** 当前当天分钟数（0–1439）；用于 NPC/商店营业时间 */
  getMinuteOfDay?(): number;
  /** 当前天气 id；用于 requiresWeather 条件对象 */
  getWeatherId?(): string | undefined;
  /** 返回 false 时暂时隐藏对象（如采集冷却/明雷重生等待）；缺省始终活跃 */
  isEntityActive?(entity: WorldEntity): boolean;
  /** 玩家进入区域触发对象时回调（由会话检查旗标/天气/一次性） */
  onAreaTrigger?(entity: WorldEntity): void;
  /** 明雷敌人接触玩家时触发战斗；ambush 为 party（玩家先制）/ enemy（敌方偷袭） */
  onFieldBattle?(entity: WorldEntity, ambush: 'party' | 'enemy'): void;
  onPosition(x: number, y: number, facing: Direction): void;
  onInteract(entity: WorldEntity): void;
  onMenu(): void;
  onTravel(targetMap: string, targetSpawn: string): void;
  onBlocked(text: string): void;
  tryEncounter(mapKey: string): void;
  onMapEntered(): void;
}

export interface GridWorldConfig {
  tilesetKey: string;
  tilesetName?: string;
  playerTexture: string;
  playerAnimationPrefix: string;
  promptTexture: string;
  tileSize?: number;
  directionRows?: Record<Direction, number>;
  framesPerDirection?: number;
  /**
   * 各方向的静止帧。使用 TexturePacker atlas 时帧名是字符串，
   * 需显式提供（例如 `hero-walk-down-0`）；留空则按行列计算数字帧。
   */
  playerIdleFrames?: Partial<Record<Direction, string | number>>;
  /** 玩家大图的缩放/显示尺寸/原点；行走图尺寸不一定是 32px */
  playerSizing?: WorldSpriteSizing;
  walkDuration?: number;
  encounterGraceSteps?: number;
  fadeDuration?: number;
  backgroundColor?: number;
  layers?: {
    ground?: string;
    decor?: string;
    collision?: string;
    objects?: string;
  };
  /** 可注入按键绑定；缺省使用 @sylvie/rpg-input 的默认 RPG 绑定 */
  inputBindings?: InputBindings;
  /** 战斗返回地图后明雷敌人的短暂仇恨冷却（毫秒，默认 1600） */
  fieldAggroGraceMs?: number;
  parseObjects: (objects: RawWorldObject[]) => ParsedWorld;
  createEntitySprite?: (
    scene: Phaser.Scene,
    entity: WorldEntity,
    x: number,
    y: number,
  ) => Phaser.GameObjects.GameObject | null;
}

interface SpriteTransformable extends Phaser.GameObjects.GameObject {
  setVisible?(value: boolean): unknown;
  setPosition?(x: number, y: number): unknown;
  setDepth?(value: number): unknown;
  setFlipX?(value: boolean): unknown;
}

interface EntityRuntime {
  entity: WorldEntity;
  sprite: SpriteTransformable | null;
  tileX: number;
  tileY: number;
  key: string;
  registered: boolean;
  visible: boolean;
  removed: boolean;
  busyMoving: boolean;
  path: GridPoint[];
  patrolIndex: number;
  pauseUntil: number;
  origin: GridPoint;
  rngState: number;
  hostileMode: 'idle' | 'chase' | 'return';
  hostileLastPlayerX: number | null;
  hostileLastPlayerY: number | null;
}

interface ActiveTransition {
  entity: WorldEntity;
  x: number;
  y: number;
  width: number;
  height: number;
  transition: WorldTransition;
}

interface ActiveAreaTrigger {
  entity: WorldEntity;
  x: number;
  y: number;
  width: number;
  height: number;
  inside: boolean;
}

const DEFAULT_DIRECTION_ROWS: Record<Direction, number> = {
  down: 0,
  right: 1,
  up: 2,
  left: 3,
};

const DELTAS: Record<Direction, { x: number; y: number }> = {
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

/**
 * 通用网格世界控制器。
 *
 * 负责：Tiled 图层、碰撞、出生点、传送门、实体放置、四方向补间移动、
 * 面向交互、交互提示、条件门、随机遇敌与相机跟随。
 * 具体实体如何解析、长什么贴图、交互后做什么，全部通过配置与 hooks 注入。
 */
export class GridWorldController {
  private readonly tileSize: number;
  private readonly directionRows: Record<Direction, number>;
  private readonly framesPerDirection: number;
  private readonly walkDuration: number;
  private readonly encounterGraceSteps: number;
  private readonly fadeDuration: number;
  private readonly layers: Required<NonNullable<GridWorldConfig['layers']>>;

  private map!: Phaser.Tilemaps.Tilemap;
  private collisionLayer!: Phaser.Tilemaps.TilemapLayer;
  private player!: Phaser.GameObjects.Sprite;
  private prompt!: Phaser.GameObjects.Image;
  private inputBindings!: InputBindings;
  private actionKeys!: ActionKeyMap;

  private offsetX = 0;
  private offsetY = 0;
  private playerTileX = 0;
  private playerTileY = 0;
  private facing: Direction = 'down';
  private moving = false;
  private transitioning = false;
  private steps = 0;
  private lastMode = 'explore';
  private inputLockUntil = 0;
  private mapKey = '';
  private aggroGraceUntil = 0;

  private readonly blocked = new Set<string>();
  private readonly reservedKeys = new Set<string>();
  private readonly interactables = new Map<string, WorldEntity>();
  private readonly transitions: ActiveTransition[] = [];
  private readonly areaTriggers: ActiveAreaTrigger[] = [];
  private readonly spawns = new Map<string, WorldSpawn>();
  private readonly entityRuntimes: EntityRuntime[] = [];
  private pointerHandler: ((pointer: Phaser.Input.Pointer) => void) | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly hooks: GridWorldHooks,
    private readonly config: GridWorldConfig,
  ) {
    this.tileSize = config.tileSize ?? 32;
    this.directionRows = config.directionRows ?? DEFAULT_DIRECTION_ROWS;
    this.framesPerDirection = config.framesPerDirection ?? 4;
    this.walkDuration = config.walkDuration ?? 150;
    this.encounterGraceSteps = config.encounterGraceSteps ?? 2;
    this.fadeDuration = config.fadeDuration ?? 180;
    this.layers = {
      ground: config.layers?.ground ?? 'ground',
      decor: config.layers?.decor ?? 'decor',
      collision: config.layers?.collision ?? 'collision',
      objects: config.layers?.objects ?? 'objects',
    };
  }

  create(entry: GridWorldEntry): void {
    this.blocked.clear();
    this.reservedKeys.clear();
    this.interactables.clear();
    this.transitions.length = 0;
    this.areaTriggers.length = 0;
    this.spawns.clear();
    this.entityRuntimes.length = 0;
    this.moving = false;
    this.transitioning = false;
    this.steps = 0;
    this.mapKey = entry.mapKey;
    this.aggroGraceUntil =
      this.scene.time.now + Math.max(0, this.config.fieldAggroGraceMs ?? 1600);

    this.map = this.scene.make.tilemap({ key: entry.mapKey });
    const tileset = this.map.addTilesetImage(
      this.config.tilesetName ?? 'main',
      this.config.tilesetKey,
      this.tileSize,
      this.tileSize,
      0,
      0,
    );
    if (!tileset) {
      throw new Error(`无法加载 tileset：${entry.mapKey}`);
    }

    const mapWidth = this.map.widthInPixels;
    const mapHeight = this.map.heightInPixels;
    const viewWidth = this.scene.scale.width;
    const viewHeight = this.scene.scale.height;
    const centered = mapWidth < viewWidth || mapHeight < viewHeight;
    this.offsetX = centered ? Math.floor((viewWidth - mapWidth) / 2) : 0;
    this.offsetY = centered ? Math.floor((viewHeight - mapHeight) / 2) : 0;

    this.scene.add
      .rectangle(0, 0, viewWidth, viewHeight, this.config.backgroundColor ?? 0x0d0f18)
      .setOrigin(0, 0)
      .setDepth(-10);

    const ground = this.map.createLayer(this.layers.ground, tileset, this.offsetX, this.offsetY);
    const decor = this.map.createLayer(this.layers.decor, tileset, this.offsetX, this.offsetY);
    const collision = this.map.createLayer(
      this.layers.collision,
      tileset,
      this.offsetX,
      this.offsetY,
    );
    if (!ground || !decor || !collision) {
      throw new Error(`地图图层缺失：${entry.mapKey}`);
    }
    ground.setDepth(0);
    decor.setDepth(1);
    collision.setDepth(0);
    collision.setVisible(false);
    collision.setCollisionByProperty({ collides: true });
    this.collisionLayer = collision as Phaser.Tilemaps.TilemapLayer;

    this.parseWorldObjects();
    this.placePlayer(entry);
    this.setupCamera(mapWidth, mapHeight, centered);
    this.setupInput();

    this.hooks.onPosition(this.playerTileX, this.playerTileY, this.facing);
    this.hooks.onMapEntered();
    this.scene.cameras.main.fadeIn(220, 0, 0, 0);
    this.lastMode = this.hooks.getMode();
    this.inputLockUntil = this.scene.time.now + 260;
  }

  update(): void {
    const mode = this.hooks.getMode();
    if (mode === 'explore') {
      const now = this.scene.time.now;
      this.refreshEntityVisibility(now);
      if (!this.transitioning) {
        this.updateEntityMovement(now);
        this.checkAreaTriggers();
      }
    }
    if (mode !== 'explore') {
      this.lastMode = mode;
      this.prompt?.setVisible(false);
      this.consumeActionKeys();
      return;
    }
    if (this.lastMode !== 'explore') {
      this.lastMode = 'explore';
      this.inputLockUntil = this.scene.time.now + 220;
      this.consumeActionKeys();
    }
    if (this.scene.time.now < this.inputLockUntil) {
      this.prompt?.setVisible(false);
      this.consumeActionKeys();
      return;
    }
    if (this.transitioning) {
      return;
    }
    if (this.moving) {
      this.prompt?.setVisible(false);
      return;
    }

    if (isActionJustDown(this.actionKeys, 'menu')) {
      this.hooks.onMenu();
      return;
    }
    if (isActionJustDown(this.actionKeys, 'confirm')) {
      this.interact();
      return;
    }

    const direction = this.readDirection();
    if (direction) {
      this.attemptMove(direction);
    } else {
      this.player.anims.stop();
      this.player.setFrame(this.idleFrame(this.facing));
    }
    this.updatePrompt();
  }

  /** 当前玩家所在格坐标 */
  get playerTile(): GridPoint {
    return { x: this.playerTileX, y: this.playerTileY };
  }

  /** 将格坐标转换为场景世界坐标（含居中偏移） */
  tileToWorld(tileX: number, tileY: number): { x: number; y: number } {
    return {
      x: this.offsetX + tileX * this.tileSize + this.tileSize / 2,
      y: this.offsetY + tileY * this.tileSize + this.tileSize / 2,
    };
  }

  /**
   * 为玩家计算到目标格的引导路径（四方向 A*）。
   * 若目标格被实体/障碍占据，会回退尝试其四邻格；不可达返回 null。
   */
  findPlayerPath(targetX: number, targetY: number): GridPoint[] | null {
    const candidates: GridPoint[] = [
      { x: targetX, y: targetY },
      { x: targetX - 1, y: targetY },
      { x: targetX + 1, y: targetY },
      { x: targetX, y: targetY - 1 },
      { x: targetX, y: targetY + 1 },
    ];
    for (const goal of candidates) {
      const path = findGridPath(
        this.map.width,
        this.map.height,
        { x: this.playerTileX, y: this.playerTileY },
        goal,
        {
          blocked: (x, y) => {
            if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) return true;
            const tile = this.collisionLayer.getTileAt(x, y);
            if (tile?.properties?.collides) return true;
            const key = tileKey(x, y);
            if (this.blocked.has(key) || this.reservedKeys.has(key)) return true;
            return false;
          },
        },
      );
      if (path) return path;
    }
    return null;
  }

  get debugState(): {
    x: number;
    y: number;
    facing: Direction;
    moving: boolean;
    mapKey: string;
  } {
    return {
      x: this.playerTileX,
      y: this.playerTileY,
      facing: this.facing,
      moving: this.moving,
      mapKey: this.mapKey,
    };
  }

  destroy(): void {
    if (this.pointerHandler) {
      this.scene.input.off(Phaser.Input.Events.POINTER_DOWN, this.pointerHandler);
      this.pointerHandler = null;
    }
    this.entityRuntimes.length = 0;
    this.reservedKeys.clear();
    this.blocked.clear();
    this.interactables.clear();
    this.transitions.length = 0;
  }

  /** 运行时更新按键绑定；正在按住旧键的输入会失效。 */
  setInputBindings(bindings: InputBindings): void {
    const keyboard = this.scene.input.keyboard;
    for (const keys of this.actionKeys.values()) {
      for (const key of keys) {
        keyboard?.removeKey(key);
      }
    }
    this.inputBindings = bindings;
    this.actionKeys = createActionKeyMap(this.scene, bindings);
  }

  // ------------------------------------------------------------------
  // 构建
  // ------------------------------------------------------------------

  private parseWorldObjects(): void {
    const objectLayer = this.map.getObjectLayer(this.layers.objects);
    if (!objectLayer) {
      return;
    }
    const objects = (objectLayer.objects ?? []) as unknown as RawWorldObject[];
    const parsed = this.config.parseObjects(objects);
    for (const spawn of parsed.spawns) {
      this.spawns.set(spawn.name, spawn);
    }

    for (const entity of parsed.entities) {
      if (entity.hideFlag && this.hooks.hasFlag(entity.hideFlag)) {
        continue;
      }
      const width = entity.width ?? 1;
      const height = entity.height ?? 1;
      if (entity.transition) {
        this.transitions.push({
          entity,
          x: entity.tileX,
          y: entity.tileY,
          width,
          height,
          transition: entity.transition,
        });
        continue;
      }
      if (entity.areaTrigger) {
        this.areaTriggers.push({
          entity,
          x: entity.tileX,
          y: entity.tileY,
          width,
          height,
          inside: false,
        });
        continue;
      }

      const key = tileKey(entity.tileX, entity.tileY);
      const sprite = this.createEntitySprite(entity);
      if (sprite) {
        sprite.setDepth?.(100 + this.tileToWorldY(entity.tileY));
      }
      const runtime: EntityRuntime = {
        entity,
        sprite,
        tileX: entity.tileX,
        tileY: entity.tileY,
        key,
        registered: false,
        visible: false,
        removed: false,
        busyMoving: false,
        path: [],
        patrolIndex: 0,
        pauseUntil: this.scene.time.now + this.initialPauseFor(entity),
        origin: { x: entity.tileX, y: entity.tileY },
        rngState: this.seedFor(entity),
        hostileMode: 'idle',
        hostileLastPlayerX: null,
        hostileLastPlayerY: null,
      };
      const visible = this.computeEntityVisible(entity);
      runtime.visible = visible;
      if (sprite) {
        (sprite as SpriteTransformable).setVisible?.(visible);
      }
      this.registerRuntime(runtime, visible);
      this.entityRuntimes.push(runtime);
    }
  }

  private createEntitySprite(entity: WorldEntity): SpriteTransformable | null {
    const createSprite = this.config.createEntitySprite ?? createWorldEntitySprite;
    return createSprite(
      this.scene,
      entity,
      this.offsetX + entity.tileX * this.tileSize + this.tileSize / 2,
      this.offsetY + entity.tileY * this.tileSize + this.tileSize / 2,
    ) as SpriteTransformable | null;
  }

  private seedFor(entity: WorldEntity): number {
    let hash = 2166136261;
    const seedText = `${this.mapKey}:${entity.id}`;
    for (let index = 0; index < seedText.length; index += 1) {
      hash ^= seedText.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0 || 1;
  }

  private nextRandom(runtime: EntityRuntime): number {
    // xorshift32，纯确定性，不依赖 Math.random
    let state = runtime.rngState || 1;
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    runtime.rngState = state >>> 0;
    return runtime.rngState / 0x100000000;
  }

  private initialPauseFor(entity: WorldEntity): number {
    if (!entity.movement) return 0;
    // 错开同时移动的实体，避免所有 NPC 在同一帧起步
    let offset = 0;
    for (let index = 0; index < entity.id.length; index += 1) {
      offset += entity.id.charCodeAt(index);
    }
    return entity.movement.kind === 'wander' ? 300 + (offset % 600) : offset % 400;
  }

  private tileToWorldX(tileX: number): number {
    return this.offsetX + tileX * this.tileSize + this.tileSize / 2;
  }

  private tileToWorldY(tileY: number): number {
    return this.offsetY + tileY * this.tileSize + this.tileSize / 2;
  }

  private computeEntityVisible(entity: WorldEntity): boolean {
    if (entity.hideFlag && this.hooks.hasFlag(entity.hideFlag)) {
      return false;
    }
    if (entity.revealFlag && !this.hooks.hasFlag(entity.revealFlag)) {
      return false;
    }
    if (entity.requiresWeather && entity.requiresWeather.length > 0) {
      if (this.hooks.getWeatherId) {
        const weatherId = this.hooks.getWeatherId();
        if (!weatherId || !entity.requiresWeather.includes(weatherId)) {
          return false;
        }
      }
    }
    const phase = this.hooks.getDayPhase?.();
    if (
      entity.visiblePhases &&
      entity.visiblePhases.length > 0 &&
      phase &&
      !entity.visiblePhases.includes(phase)
    ) {
      return false;
    }
    if (entity.activeHours && entity.activeHours.length > 0) {
      const minute = this.hooks.getMinuteOfDay?.();
      if (minute !== undefined && !isWithinActiveHours(entity.activeHours, minute)) {
        return false;
      }
    }
    if (this.hooks.isEntityActive && !this.hooks.isEntityActive(entity)) {
      return false;
    }
    return true;
  }

  private registerRuntime(runtime: EntityRuntime, registered: boolean): void {
    if (runtime.registered === registered) return;
    runtime.key = tileKey(runtime.tileX, runtime.tileY);
    if (registered) {
      if (!runtime.entity.hostile) {
        this.interactables.set(runtime.key, runtime.entity);
      }
      if (runtime.entity.solid) {
        this.blocked.add(runtime.key);
      }
    } else {
      if (this.interactables.get(runtime.key) === runtime.entity) {
        this.interactables.delete(runtime.key);
      }
      if (runtime.entity.solid) {
        this.blocked.delete(runtime.key);
      }
    }
    runtime.registered = registered;
  }

  private moveRuntimeToTile(runtime: EntityRuntime, tileX: number, tileY: number): void {
    if (runtime.registered) {
      this.registerRuntime(runtime, false);
    }
    runtime.tileX = tileX;
    runtime.tileY = tileY;
    runtime.key = tileKey(tileX, tileY);
    if (runtime.visible && !runtime.removed) {
      this.registerRuntime(runtime, true);
    }
    if (runtime.sprite?.setDepth) {
      runtime.sprite.setDepth(100 + this.tileToWorldY(tileY));
    }
  }

  private refreshEntityVisibility(now: number): void {
    for (const runtime of this.entityRuntimes) {
      if (runtime.removed) continue;
      const entity = runtime.entity;
      if (entity.hideFlag && this.hooks.hasFlag(entity.hideFlag)) {
        runtime.removed = true;
        runtime.visible = false;
        runtime.path = [];
        this.registerRuntime(runtime, false);
        runtime.sprite?.destroy();
        runtime.sprite = null;
        continue;
      }
      // 移动中的实体保持当前可见状态，完成一步后再刷新
      if (runtime.busyMoving) continue;
      const visible = this.computeEntityVisible(entity);
      if (visible === runtime.visible) continue;
      runtime.visible = visible;
      runtime.sprite?.setVisible?.(visible);
      this.registerRuntime(runtime, visible);
      if (!visible) {
        runtime.path = [];
        runtime.pauseUntil = Math.max(runtime.pauseUntil, now + 300);
      }
    }
  }

  private updateEntityMovement(now: number): void {
    for (const runtime of this.entityRuntimes) {
      if (this.hooks.getMode() !== 'explore') return;
      if (runtime.removed || !runtime.visible || runtime.busyMoving) continue;
      if (runtime.entity.hostile && this.updateHostileAI(runtime, now)) {
        continue;
      }
      if (!runtime.entity.movement) continue;
      if (now < runtime.pauseUntil) continue;
      if (runtime.path.length > 0) {
        this.startNextRuntimeStep(runtime, now);
        continue;
      }
      const movement = runtime.entity.movement;
      if (movement.kind === 'patrol') {
        const route = movement.patrol ?? [];
        if (route.length === 0) {
          runtime.pauseUntil = now + 1500;
          continue;
        }
        const target = route[runtime.patrolIndex % route.length]!;
        if (target.x === runtime.tileX && target.y === runtime.tileY) {
          runtime.patrolIndex = (runtime.patrolIndex + 1) % route.length;
          runtime.pauseUntil = now + (movement.pauseMs ?? 600);
          this.socializeRuntime(runtime, now);
          continue;
        }
        const path = this.findPathForRuntime(runtime, target, true);
        if (!path || path.length === 0) {
          runtime.patrolIndex = (runtime.patrolIndex + 1) % route.length;
          runtime.pauseUntil = now + 1000;
          continue;
        }
        runtime.path = path;
        this.startNextRuntimeStep(runtime, now);
        continue;
      }
      const radius = Math.max(1, Math.floor(movement.radius ?? 2));
      const target = findRandomWalkableNear(
        this.map.width,
        this.map.height,
        runtime.origin,
        radius,
        () => this.nextRandom(runtime),
        {
          blocked: (x, y) => this.isBlockedForRuntime(runtime, x, y, true),
        },
      );
      if (!target) {
        runtime.pauseUntil = now + 1000;
        continue;
      }
      const path = this.findPathForRuntime(runtime, target, true);
      if (!path || path.length === 0) {
        runtime.pauseUntil = now + 800;
        continue;
      }
      runtime.path = path;
      this.startNextRuntimeStep(runtime, now);
    }
  }

  private findHostileAt(tileX: number, tileY: number): EntityRuntime | null {
    for (const runtime of this.entityRuntimes) {
      if (!runtime.entity.hostile || runtime.removed || !runtime.visible) continue;
      if (runtime.busyMoving) continue;
      if (runtime.tileX === tileX && runtime.tileY === tileY) return runtime;
    }
    return null;
  }

  private hasTerrainLineOfSight(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
  ): boolean {
    return hasLineOfSight(
      this.map.width,
      this.map.height,
      { x: fromX, y: fromY },
      { x: toX, y: toY },
      {
        blocked: (x, y) =>
          this.collisionLayer.getTileAt(x, y)?.properties?.collides === true,
      },
    );
  }

  private triggerHostileBattle(runtime: EntityRuntime, ambush: 'party' | 'enemy'): void {
    const hostile = runtime.entity.hostile;
    if (!hostile) return;
    runtime.path = [];
    runtime.pauseUntil = this.scene.time.now + 3000;
    runtime.hostileMode = 'idle';
    runtime.hostileLastPlayerX = null;
    runtime.hostileLastPlayerY = null;
    this.hooks.onFieldBattle?.(runtime.entity, ambush);
  }

  /**
   * 明雷敌人 AI：发现玩家（半径 + 视线）→ A* 追击 → 接触触发偷袭；
   * 玩家离开追击半径或丢失目标后返回出生点。返回 true 表示本帧已接管移动逻辑。
   */
  private updateHostileAI(runtime: EntityRuntime, now: number): boolean {
    const hostile = runtime.entity.hostile;
    if (!hostile) return false;
    if (now < this.aggroGraceUntil) return true;
    const px = this.playerTileX;
    const py = this.playerTileY;
    const distance = Math.max(Math.abs(runtime.tileX - px), Math.abs(runtime.tileY - py));
    const sameTile = runtime.tileX === px && runtime.tileY === py;

    if (runtime.hostileMode === 'chase') {
      if (sameTile) {
        this.triggerHostileBattle(runtime, 'enemy');
        return true;
      }
      if (distance > hostile.chaseRadius + 1) {
        runtime.hostileMode = 'return';
        runtime.path = [];
        runtime.pauseUntil = now + 150;
        return true;
      }
      const playerMoved =
        runtime.hostileLastPlayerX !== px || runtime.hostileLastPlayerY !== py;
      if (runtime.path.length === 0 || playerMoved) {
        const path = this.findPathForRuntime(runtime, { x: px, y: py }, false);
        if (!path) {
          runtime.hostileMode = 'return';
          runtime.path = [];
          runtime.pauseUntil = now + 300;
          return true;
        }
        if (path.length === 0) {
          this.triggerHostileBattle(runtime, 'enemy');
          return true;
        }
        runtime.path = path;
        runtime.hostileLastPlayerX = px;
        runtime.hostileLastPlayerY = py;
      }
      const next = runtime.path[0];
      if (next && next.x === px && next.y === py) {
        this.triggerHostileBattle(runtime, 'enemy');
        return true;
      }
      if (runtime.path.length > 0 && now >= runtime.pauseUntil) {
        this.startNextRuntimeStep(runtime, now);
      }
      return true;
    }

    if (runtime.hostileMode === 'return') {
      const atHome = runtime.tileX === runtime.origin.x && runtime.tileY === runtime.origin.y;
      if (atHome) {
        runtime.hostileMode = 'idle';
        runtime.path = [];
        runtime.pauseUntil = now + 600;
        return true;
      }
      if (runtime.path.length === 0) {
        if (now < runtime.pauseUntil) return true;
        const path = this.findPathForRuntime(runtime, runtime.origin, true);
        if (!path || path.length === 0) {
          runtime.hostileMode = 'idle';
          runtime.pauseUntil = now + 800;
          return true;
        }
        runtime.path = path;
      }
      if (now >= runtime.pauseUntil) {
        this.startNextRuntimeStep(runtime, now);
      }
      return true;
    }

    // idle：检测视野；发现后立即进入追击
    const inSight =
      distance <= hostile.sightRadius &&
      (distance <= 1 ||
        this.hasTerrainLineOfSight(runtime.tileX, runtime.tileY, px, py));
    if (inSight) {
      runtime.hostileMode = 'chase';
      runtime.path = [];
      runtime.pauseUntil = 0;
      runtime.hostileLastPlayerX = px;
      runtime.hostileLastPlayerY = py;
      if (sameTile) {
        this.triggerHostileBattle(runtime, 'enemy');
        return true;
      }
      const path = this.findPathForRuntime(runtime, { x: px, y: py }, false);
      if (!path) {
        runtime.hostileMode = 'return';
        return true;
      }
      if (path.length === 0) {
        this.triggerHostileBattle(runtime, 'enemy');
        return true;
      }
      runtime.path = path;
      const next = runtime.path[0];
      if (next && next.x === px && next.y === py) {
        this.triggerHostileBattle(runtime, 'enemy');
        return true;
      }
      this.startNextRuntimeStep(runtime, now);
      return true;
    }
    return false;
  }

  private isBlockedForRuntime(
    runtime: EntityRuntime,
    x: number,
    y: number,
    avoidPlayer: boolean,
  ): boolean {
    if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) return true;
    if (x === runtime.tileX && y === runtime.tileY) return false;
    if (avoidPlayer && x === this.playerTileX && y === this.playerTileY) return true;
    const tile = this.collisionLayer.getTileAt(x, y);
    if (tile?.properties?.collides) return true;
    const key = tileKey(x, y);
    if (this.reservedKeys.has(key)) return true;
    if (this.blocked.has(key)) return true;
    return false;
  }

  private findPathForRuntime(
    runtime: EntityRuntime,
    target: GridPoint,
    avoidPlayer: boolean,
  ): GridPoint[] | null {
    return findGridPath(
      this.map.width,
      this.map.height,
      { x: runtime.tileX, y: runtime.tileY },
      target,
      {
        blocked: (x, y) => this.isBlockedForRuntime(runtime, x, y, avoidPlayer),
        maxNodes: this.map.width * this.map.height,
      },
    );
  }

  private startNextRuntimeStep(runtime: EntityRuntime, now: number): void {
    const next = runtime.path[0];
    if (!next) return;
    if (next.x === this.playerTileX && next.y === this.playerTileY) {
      runtime.path = [];
      runtime.pauseUntil = now + 400;
      return;
    }
    const targetKey = tileKey(next.x, next.y);
    if (this.reservedKeys.has(targetKey)) {
      runtime.pauseUntil = now + 180;
      return;
    }
    const movement = runtime.entity.movement;
    const hostile = runtime.entity.hostile;
    const duration = Math.max(
      60,
      Math.round(
        hostile && runtime.hostileMode !== 'idle'
          ? hostile.stepMs
          : (movement?.stepMs ?? 220),
      ),
    );
    runtime.busyMoving = true;
    this.reservedKeys.add(targetKey);
    const finish = (): void => {
      this.reservedKeys.delete(targetKey);
      runtime.busyMoving = false;
      if (runtime.path[0] === next) {
        runtime.path.shift();
      }
      const prevX = runtime.tileX;
      const prevY = runtime.tileY;
      this.moveRuntimeToTile(runtime, next.x, next.y);
      this.faceRuntime(runtime, next.x - prevX, next.y - prevY);
      if (
        movement?.kind === 'patrol' &&
        runtime.path.length === 0 &&
        (movement.patrol?.length ?? 0) > 0
      ) {
        runtime.patrolIndex = (runtime.patrolIndex + 1) % movement.patrol!.length;
      }
      if (runtime.path.length === 0) {
        const now = this.scene.time.now;
        if (hostile) {
          if (runtime.hostileMode === 'chase') {
            runtime.pauseUntil = now + 30;
            runtime.hostileLastPlayerX = null;
            runtime.hostileLastPlayerY = null;
          } else if (runtime.hostileMode === 'return') {
            if (
              runtime.tileX === runtime.origin.x &&
              runtime.tileY === runtime.origin.y
            ) {
              runtime.hostileMode = 'idle';
              runtime.pauseUntil = now + 600;
            } else {
              runtime.pauseUntil = now + 30;
            }
          } else {
            runtime.pauseUntil =
              now + (movement?.pauseMs ?? (movement?.kind === 'wander' ? 1200 : 600));
          }
        } else {
          const pause =
            movement?.pauseMs ?? (movement?.kind === 'wander' ? 1200 : 600);
          runtime.pauseUntil = now + pause;
          this.socializeRuntime(runtime, now);
        }
      }
    };
    const sprite = runtime.sprite;
    if (sprite?.setPosition && 'x' in sprite && 'y' in sprite) {
      this.scene.tweens.add({
        targets: sprite,
        x: this.tileToWorldX(next.x),
        y: this.tileToWorldY(next.y),
        duration,
        ease: 'Linear',
        onComplete: finish,
      });
    } else {
      this.scene.time.delayedCall(duration, finish);
    }
  }

  private faceRuntime(runtime: EntityRuntime, dx: number, dy: number): void {
    const sprite = runtime.sprite;
    if (!sprite) return;
    if (dx < 0) sprite.setFlipX?.(true);
    else if (dx > 0) sprite.setFlipX?.(false);
    void dy;
  }

  private socializeRuntime(runtime: EntityRuntime, now: number): void {
    for (const other of this.entityRuntimes) {
      if (other === runtime || other.removed || !other.visible) continue;
      const dx = other.tileX - runtime.tileX;
      const dy = other.tileY - runtime.tileY;
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) continue;
      this.faceRuntime(runtime, dx, dy);
      if (!other.busyMoving && other.path.length === 0 && other.entity.movement) {
        this.faceRuntime(other, -dx, -dy);
        other.pauseUntil = Math.max(other.pauseUntil, now + 700);
      }
      runtime.pauseUntil = Math.max(runtime.pauseUntil, now + 900);
      break;
    }
  }

  private placePlayer(entry: GridWorldEntry): void {
    const spawn = entry.spawn ? this.spawns.get(entry.spawn) : undefined;
    this.playerTileX = spawn?.x ?? entry.position.x;
    this.playerTileY = spawn?.y ?? entry.position.y;
    this.facing = spawn ? 'down' : entry.position.facing;

    const x = this.offsetX + this.playerTileX * this.tileSize + this.tileSize / 2;
    const y = this.offsetY + this.playerTileY * this.tileSize + this.tileSize / 2;
    const player = this.scene.add
      .sprite(x, y, this.config.playerTexture, this.idleFrame(this.facing))
      .setDepth(100 + y);
    const sizing = this.config.playerSizing;
    if (sizing?.originX !== undefined || sizing?.originY !== undefined) {
      player.setOrigin(sizing.originX ?? 0.5, sizing.originY ?? 0.5);
    }
    applyWorldSpriteSizing(player, sizing);
    this.player = player;
    this.prompt = this.scene.add
      .image(0, 0, this.config.promptTexture)
      .setDepth(9000)
      .setScale(0.78)
      .setVisible(false);
  }

  private setupCamera(mapWidth: number, mapHeight: number, centered: boolean): void {
    if (centered) {
      this.scene.cameras.main.setBounds(
        0,
        0,
        this.scene.scale.width,
        this.scene.scale.height,
      );
      this.scene.cameras.main.setScroll(0, 0);
      return;
    }
    this.scene.cameras.main.setBounds(0, 0, mapWidth, mapHeight);
    this.scene.cameras.main.centerOn(this.player.x, this.player.y);
    this.scene.cameras.main.startFollow(this.player, true, 0.14, 0.14);
  }

  private setupInput(): void {
    this.inputBindings = this.config.inputBindings ?? new InputBindings();
    this.actionKeys = createActionKeyMap(this.scene, this.inputBindings);

    this.pointerHandler = (pointer: Phaser.Input.Pointer) => {
      if (pointer.button !== 0) {
        return;
      }
      if (this.hooks.getMode() !== 'explore' || this.moving || this.transitioning) {
        return;
      }
      this.interact();
    };
    this.scene.input.on(Phaser.Input.Events.POINTER_DOWN, this.pointerHandler);
  }

  // ------------------------------------------------------------------
  // 移动 / 交互 / 传送
  // ------------------------------------------------------------------

  private readDirection(): Direction | null {
    if (isActionDown(this.actionKeys, 'up')) {
      return 'up';
    }
    if (isActionDown(this.actionKeys, 'down')) {
      return 'down';
    }
    if (isActionDown(this.actionKeys, 'left')) {
      return 'left';
    }
    if (isActionDown(this.actionKeys, 'right')) {
      return 'right';
    }
    return null;
  }

  private idleFrame(direction: Direction): string | number {
    return (
      this.config.playerIdleFrames?.[direction] ??
      this.directionRows[direction] * this.framesPerDirection
    );
  }

  private attemptMove(direction: Direction): void {
    this.facing = direction;
    this.player.setFrame(this.idleFrame(direction));
    const delta = DELTAS[direction];
    const targetX = this.playerTileX + delta.x;
    const targetY = this.playerTileY + delta.y;
    const hostile = this.findHostileAt(targetX, targetY);
    if (hostile) {
      this.triggerHostileBattle(hostile, 'party');
      return;
    }
    if (!this.canWalk(targetX, targetY)) {
      return;
    }

    this.moving = true;
    this.prompt.setVisible(false);
    this.player.play(`${this.config.playerAnimationPrefix}-walk-${direction}`, true);
    this.scene.tweens.add({
      targets: this.player,
      x: this.offsetX + targetX * this.tileSize + this.tileSize / 2,
      y: this.offsetY + targetY * this.tileSize + this.tileSize / 2,
      duration: this.walkDuration,
      ease: 'Linear',
      onComplete: () => {
        this.moving = false;
        this.playerTileX = targetX;
        this.playerTileY = targetY;
        this.player.anims.stop();
        this.player.setFrame(this.idleFrame(direction));
        this.player.setDepth(100 + this.player.y);
        this.hooks.onPosition(targetX, targetY, direction);
        this.steps += 1;
        if (this.handleTransition()) {
          return;
        }
        if (this.steps > this.encounterGraceSteps) {
          this.hooks.tryEncounter(this.mapKey);
        }
      },
    });
  }

  private canWalk(tileX: number, tileY: number): boolean {
    if (tileX < 0 || tileY < 0 || tileX >= this.map.width || tileY >= this.map.height) {
      return false;
    }
    const key = tileKey(tileX, tileY);
    if (this.blocked.has(key) || this.reservedKeys.has(key)) {
      return false;
    }
    const tile = this.collisionLayer.getTileAt(tileX, tileY);
    return !tile?.properties?.collides;
  }

  private handleTransition(): boolean {
    for (const zone of this.transitions) {
      if (
        this.playerTileX < zone.x ||
        this.playerTileY < zone.y ||
        this.playerTileX >= zone.x + zone.width ||
        this.playerTileY >= zone.y + zone.height
      ) {
        continue;
      }
      const { transition } = zone;
      if (transition.revealFlag && !this.hooks.hasFlag(transition.revealFlag)) {
        continue;
      }
      if (transition.requiresFlag && !this.hooks.hasFlag(transition.requiresFlag)) {
        this.hooks.onBlocked(transition.blockedText ?? '道路被封锁了。');
        return true;
      }
      if (!transition.targetMap || !transition.targetSpawn) {
        return false;
      }
      this.transitioning = true;
      this.prompt.setVisible(false);
      this.scene.cameras.main.fadeOut(this.fadeDuration, 0, 0, 0);
      this.scene.cameras.main.once(
        Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
        () => {
          this.hooks.onTravel(transition.targetMap, transition.targetSpawn);
        },
      );
      return true;
    }
    return false;
  }

  private facingTile(): { x: number; y: number } {
    const delta = DELTAS[this.facing];
    return { x: this.playerTileX + delta.x, y: this.playerTileY + delta.y };
  }

  private interact(): void {
    if (this.moving || this.transitioning || this.hooks.getMode() !== 'explore') {
      return;
    }
    const front = this.facingTile();
    const target = this.interactables.get(tileKey(front.x, front.y));
    if (target) {
      this.prompt.setVisible(false);
      this.hooks.onInteract(target);
    }
  }

  private updatePrompt(): void {
    if (!this.prompt) {
      return;
    }
    const front = this.facingTile();
    if (!this.interactables.has(tileKey(front.x, front.y))) {
      this.prompt.setVisible(false);
      return;
    }
    this.prompt
      .setPosition(
        this.offsetX + front.x * this.tileSize + this.tileSize / 2,
        this.offsetY + front.y * this.tileSize - 9,
      )
      .setVisible(true);
  }

  private checkAreaTriggers(): void {
    if (!this.hooks.onAreaTrigger || this.areaTriggers.length === 0) return;
    for (const trigger of this.areaTriggers) {
      const inside =
        this.playerTileX >= trigger.x &&
        this.playerTileY >= trigger.y &&
        this.playerTileX < trigger.x + trigger.width &&
        this.playerTileY < trigger.y + trigger.height;
      if (!inside) {
        trigger.inside = false;
        continue;
      }
      if (trigger.inside) continue;
      trigger.inside = true;
      if (!this.computeEntityVisible(trigger.entity)) continue;
      this.hooks.onAreaTrigger(trigger.entity);
      if (this.hooks.getMode() !== 'explore') {
        break;
      }
    }
  }

  private consumeActionKeys(): void {
    consumeAction(this.actionKeys, 'confirm');
    consumeAction(this.actionKeys, 'menu');
    consumeAction(this.actionKeys, 'cancel');
  }
}
