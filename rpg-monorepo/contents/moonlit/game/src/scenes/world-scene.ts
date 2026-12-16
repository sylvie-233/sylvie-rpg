import Phaser from 'phaser';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import { GridWorldController } from '@sylvie/rpg-phaser-world';
import type { GridWorldConfig, GridWorldHooks, WorldEntity } from '@sylvie/rpg-phaser-world';
import { AmbientLightLayer, ShaderEffectLayer } from '@sylvie/rpg-phaser-fx';
import { PhaserCutsceneDirector } from '@sylvie/rpg-phaser-cutscene';
import type { Direction } from '@sylvie/types';

import { MAP_ASSETS } from '../assets';
import type { RpgBridge } from '../bridge';
import {
  createGameEntitySprite,
  parseGameWorldObjects,
  type GameAreaPayload,
  type GameWorldPayload,
} from '../world-adapter';

/**
 * 本作世界场景：只做桥接与《月影物语》实体解释。
 * 地图图层、移动、碰撞、传送门、交互提示与相机都由通用 GridWorldController 负责。
 */
export class WorldScene extends Phaser.Scene {
  private bridge!: RpgBridge;
  private controller: GridWorldController | null = null;
  private initialMapId: string | null = null;
  private initialSpawn: string | undefined;
  private unsubscribeBindings: (() => void) | null = null;
  private unsubscribeWeather: (() => void) | null = null;
  private weatherShader: ShaderEffectLayer | null = null;
  private ambientLight: AmbientLightLayer | null = null;
  private cutsceneDirector: PhaserCutsceneDirector | null = null;
  private guideGraphics: Phaser.GameObjects.Graphics | null = null;
  private guideMarker: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('world');
  }

  init(data: { mapId?: string; spawn?: string }): void {
    this.initialMapId = data.mapId ?? null;
    this.initialSpawn = data.spawn;
  }

  preload(): void {
    const bridge = this.game.registry.get('bridge') as RpgBridge | undefined;
    const mapId = this.initialMapId ?? bridge?.getPlayerMap();
    const url = mapId ? MAP_ASSETS[mapId] : undefined;
    if (mapId && url && !this.cache.tilemap.exists(mapId)) {
      this.load.tilemapTiledJSON(mapId, url);
    }
  }

  create(): void {
    const bridge = this.game.registry.get('bridge') as RpgBridge | undefined;
    if (!bridge) {
      throw new Error('RpgBridge 未注入 Phaser registry');
    }
    this.bridge = bridge;
    this.controller = new GridWorldController(this, this.createHooks(), this.createConfig());

    const position = this.bridge.getPlayerPosition();
    this.controller.create({
      mapKey: this.initialMapId ?? this.bridge.getPlayerMap(),
      spawn: this.initialSpawn,
      position: {
        x: position.x,
        y: position.y,
        facing: this.bridge.getPlayerFacing(),
      },
    });
    const actual = this.controller.debugState;
    this.bridge.syncWorldPosition(actual.x, actual.y, actual.facing);

    this.unsubscribeBindings = this.bridge.subscribeInputBindings(() => {
      this.controller?.setInputBindings(this.bridge.getInputBindings());
    });
    this.ambientLight = new AmbientLightLayer(this);
    this.weatherShader = new ShaderEffectLayer(this);
    this.syncAmbientLight();
    this.syncWeatherShader();
    this.syncQuestGuide();
    this.unsubscribeWeather = this.bridge.subscribe(() => {
      this.syncAmbientLight();
      this.syncWeatherShader();
      this.syncQuestGuide();
    });

    this.cutsceneDirector = new PhaserCutsceneDirector(this);
    this.bridge.setCutsceneCommandHandler((command, args) =>
      this.runCutsceneCommand(command, args),
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribeBindings?.();
      this.unsubscribeBindings = null;
      this.unsubscribeWeather?.();
      this.unsubscribeWeather = null;
      this.guideGraphics?.destroy();
      this.guideGraphics = null;
      this.guideMarker?.destroy();
      this.guideMarker = null;
      this.bridge?.setCutsceneCommandHandler(null);
      this.cutsceneDirector = null;
      this.weatherShader?.destroy();
      this.weatherShader = null;
      this.ambientLight?.destroy();
      this.ambientLight = null;
      this.controller?.destroy();
      this.controller = null;
    });

    (globalThis as { __sylvieWorld?: WorldScene }).__sylvieWorld = this;
  }

  override update(): void {
    this.controller?.update();
  }

  /** 执行剧情演出中的世界/镜头命令（通用镜头命令交给 PhaserCutsceneDirector） */
  private async runCutsceneCommand(
    command: string,
    args?: Record<string, unknown>,
  ): Promise<void> {
    if (command === 'world.refresh') {
      await this.refreshWorld();
      return;
    }
    if (command === 'world.focus') {
      await this.focusTile(args);
      return;
    }
    if (!this.cutsceneDirector) {
      return;
    }
    await this.cutsceneDirector.run(command, args);
  }

  /** world.focus：按地图格坐标居中镜头，可同时缩放；args: { x, y, duration?, zoom?, ease? } */
  private async focusTile(args?: Record<string, unknown>): Promise<void> {
    if (!this.cutsceneDirector) {
      return;
    }
    const tileX = Number(args?.x);
    const tileY = Number(args?.y);
    if (!Number.isFinite(tileX) || !Number.isFinite(tileY)) {
      return;
    }
    const tile = MOONLIT_CONTENT.rules.display.tileSize || 32;
    const mapId = this.bridge.getPlayerMap();
    const meta = MOONLIT_CONTENT.maps[mapId];
    const mapWidth = (meta?.width ?? 0) * tile;
    const mapHeight = (meta?.height ?? 0) * tile;
    const viewWidth = this.scale.width;
    const viewHeight = this.scale.height;
    const centered = mapWidth < viewWidth || mapHeight < viewHeight;
    const offsetX = centered ? Math.floor((viewWidth - mapWidth) / 2) : 0;
    const offsetY = centered ? Math.floor((viewHeight - mapHeight) / 2) : 0;
    const worldX = offsetX + (Math.floor(tileX) + 0.5) * tile;
    const worldY = offsetY + (Math.floor(tileY) + 0.5) * tile;
    const rawZoom = args?.zoom;
    const zoom =
      typeof rawZoom === 'number' && Number.isFinite(rawZoom) && rawZoom > 0
        ? rawZoom
        : undefined;
    const rawDuration = args?.duration;
    const duration =
      typeof rawDuration === 'number' && Number.isFinite(rawDuration) && rawDuration >= 0
        ? rawDuration
        : undefined;
    const ease = typeof args?.ease === 'string' ? args.ease : undefined;
    await this.cutsceneDirector.focus(worldX, worldY, {
      ...(duration !== undefined ? { duration } : {}),
      ...(ease ? { ease } : {}),
      ...(zoom !== undefined ? { zoom } : {}),
    });
  }

  /** 重新载入当前地图，让旗帜控制的隐藏对象/地图变化生效 */
  private refreshWorld(): Promise<void> {
    return new Promise((resolve) => {
      let finished = false;
      const done = (): void => {
        if (finished) {
          return;
        }
        finished = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = window.setTimeout(done, 1400);
      this.events.once(Phaser.Scenes.Events.CREATE, done);
      const mapId = this.bridge.getPlayerMap();
      this.scene.restart({ mapId });
    });
  }

  /** 绘制当前追踪任务目标标记与 A* 引导路线（仅当前地图） */
  private syncQuestGuide(): void {
    this.guideGraphics?.destroy();
    this.guideGraphics = null;
    this.guideMarker?.destroy();
    this.guideMarker = null;
    const controller = this.controller;
    if (!controller) return;
    const state = this.bridge.getState();
    const marker = state.trackedQuest?.marker;
    if (!marker || marker.mapId !== state.mapId) return;
    const graphics = this.add.graphics().setDepth(3);
    this.guideGraphics = graphics;
    const target = controller.tileToWorld(marker.x, marker.y);
    graphics.lineStyle(2, 0xffd166, 0.9);
    graphics.strokeCircle(target.x, target.y, 13);
    graphics.fillStyle(0xffd166, 0.25);
    graphics.fillCircle(target.x, target.y, 5);
    graphics.lineStyle(2, 0x7fd6ff, 0.4);
    const path = controller.findPlayerPath(marker.x, marker.y);
    if (path && path.length > 0) {
      for (let index = 0; index < path.length; index += 1) {
        const point = path[index]!;
        const world = controller.tileToWorld(point.x, point.y);
        graphics.fillStyle(0x7fd6ff, index === path.length - 1 ? 0.75 : 0.5);
        graphics.fillCircle(world.x, world.y, index === path.length - 1 ? 4 : 2.5);
      }
    }
    this.guideMarker = this.add
      .text(target.x, target.y - 22, marker.label ? `◆ ${marker.label}` : '◆', {
        fontFamily: '"Microsoft YaHei", "PingFang SC", sans-serif',
        fontSize: '11px',
        color: '#ffe6a3',
        backgroundColor: 'rgba(10, 14, 22, 0.72)',
        padding: { x: 4, y: 2 },
      })
      .setOrigin(0.5, 1)
      .setDepth(9000);
  }

  private syncWeatherShader(): void {
    this.weatherShader?.setEffect(this.bridge.getState().weather?.effect ?? 'none');
  }

  private syncAmbientLight(): void {
    this.ambientLight?.setPhase(this.bridge.getState().clock.phase);
  }

  get debugState(): { x: number; y: number; facing: Direction; moving: boolean } {
    return (
      this.controller?.debugState ?? {
        x: 0,
        y: 0,
        facing: 'down',
        moving: false,
      }
    );
  }

  get playerTileX(): number {
    return this.debugState.x;
  }

  get playerTileY(): number {
    return this.debugState.y;
  }

  get facingDirection(): Direction {
    return this.debugState.facing;
  }

  get isMoving(): boolean {
    return this.debugState.moving;
  }

  private createHooks(): GridWorldHooks {
    return {
      getMode: () => this.bridge.getMode(),
      hasFlag: (flag) => this.bridge.hasFlag(flag),
      getDayPhase: () => this.bridge.getState().clock.phase,
      getMinuteOfDay: () => {
        const clock = this.bridge.getState().clock;
        return clock.hour * 60 + clock.minute;
      },
      getWeatherId: () => this.bridge.getState().weather?.id || undefined,
      isEntityActive: (entity) => this.bridge.isEntityActive(entity.id),
      onAreaTrigger: (entity) => {
        const payload = entity.payload as GameAreaPayload | undefined;
        if (payload?.area) {
          this.bridge.triggerArea({ kind: 'areaTrigger', ...payload.area });
        }
      },
      onFieldBattle: (entity, ambush) => {
        const hostile = entity.hostile;
        if (!hostile) return;
        this.bridge.startFieldEncounter(
          hostile.objectId,
          hostile.encounterId,
          ambush,
          hostile.respawnMinutes,
        );
      },
      onPosition: (x, y, facing) => this.bridge.updatePosition(x, y, facing),
      onInteract: (entity: WorldEntity) => {
        const payload = entity.payload as GameWorldPayload | undefined;
        if (payload?.interaction) {
          this.bridge.interact(payload.interaction);
        }
      },
      onMenu: () => this.bridge.openMenu('inventory'),
      onTravel: (targetMap, targetSpawn) => {
        this.bridge.travel(targetMap);
        this.scene.restart({ mapId: targetMap, spawn: targetSpawn });
      },
      onBlocked: (text) => this.bridge.showMessage('道路被封锁了', text),
      tryEncounter: (mapKey) => {
        this.bridge.tryRandomEncounter(mapKey);
      },
      onMapEntered: () => {
        this.bridge.markMapEntered();
      },
    };
  }

  private createConfig(): GridWorldConfig {
    return {
      tilesetKey: 'tileset',
      tilesetName: 'main',
      playerTexture: 'hero-atlas',
      playerAnimationPrefix: 'hero-atlas',
      playerIdleFrames: {
        down: 'hero-walk-down-0',
        right: 'hero-walk-right-0',
        up: 'hero-walk-up-0',
        left: 'hero-walk-left-0',
      },
      promptTexture: 'prompt',
      tileSize: MOONLIT_CONTENT.rules.display.tileSize,
      inputBindings: this.bridge.getInputBindings(),
      walkDuration: 150,
      encounterGraceSteps: 2,
      fieldAggroGraceMs: 1600,
      fadeDuration: 180,
      backgroundColor: 0x0d0f18,
      parseObjects: parseGameWorldObjects,
      createEntitySprite: createGameEntitySprite,
    };
  }
}
