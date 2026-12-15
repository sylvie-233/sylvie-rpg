import type Phaser from 'phaser';

import {
  clampNumber,
  colorToRgb,
  DEFAULT_CUTSCENE_COLOR,
  parseCutsceneColor,
  parseCutsceneEase,
} from './helpers';

/** 自定义命令执行上下文：可访问当前 Phaser 场景与导演实例。 */
export type CutsceneCommandContext = {
  scene: Phaser.Scene;
  director: PhaserCutsceneDirector;
};

/** 自定义剧情命令处理函数；同步返回值或 Promise 均可。 */
export type CutsceneCommandHandler = (
  args: Record<string, unknown>,
  context: CutsceneCommandContext,
) => Promise<void> | void;

export interface PhaserCutsceneDirectorOptions {
  /** 自定义命令表；同名命令会覆盖内置命令 */
  commands?: Record<string, CutsceneCommandHandler>;
  /** 相机缓动回调丢失时的额外兜底毫秒数，默认 500 */
  fallbackTimeoutMs?: number;
}

export type CutsceneColor = string | number | readonly [number, number, number];
export type CutsceneFadeDirection = 'out' | 'in';

export interface CutsceneCameraOptions {
  duration?: number;
  ease?: string;
  /** 是否强制开始新缓动，默认 true */
  force?: boolean;
}

export interface CutsceneFocusOptions extends CutsceneCameraOptions {
  /** 指定时与镜头平移并行缩放 */
  zoom?: number;
}

export interface CutsceneShakeOptions {
  duration?: number;
  intensity?: number;
  force?: boolean;
}

export interface CutsceneFlashOptions {
  duration?: number;
  color?: CutsceneColor;
  force?: boolean;
}

export interface CutsceneFadeOptions {
  direction?: CutsceneFadeDirection;
  duration?: number;
  color?: CutsceneColor;
  /**
   * 兼容参数：Phaser 的 fadeIn / fadeOut 本身会强制开始，不暴露 force；
   * 这里接受该字段以兼容内容包命令参数，当前不产生额外效果。
   */
  force?: boolean;
}

export interface CutsceneResetOptions {
  duration?: number;
  ease?: string;
  /** 是否在复位镜头前调用 camera.resetFX() 清理震动/闪白/淡入淡出，默认 false */
  resetFX?: boolean;
}

const DEFAULT_FALLBACK_TIMEOUT_MS = 500;
const MIN_FALLBACK_TIMEOUT_MS = 50;
const MAX_DURATION_MS = 10 * 60 * 1000;
const MIN_ZOOM = 0.01;
const MAX_ZOOM = 100;
const MAX_COORDINATE = 1_000_000_000;

const DEFAULT_PAN_DURATION = 1000;
const DEFAULT_ZOOM_DURATION = 1000;
const DEFAULT_SHAKE_DURATION = 100;
const DEFAULT_SHAKE_INTENSITY = 0.05;
const DEFAULT_FLASH_DURATION = 250;
const DEFAULT_FADE_DURATION = 1000;
const DEFAULT_RESET_DURATION = 1000;

function normalizeCommandArgs(args: unknown): Record<string, unknown> {
  if (args !== null && typeof args === 'object' && !Array.isArray(args)) {
    return args as Record<string, unknown>;
  }
  return {};
}

function resolveFallbackTimeout(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  return DEFAULT_FALLBACK_TIMEOUT_MS;
}

function resolveDuration(value: unknown, fallback: number): number {
  return clampNumber(value, fallback, 0, MAX_DURATION_MS);
}

function readRuntimeNumber(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    return Number(value);
  }
  return Number.NaN;
}

function sanitizeZoom(value: unknown, fallback: number): number {
  const parsed = readRuntimeNumber(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return clampNumber(parsed, fallback, MIN_ZOOM, MAX_ZOOM);
}

function resolveFadeDirection(value: unknown): CutsceneFadeDirection {
  if (typeof value === 'string' && value.trim().toLowerCase() === 'in') {
    return 'in';
  }
  return 'out';
}

/**
 * 通用 Phaser 剧情演出导演。
 *
 * 负责按内容包中的 cutscene command 步骤顺序执行镜头运镜、震动、闪白、
 * 淡入淡出与等待，并允许宿主注册自定义命令（如刷新地图、播放音频等）。
 * 所有命令都不会向调用方抛出未捕获错误；相机缓动回调丢失时会由兜底超时结束，
 * 避免场景切换后 Promise 永远 pending。
 */
export class PhaserCutsceneDirector {
  readonly scene: Phaser.Scene;

  private readonly camera: Phaser.Cameras.Scene2D.Camera | undefined;
  private readonly initialScrollX: number;
  private readonly initialScrollY: number;
  private readonly initialZoom: number;
  private readonly fallbackTimeoutMs: number;
  private readonly commands = new Map<string, CutsceneCommandHandler>();

  constructor(scene: Phaser.Scene, options: PhaserCutsceneDirectorOptions = {}) {
    this.scene = scene;
    const camera = (scene as Phaser.Scene | undefined)?.cameras?.main;
    this.camera = camera;
    // 捕获构造时的相机初始位置；resetCamera 使用这组快照，而非后续被剧情改变的值
    this.initialScrollX = clampNumber(camera?.scrollX, 0, -MAX_COORDINATE, MAX_COORDINATE);
    this.initialScrollY = clampNumber(camera?.scrollY, 0, -MAX_COORDINATE, MAX_COORDINATE);
    this.initialZoom = sanitizeZoom(camera?.zoom, 1);
    this.fallbackTimeoutMs = resolveFallbackTimeout(options.fallbackTimeoutMs);

    const commands = options.commands;
    if (commands !== undefined) {
      for (const [name, handler] of Object.entries(commands)) {
        if (typeof handler !== 'function') {
          continue;
        }
        const key = name.trim();
        if (key !== '') {
          this.commands.set(key, handler);
        }
      }
    }
  }

  /** 注册自定义命令；同名时覆盖内置命令或其他自定义命令。 */
  registerCommand(name: string, handler: CutsceneCommandHandler): void {
    if (typeof name !== 'string' || name.trim() === '' || typeof handler !== 'function') {
      console.warn('[rpg-phaser-cutscene] 命令注册失败：命令名或处理函数无效');
      return;
    }
    this.commands.set(name.trim(), handler);
  }

  /**
   * 执行一条演出命令。
   * 自定义命令优先于内置命令；未知命令仅告警并立即完成；任何错误都会被捕获，
   * 保证返回的 Promise 始终 resolve。
   */
  async run(command: string, args: Record<string, unknown> = {}): Promise<void> {
    const name = typeof command === 'string' ? command.trim() : '';
    const normalizedArgs = normalizeCommandArgs(args);

    if (name === '') {
      console.warn('[rpg-phaser-cutscene] 命令名为空，已忽略');
      return;
    }

    const customHandler = this.commands.get(name);
    if (customHandler !== undefined) {
      await this.invokeCustomCommand(name, customHandler, normalizedArgs);
      return;
    }

    try {
      switch (name) {
        case 'camera.pan':
        case 'camera.move':
          await this.handleCameraPan(normalizedArgs);
          return;
        case 'camera.zoom':
          await this.handleCameraZoom(normalizedArgs);
          return;
        case 'camera.shake':
          await this.handleCameraShake(normalizedArgs);
          return;
        case 'camera.flash':
          await this.handleCameraFlash(normalizedArgs);
          return;
        case 'camera.fade':
          await this.handleCameraFade(normalizedArgs);
          return;
        case 'camera.reset':
          await this.handleCameraReset(normalizedArgs);
          return;
        case 'wait':
          await this.handleWait(normalizedArgs);
          return;
        default:
          console.warn(`[rpg-phaser-cutscene] 未知命令 "${name}"，已立即跳过`);
          return;
      }
    } catch (error) {
      console.error(`[rpg-phaser-cutscene] 内置命令 "${name}" 执行失败`, error);
    }
  }

  /** 镜头聚焦到世界坐标 (x, y)，可选同时缩放到 zoom。 */
  async focus(x: number, y: number, options: CutsceneFocusOptions = {}): Promise<void> {
    const targetX = clampNumber(x, this.currentScrollX(), -MAX_COORDINATE, MAX_COORDINATE);
    const targetY = clampNumber(y, this.currentScrollY(), -MAX_COORDINATE, MAX_COORDINATE);
    const duration = resolveDuration(options.duration, DEFAULT_PAN_DURATION);
    const ease = parseCutsceneEase(options.ease, 'Linear');
    const force = options.force ?? true;

    const tasks: Promise<void>[] = [
      this.panTo(targetX, targetY, duration, ease, force),
    ];
    if (options.zoom !== undefined) {
      const targetZoom = sanitizeZoom(options.zoom, this.currentZoom());
      tasks.push(this.zoomTo(targetZoom, duration, ease, force));
    }
    await Promise.all(tasks);
  }

  /** 平移镜头（目标坐标语义与 Phaser camera.pan 一致）。 */
  async pan(x: number, y: number, options: CutsceneCameraOptions = {}): Promise<void> {
    const targetX = clampNumber(x, this.currentScrollX(), -MAX_COORDINATE, MAX_COORDINATE);
    const targetY = clampNumber(y, this.currentScrollY(), -MAX_COORDINATE, MAX_COORDINATE);
    const duration = resolveDuration(options.duration, DEFAULT_PAN_DURATION);
    const ease = parseCutsceneEase(options.ease, 'Linear');
    const force = options.force ?? true;
    await this.panTo(targetX, targetY, duration, ease, force);
  }

  /** 缩放镜头到指定倍率。 */
  async zoom(zoomValue: number, options: CutsceneCameraOptions = {}): Promise<void> {
    const targetZoom = sanitizeZoom(zoomValue, this.currentZoom());
    const duration = resolveDuration(options.duration, DEFAULT_ZOOM_DURATION);
    const ease = parseCutsceneEase(options.ease, 'Linear');
    const force = options.force ?? true;
    await this.zoomTo(targetZoom, duration, ease, force);
  }

  /** 镜头震动；等待震动结束（callback 或兜底超时）。 */
  async shake(options: CutsceneShakeOptions = {}): Promise<void> {
    const camera = this.camera;
    if (camera === undefined || typeof camera.shake !== 'function') {
      return;
    }
    const duration = resolveDuration(options.duration, DEFAULT_SHAKE_DURATION);
    const intensity = clampNumber(options.intensity, DEFAULT_SHAKE_INTENSITY, 0, 1);
    const force = options.force === true;

    await this.runCameraEffect(duration, (onProgress) => {
      camera.shake(
        duration,
        intensity,
        force,
        (_camera: Phaser.Cameras.Scene2D.Camera, progress: number) => onProgress(progress),
        this.scene,
      );
    });
  }

  /** 全屏闪白/闪色；颜色缺省为白色，等待闪烁结束。 */
  async flash(options: CutsceneFlashOptions = {}): Promise<void> {
    const camera = this.camera;
    if (camera === undefined || typeof camera.flash !== 'function') {
      return;
    }
    const duration = resolveDuration(options.duration, DEFAULT_FLASH_DURATION);
    const color = parseCutsceneColor(options.color, DEFAULT_CUTSCENE_COLOR);
    const [red, green, blue] = colorToRgb(color);
    const force = options.force === true;

    await this.runCameraEffect(duration, (onProgress) => {
      camera.flash(
        duration,
        red,
        green,
        blue,
        force,
        (_camera: Phaser.Cameras.Scene2D.Camera, progress: number) => onProgress(progress),
        this.scene,
      );
    });
  }

  /** 镜头淡出（默认）或淡入；颜色缺省为白色，等待淡入淡出结束。 */
  async fade(options: CutsceneFadeOptions = {}): Promise<void> {
    const camera = this.camera;
    if (camera === undefined) {
      return;
    }
    const direction = resolveFadeDirection(options.direction);
    const duration = resolveDuration(options.duration, DEFAULT_FADE_DURATION);
    const color = parseCutsceneColor(options.color, DEFAULT_CUTSCENE_COLOR);
    const [red, green, blue] = colorToRgb(color);

    if (direction === 'in') {
      if (typeof camera.fadeIn !== 'function') {
        return;
      }
      await this.runCameraEffect(duration, (onProgress) => {
        camera.fadeIn(
          duration,
          red,
          green,
          blue,
          (_camera: Phaser.Cameras.Scene2D.Camera, progress: number) => onProgress(progress),
          this.scene,
        );
      });
      return;
    }

    if (typeof camera.fadeOut !== 'function') {
      return;
    }
    await this.runCameraEffect(duration, (onProgress) => {
      camera.fadeOut(
        duration,
        red,
        green,
        blue,
        (_camera: Phaser.Cameras.Scene2D.Camera, progress: number) => onProgress(progress),
        this.scene,
      );
    });
  }

  /** 回到构造时保存的初始 scroll / zoom；pan 与 zoomTo 并行执行并等待完成。 */
  async resetCamera(options: CutsceneResetOptions = {}): Promise<void> {
    const camera = this.camera;
    if (camera === undefined) {
      return;
    }

    if (options.resetFX === true) {
      try {
        if (typeof camera.resetFX === 'function') {
          camera.resetFX();
        }
      } catch (error) {
        console.warn('[rpg-phaser-cutscene] camera.resetFX 调用失败', error);
      }
    }

    const duration = resolveDuration(options.duration, DEFAULT_RESET_DURATION);
    const ease = parseCutsceneEase(options.ease, 'Linear');
    await Promise.all([
      this.panTo(this.initialScrollX, this.initialScrollY, duration, ease, true),
      this.zoomTo(this.initialZoom, duration, ease, true),
    ]);
  }

  /** 延时等待；优先使用 scene.time.delayedCall，不可用时回退 setTimeout。 */
  async wait(duration: number): Promise<void> {
    const ms = resolveDuration(duration, 0);
    if (ms <= 0) {
      return;
    }

    const time = (this.scene as Phaser.Scene | undefined)?.time;
    if (time !== undefined && typeof time.delayedCall === 'function') {
      await new Promise<void>((resolve) => {
        try {
          time.delayedCall(ms, () => resolve());
        } catch (error) {
          console.warn('[rpg-phaser-cutscene] scene.time.delayedCall 调用失败，改用 setTimeout', error);
          setTimeout(resolve, ms);
        }
      });
      return;
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  private async handleCameraPan(args: Record<string, unknown>): Promise<void> {
    const x = clampNumber(args.x, this.currentScrollX(), -MAX_COORDINATE, MAX_COORDINATE);
    const y = clampNumber(args.y, this.currentScrollY(), -MAX_COORDINATE, MAX_COORDINATE);
    const duration = resolveDuration(args.duration, DEFAULT_PAN_DURATION);
    const ease = parseCutsceneEase(args.ease, 'Linear');
    await this.panTo(x, y, duration, ease, true);
  }

  private async handleCameraZoom(args: Record<string, unknown>): Promise<void> {
    const fallbackZoom = this.currentZoom();
    const targetZoom = sanitizeZoom(args.zoom, fallbackZoom);
    const duration = resolveDuration(args.duration, DEFAULT_ZOOM_DURATION);
    const ease = parseCutsceneEase(args.ease, 'Linear');
    await this.zoomTo(targetZoom, duration, ease, true);
  }

  private async handleCameraShake(args: Record<string, unknown>): Promise<void> {
    await this.shake({
      duration: resolveDuration(args.duration, DEFAULT_SHAKE_DURATION),
      intensity: clampNumber(args.intensity, DEFAULT_SHAKE_INTENSITY, 0, 1),
      force: args.force === true,
    });
  }

  private async handleCameraFlash(args: Record<string, unknown>): Promise<void> {
    await this.flash({
      duration: resolveDuration(args.duration, DEFAULT_FLASH_DURATION),
      color: parseCutsceneColor(args.color, DEFAULT_CUTSCENE_COLOR),
      force: args.force === true,
    });
  }

  private async handleCameraFade(args: Record<string, unknown>): Promise<void> {
    await this.fade({
      direction: resolveFadeDirection(args.direction),
      duration: resolveDuration(args.duration, DEFAULT_FADE_DURATION),
      color: parseCutsceneColor(args.color, DEFAULT_CUTSCENE_COLOR),
      force: args.force === true,
    });
  }

  private async handleCameraReset(args: Record<string, unknown>): Promise<void> {
    await this.resetCamera({
      duration: resolveDuration(args.duration, DEFAULT_RESET_DURATION),
      ease: parseCutsceneEase(args.ease, 'Linear'),
      resetFX: args.resetFX === true,
    });
  }

  private async handleWait(args: Record<string, unknown>): Promise<void> {
    await this.wait(resolveDuration(args.duration, 0));
  }

  private async invokeCustomCommand(
    name: string,
    handler: CutsceneCommandHandler,
    args: Record<string, unknown>,
  ): Promise<void> {
    try {
      await handler(args, { scene: this.scene, director: this });
    } catch (error) {
      console.error(`[rpg-phaser-cutscene] 自定义命令 "${name}" 执行失败`, error);
    }
  }

  private async panTo(
    x: number,
    y: number,
    duration: number,
    ease: string,
    force: boolean,
  ): Promise<void> {
    const camera = this.camera;
    if (camera === undefined || typeof camera.pan !== 'function') {
      return;
    }
    await this.runCameraEffect(duration, (onProgress) => {
      camera.pan(
        x,
        y,
        duration,
        ease,
        force,
        (_camera: Phaser.Cameras.Scene2D.Camera, progress: number) => onProgress(progress),
        this.scene,
      );
    });
  }

  private async zoomTo(
    targetZoom: number,
    duration: number,
    ease: string,
    force: boolean,
  ): Promise<void> {
    const camera = this.camera;
    if (camera === undefined || typeof camera.zoomTo !== 'function') {
      return;
    }
    await this.runCameraEffect(duration, (onProgress) => {
      camera.zoomTo(
        targetZoom,
        duration,
        ease,
        force,
        (_camera: Phaser.Cameras.Scene2D.Camera, progress: number) => onProgress(progress),
        this.scene,
      );
    });
  }

  /**
   * 等待 Phaser 相机缓动完成。
   * Phaser 的相机回调每帧触发一次，只有 progress 到达 1（或轻量替身无参回调）才结束；
   * 额外设置 duration + fallbackTimeoutMs（至少 50ms）的真实计时器兜底，
   * 防止场景切换或缓动被取消后 Promise 永远 pending。
   */
  private runCameraEffect(
    duration: number,
    start: (onProgress: (progress?: number) => void) => void,
  ): Promise<void> {
    if (duration <= 0) {
      try {
        start(() => {
          // duration <= 0 时立即完成，无需等待相机回调
        });
      } catch (error) {
        console.warn('[rpg-phaser-cutscene] 相机演出启动失败', error);
      }
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      let settled = false;
      let timeoutId: ReturnType<typeof setTimeout> | undefined;

      const finish = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
          timeoutId = undefined;
        }
        resolve();
      };

      timeoutId = setTimeout(
        finish,
        Math.max(MIN_FALLBACK_TIMEOUT_MS, duration + this.fallbackTimeoutMs),
      );

      const onProgress = (progress?: number): void => {
        if (typeof progress === 'number' && progress < 1) {
          return;
        }
        finish();
      };

      try {
        start(onProgress);
      } catch (error) {
        console.warn('[rpg-phaser-cutscene] 相机演出启动失败', error);
        finish();
      }
    });
  }

  private currentScrollX(): number {
    return clampNumber(
      this.camera?.scrollX,
      this.initialScrollX,
      -MAX_COORDINATE,
      MAX_COORDINATE,
    );
  }

  private currentScrollY(): number {
    return clampNumber(
      this.camera?.scrollY,
      this.initialScrollY,
      -MAX_COORDINATE,
      MAX_COORDINATE,
    );
  }

  private currentZoom(): number {
    return sanitizeZoom(this.camera?.zoom, this.initialZoom);
  }
}
