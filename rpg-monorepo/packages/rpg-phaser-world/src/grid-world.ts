import Phaser from 'phaser';

import { InputBindings } from '@sylvie/rpg-input';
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
  blockedText?: string;
}

/** 地图实体：传送门带 transition，其余实体通过 payload 交给游戏解释 */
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
  /** 当前昼夜阶段；未提供时忽略日程 */
  getDayPhase?(): DayPhase;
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
  parseObjects: (objects: RawWorldObject[]) => ParsedWorld;
  createEntitySprite?: (
    scene: Phaser.Scene,
    entity: WorldEntity,
    x: number,
    y: number,
  ) => Phaser.GameObjects.GameObject | null;
}

interface NpcBinding {
  sprite: Phaser.GameObjects.GameObject;
  hideFlag: string;
  tileKey: string;
  removed: boolean;
}

interface ScheduleBinding {
  entity: WorldEntity;
  sprite: Phaser.GameObjects.GameObject & {
    setVisible(value: boolean): Phaser.GameObjects.GameObject;
  };
  tileKey: string;
  visible: boolean;
}

interface ActiveTransition {
  entity: WorldEntity;
  x: number;
  y: number;
  width: number;
  height: number;
  transition: WorldTransition;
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

  private readonly blocked = new Set<string>();
  private readonly interactables = new Map<string, WorldEntity>();
  private readonly transitions: ActiveTransition[] = [];
  private readonly spawns = new Map<string, WorldSpawn>();
  private readonly bindings: NpcBinding[] = [];
  private readonly scheduleBindings: ScheduleBinding[] = [];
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
    this.interactables.clear();
    this.transitions.length = 0;
    this.spawns.clear();
    this.bindings.length = 0;
    this.scheduleBindings.length = 0;
    this.moving = false;
    this.transitioning = false;
    this.steps = 0;
    this.mapKey = entry.mapKey;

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
      this.refreshHiddenEntities();
      this.refreshScheduleEntities();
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
    this.bindings.length = 0;
    this.scheduleBindings.length = 0;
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

      const key = tileKey(entity.tileX, entity.tileY);
      const phase = this.hooks.getDayPhase?.();
      const schedule = entity.visiblePhases;
      const phaseVisible =
        !schedule ||
        schedule.length === 0 ||
        !phase ||
        schedule.includes(phase);
      if (phaseVisible) {
        if (entity.solid) {
          this.blocked.add(key);
        }
        this.interactables.set(key, entity);
      }

      const createSprite = this.config.createEntitySprite ?? createWorldEntitySprite;
      const sprite = createSprite(
        this.scene,
        entity,
        this.offsetX + entity.tileX * this.tileSize + this.tileSize / 2,
        this.offsetY + entity.tileY * this.tileSize + this.tileSize / 2,
      );
      if (sprite && entity.hideFlag) {
        this.bindings.push({
          sprite,
          hideFlag: entity.hideFlag,
          tileKey: key,
          removed: false,
        });
      }
      if (sprite && schedule && schedule.length > 0 && !entity.hideFlag) {
        const scheduleSprite = sprite as ScheduleBinding['sprite'];
        scheduleSprite.setVisible(phaseVisible);
        this.scheduleBindings.push({
          entity,
          sprite: scheduleSprite,
          tileKey: key,
          visible: phaseVisible,
        });
      }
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
    if (this.blocked.has(tileKey(tileX, tileY))) {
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

  private refreshHiddenEntities(): void {
    for (const binding of this.bindings) {
      if (binding.removed || !this.hooks.hasFlag(binding.hideFlag)) {
        continue;
      }
      binding.sprite.destroy();
      binding.removed = true;
      this.blocked.delete(binding.tileKey);
      this.interactables.delete(binding.tileKey);
    }
  }

  private refreshScheduleEntities(): void {
    const phase = this.hooks.getDayPhase?.();
    if (!phase) {
      return;
    }
    for (const binding of this.scheduleBindings) {
      const schedule = binding.entity.visiblePhases;
      const visible =
        !schedule || schedule.length === 0 || schedule.includes(phase);
      if (visible === binding.visible) {
        continue;
      }
      binding.visible = visible;
      binding.sprite.setVisible(visible);
      if (visible) {
        this.interactables.set(binding.tileKey, binding.entity);
        if (binding.entity.solid) {
          this.blocked.add(binding.tileKey);
        }
      } else {
        this.interactables.delete(binding.tileKey);
        this.blocked.delete(binding.tileKey);
      }
    }
  }

  private consumeActionKeys(): void {
    consumeAction(this.actionKeys, 'confirm');
    consumeAction(this.actionKeys, 'menu');
    consumeAction(this.actionKeys, 'cancel');
  }
}
