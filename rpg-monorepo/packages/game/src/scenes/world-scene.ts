import Phaser from 'phaser';

import { GAME_HEIGHT, GAME_WIDTH, TILE_SIZE } from '@sylvie/core';
import type { Direction, InteractionTarget } from '@sylvie/types';

import type { RpgBridge } from '../bridge';

interface TiledProperty {
  name: string;
  value: unknown;
}

interface TiledObjectLike {
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  properties?: TiledProperty[];
}

interface NpcBinding {
  sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  hideFlag: string;
  tileKey: string;
  removed: boolean;
}

interface TransitionZone {
  x: number;
  y: number;
  width: number;
  height: number;
  targetMap: string;
  targetSpawn: string;
  requiresFlag: string;
  blockedText: string;
}

const DIRECTION_ROWS: Record<Direction, number> = {
  down: 0,
  right: 1,
  up: 2,
  left: 3,
};

const DIRECTION_DELTAS: Record<Direction, { x: number; y: number }> = {
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

function propertyValue(object: TiledObjectLike, name: string): unknown {
  return object.properties?.find((entry) => entry.name === name)?.value;
}

function stringProperty(object: TiledObjectLike, name: string, fallback = ''): string {
  const value = propertyValue(object, name);
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

function booleanProperty(object: TiledObjectLike, name: string, fallback: boolean): boolean {
  const value = propertyValue(object, name);
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return value === 'true';
  }
  return fallback;
}

/**
 * 世界探索场景：加载 Tiled 地图、放置 NPC / 宝箱 / 传送门，处理网格移动与随机遇敌。
 */
export class WorldScene extends Phaser.Scene {
  private bridge!: RpgBridge;
  private initialMapId: string | null = null;
  private initialSpawn: string | undefined;

  private mapId = 'village';
  private map!: Phaser.Tilemaps.Tilemap;
  private collisionLayer!: Phaser.Tilemaps.TilemapLayer;
  private player!: Phaser.GameObjects.Sprite;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private prompt!: Phaser.GameObjects.Image;

  private offsetX = 0;
  private offsetY = 0;
  private playerTileX = 20;
  private playerTileY = 14;
  private facing: Direction = 'down';
  private moving = false;
  private transitioning = false;
  private steps = 0;
  private lastMode = 'explore';
  private inputLockUntil = 0;

  private readonly blocked = new Set<string>();
  private readonly interactables = new Map<string, InteractionTarget>();
  private readonly transitions: TransitionZone[] = [];
  private readonly spawns = new Map<string, { x: number; y: number }>();
  private readonly npcBindings: NpcBinding[] = [];

  constructor() {
    super('world');
  }

  init(data: { mapId?: string; spawn?: string }): void {
    this.initialMapId = data.mapId ?? null;
    this.initialSpawn = data.spawn;
    this.blocked.clear();
    this.interactables.clear();
    this.transitions.length = 0;
    this.spawns.clear();
    this.npcBindings.length = 0;
    this.moving = false;
    this.transitioning = false;
    this.steps = 0;
  }

  create(): void {
    const bridge = this.game.registry.get('bridge') as RpgBridge | undefined;
    if (!bridge) {
      throw new Error('RpgBridge 未注入 Phaser registry');
    }
    this.bridge = bridge;
    this.mapId = this.initialMapId ?? bridge.getPlayerMap();

    this.map = this.make.tilemap({ key: this.mapId });
    const tileset = this.map.addTilesetImage(
      'main',
      'tileset',
      TILE_SIZE,
      TILE_SIZE,
      0,
      0,
    );
    if (!tileset) {
      throw new Error(`无法加载地图 tileset：${this.mapId}`);
    }

    const mapWidth = this.map.widthInPixels;
    const mapHeight = this.map.heightInPixels;
    const needsCenter = mapWidth < GAME_WIDTH || mapHeight < GAME_HEIGHT;
    this.offsetX = needsCenter ? Math.floor((GAME_WIDTH - mapWidth) / 2) : 0;
    this.offsetY = needsCenter ? Math.floor((GAME_HEIGHT - mapHeight) / 2) : 0;

    this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x0d0f18)
      .setOrigin(0, 0)
      .setDepth(-10);

    const ground = this.map.createLayer('ground', tileset, this.offsetX, this.offsetY);
    const decor = this.map.createLayer('decor', tileset, this.offsetX, this.offsetY);
    const collision = this.map.createLayer('collision', tileset, this.offsetX, this.offsetY);
    if (!ground || !decor || !collision) {
      throw new Error(`地图图层缺失：${this.mapId}`);
    }
    ground.setDepth(0);
    decor.setDepth(1);
    collision.setDepth(0);
    collision.setVisible(false);
    collision.setCollisionByProperty({ collides: true });
    this.collisionLayer = collision as Phaser.Tilemaps.TilemapLayer;

    this.parseObjects();

    const spawn = this.initialSpawn ? this.spawns.get(this.initialSpawn) : undefined;
    const savedPosition = this.bridge.getPlayerPosition();
    this.playerTileX = spawn?.x ?? savedPosition.x;
    this.playerTileY = spawn?.y ?? savedPosition.y;
    this.facing = spawn ? 'down' : this.bridge.getPlayerFacing();

    const playerX = this.offsetX + this.playerTileX * TILE_SIZE + TILE_SIZE / 2;
    const playerY = this.offsetY + this.playerTileY * TILE_SIZE + TILE_SIZE / 2;
    this.player = this.add
      .sprite(playerX, playerY, 'hero', this.idleFrame(this.facing))
      .setDepth(100 + playerY);

    this.prompt = this.add
      .image(0, 0, 'prompt')
      .setDepth(9000)
      .setScale(0.78)
      .setVisible(false);

    this.setupCamera(mapWidth, mapHeight, needsCenter);
    this.setupInput();
    this.bridge.updatePosition(this.playerTileX, this.playerTileY, this.facing);
    this.cameras.main.fadeIn(220, 0, 0, 0);
    this.lastMode = this.bridge.getMode();
    this.inputLockUntil = this.time.now + 260;

    // 记录当前地图，若刚刚通过传送门进入则触发一次自动存档
    this.bridge.markMapEntered();

    (globalThis as { __sylvieWorld?: WorldScene }).__sylvieWorld = this;
  }

  override update(): void {
    if (!this.bridge) {
      return;
    }
    const mode = this.bridge.getMode();
    if (mode === 'explore') {
      this.refreshDynamicNpcs();
    }
    if (mode !== 'explore') {
      this.lastMode = mode;
      this.prompt?.setVisible(false);
      this.consumeActionKeys();
      return;
    }
    if (this.lastMode !== 'explore') {
      // 从对话 / 菜单 / 商店返回时，给确认键一个短冷却，避免同一次按键穿透到场景
      this.lastMode = 'explore';
      this.inputLockUntil = this.time.now + 220;
      this.consumeActionKeys();
    }
    if (this.time.now < this.inputLockUntil) {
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

    if (Phaser.Input.Keyboard.JustDown(this.keys.esc!)) {
      this.bridge.openMenu('inventory');
      return;
    }

    if (
      Phaser.Input.Keyboard.JustDown(this.keys.space!) ||
      Phaser.Input.Keyboard.JustDown(this.keys.enter!)
    ) {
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

  // ------------------------------------------------------------------
  // 地图对象
  // ------------------------------------------------------------------

  private parseObjects(): void {
    const objectLayer = this.map.getObjectLayer('objects');
    if (!objectLayer) {
      return;
    }
    const objects = (objectLayer.objects ?? []) as unknown as TiledObjectLike[];
    for (const object of objects) {
      const tileX = Math.floor(object.x / TILE_SIZE);
      const tileY = Math.floor(object.y / TILE_SIZE);
      const tileWidth = Math.max(1, Math.round((object.width || TILE_SIZE) / TILE_SIZE));
      const tileHeight = Math.max(1, Math.round((object.height || TILE_SIZE) / TILE_SIZE));
      switch (object.type) {
        case 'spawn':
          this.spawns.set(object.name, { x: tileX, y: tileY });
          break;
        case 'transition':
          this.transitions.push({
            x: tileX,
            y: tileY,
            width: tileWidth,
            height: tileHeight,
            targetMap: stringProperty(object, 'targetMap'),
            targetSpawn: stringProperty(object, 'targetSpawn'),
            requiresFlag: stringProperty(object, 'requiresFlag'),
            blockedText: stringProperty(object, 'blockedText', '道路被封锁了。'),
          });
          break;
        case 'npc':
          this.addNpc(object, tileX, tileY);
          break;
        case 'chest': {
          const itemId = stringProperty(object, 'itemId');
          const count = Number(propertyValue(object, 'count') ?? 1);
          if (itemId) {
            this.interactables.set(tileKey(tileX, tileY), {
              kind: 'chest',
              objectId: object.name,
              itemId,
              count: Number.isFinite(count) ? Math.max(1, count) : 1,
            });
          }
          break;
        }
        case 'sign':
          this.interactables.set(tileKey(tileX, tileY), {
            kind: 'sign',
            objectId: object.name,
            text: stringProperty(object, 'text'),
          });
          break;
        case 'savepoint':
          this.interactables.set(tileKey(tileX, tileY), {
            kind: 'savepoint',
            objectId: object.name,
          });
          break;
        case 'spring':
          this.interactables.set(tileKey(tileX, tileY), {
            kind: 'spring',
            objectId: object.name,
          });
          break;
        default:
          break;
      }
    }
  }

  private addNpc(object: TiledObjectLike, tileX: number, tileY: number): void {
    const hideFlag = stringProperty(object, 'hideFlag');
    if (hideFlag && this.bridge.hasFlag(hideFlag)) {
      return;
    }
    const dialogueId = stringProperty(object, 'dialogue');
    if (!dialogueId) {
      return;
    }
    const spriteName = stringProperty(object, 'sprite', 'villager');
    const solid = booleanProperty(object, 'solid', true);
    const x = this.offsetX + tileX * TILE_SIZE + TILE_SIZE / 2;
    const y = this.offsetY + tileY * TILE_SIZE + TILE_SIZE / 2;

    let sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite | null = null;
    if (spriteName.startsWith('enemy:')) {
      const texture = spriteName.slice('enemy:'.length);
      if (this.textures.exists(texture)) {
        const image = this.add.image(x, y, texture).setDisplaySize(52, 52).setDepth(100 + y);
        sprite = image;
        this.tweens.add({
          targets: image,
          y: y - 3,
          duration: 1200,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    } else if (this.textures.exists(spriteName)) {
      sprite = this.add.sprite(x, y, spriteName, DIRECTION_ROWS.down * 4).setDepth(100 + y);
    } else {
      sprite = this.add.sprite(x, y, 'villager', 0).setDepth(100 + y);
    }

    const key = tileKey(tileX, tileY);
    if (solid) {
      this.blocked.add(key);
    }
    if (hideFlag && sprite) {
      this.npcBindings.push({ sprite, hideFlag, tileKey: key, removed: false });
    }
    this.interactables.set(key, {
      kind: 'npc',
      objectId: object.name,
      name: stringProperty(object, 'name', object.name),
      dialogueId,
    });
  }

  // ------------------------------------------------------------------
  // 摄像机与输入
  // ------------------------------------------------------------------

  private setupCamera(mapWidth: number, mapHeight: number, centered: boolean): void {
    if (centered) {
      this.cameras.main.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);
      this.cameras.main.setScroll(0, 0);
      return;
    }
    this.cameras.main.setBounds(0, 0, mapWidth, mapHeight);
    this.cameras.main.centerOn(this.player.x, this.player.y);
    this.cameras.main.startFollow(this.player, true, 0.14, 0.14);
  }

  private setupInput(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) {
      throw new Error('键盘输入不可用');
    }
    this.cursors = keyboard.createCursorKeys();
    this.keys = keyboard.addKeys({
      w: Phaser.Input.Keyboard.KeyCodes.W,
      a: Phaser.Input.Keyboard.KeyCodes.A,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      d: Phaser.Input.Keyboard.KeyCodes.D,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE,
      enter: Phaser.Input.Keyboard.KeyCodes.ENTER,
      esc: Phaser.Input.Keyboard.KeyCodes.ESC,
    }) as Record<string, Phaser.Input.Keyboard.Key>;
    keyboard.addCapture([
      Phaser.Input.Keyboard.KeyCodes.UP,
      Phaser.Input.Keyboard.KeyCodes.DOWN,
      Phaser.Input.Keyboard.KeyCodes.LEFT,
      Phaser.Input.Keyboard.KeyCodes.RIGHT,
      Phaser.Input.Keyboard.KeyCodes.SPACE,
    ]);

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      if (pointer.button !== 0) {
        return;
      }
      if (this.bridge.getMode() !== 'explore' || this.moving || this.transitioning) {
        return;
      }
      this.interact();
    });
  }

  private readDirection(): Direction | null {
    if (this.cursors.up.isDown || this.keys.w!.isDown) {
      return 'up';
    }
    if (this.cursors.down.isDown || this.keys.s!.isDown) {
      return 'down';
    }
    if (this.cursors.left.isDown || this.keys.a!.isDown) {
      return 'left';
    }
    if (this.cursors.right.isDown || this.keys.d!.isDown) {
      return 'right';
    }
    return null;
  }

  private idleFrame(direction: Direction): number {
    return DIRECTION_ROWS[direction] * 4;
  }

  private refreshDynamicNpcs(): void {
    for (const binding of this.npcBindings) {
      if (binding.removed || !this.bridge.hasFlag(binding.hideFlag)) {
        continue;
      }
      binding.sprite.destroy();
      binding.removed = true;
      this.blocked.delete(binding.tileKey);
      this.interactables.delete(binding.tileKey);
    }
  }

  private consumeActionKeys(): void {
    if (!this.keys) {
      return;
    }
    Phaser.Input.Keyboard.JustDown(this.keys.space!);
    Phaser.Input.Keyboard.JustDown(this.keys.enter!);
    Phaser.Input.Keyboard.JustDown(this.keys.esc!);
  }

  // ------------------------------------------------------------------
  // 移动与交互
  // ------------------------------------------------------------------

  private attemptMove(direction: Direction): void {
    this.facing = direction;
    this.player.setFrame(this.idleFrame(direction));
    const delta = DIRECTION_DELTAS[direction];
    const targetX = this.playerTileX + delta.x;
    const targetY = this.playerTileY + delta.y;
    if (!this.canWalk(targetX, targetY)) {
      return;
    }

    this.moving = true;
    this.prompt.setVisible(false);
    this.player.play(`hero-walk-${direction}`, true);
    this.tweens.add({
      targets: this.player,
      x: this.offsetX + targetX * TILE_SIZE + TILE_SIZE / 2,
      y: this.offsetY + targetY * TILE_SIZE + TILE_SIZE / 2,
      duration: 150,
      ease: 'Linear',
      onComplete: () => {
        this.moving = false;
        this.playerTileX = targetX;
        this.playerTileY = targetY;
        this.player.anims.stop();
        this.player.setFrame(this.idleFrame(direction));
        this.player.setDepth(100 + this.player.y);
        this.bridge.updatePosition(targetX, targetY, direction);
        this.steps += 1;
        if (this.handleTransition()) {
          return;
        }
        if (this.steps > 2) {
          this.bridge.tryRandomEncounter(this.mapId);
        }
      },
    });
  }

  private canWalk(tileX: number, tileY: number): boolean {
    if (
      tileX < 0 ||
      tileY < 0 ||
      tileX >= this.map.width ||
      tileY >= this.map.height
    ) {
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
      if (zone.requiresFlag && !this.bridge.hasFlag(zone.requiresFlag)) {
        this.bridge.showMessage('道路被封锁了', zone.blockedText);
        return true;
      }
      if (!zone.targetMap || !zone.targetSpawn) {
        return false;
      }
      this.transitioning = true;
      this.prompt.setVisible(false);
      this.cameras.main.fadeOut(180, 0, 0, 0);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.bridge.travel(zone.targetMap);
        this.scene.restart({ mapId: zone.targetMap, spawn: zone.targetSpawn });
      });
      return true;
    }
    return false;
  }

  private facingTile(): { x: number; y: number } {
    const delta = DIRECTION_DELTAS[this.facing];
    return { x: this.playerTileX + delta.x, y: this.playerTileY + delta.y };
  }

  private interact(): void {
    if (!this.bridge || this.moving || this.transitioning) {
      return;
    }
    if (this.bridge.getMode() !== 'explore') {
      return;
    }
    const front = this.facingTile();
    const target = this.interactables.get(tileKey(front.x, front.y));
    if (target) {
      this.prompt.setVisible(false);
      this.bridge.interact(target);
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
        this.offsetX + front.x * TILE_SIZE + TILE_SIZE / 2,
        this.offsetY + front.y * TILE_SIZE - 9,
      )
      .setVisible(true);
  }
}
