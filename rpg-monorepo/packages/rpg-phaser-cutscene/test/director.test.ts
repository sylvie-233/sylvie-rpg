import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PhaserCutsceneDirector } from '../src/director';
import type { CutsceneCommandContext } from '../src/director';
import {
  clampNumber,
  colorToRgb,
  DEFAULT_CUTSCENE_COLOR,
  parseCutsceneColor,
  parseCutsceneEase,
} from '../src/helpers';

type FireCallback = (callback: unknown, camera: unknown, progress: number) => void;

const fireCallback: FireCallback = (callback, camera, progress) => {
  if (typeof callback === 'function') {
    (callback as (target: unknown, value: number) => void)(camera, progress);
  }
};

function createFakeCamera(initial: {
  scrollX?: number;
  scrollY?: number;
  zoom?: number;
} = {}) {
  const camera = {
    scrollX: initial.scrollX ?? 30,
    scrollY: initial.scrollY ?? 40,
    zoom: initial.zoom ?? 1.25,
    pan: vi.fn(),
    zoomTo: vi.fn(),
    shake: vi.fn(),
    flash: vi.fn(),
    fadeOut: vi.fn(),
    fadeIn: vi.fn(),
    resetFX: vi.fn(),
  };

  camera.pan.mockImplementation(
    (
      x: unknown,
      y: unknown,
      _duration: unknown,
      _ease: unknown,
      _force: unknown,
      callback?: unknown,
    ) => {
      if (typeof x === 'number') {
        camera.scrollX = x;
      }
      if (typeof y === 'number') {
        camera.scrollY = y;
      }
      fireCallback(callback, camera, 1);
      return camera;
    },
  );

  camera.zoomTo.mockImplementation(
    (
      zoom: unknown,
      _duration: unknown,
      _ease: unknown,
      _force: unknown,
      callback?: unknown,
    ) => {
      if (typeof zoom === 'number') {
        camera.zoom = zoom;
      }
      fireCallback(callback, camera, 1);
      return camera;
    },
  );

  camera.shake.mockImplementation(
    (
      _duration: unknown,
      _intensity: unknown,
      _force: unknown,
      callback?: unknown,
    ) => {
      fireCallback(callback, camera, 1);
      return camera;
    },
  );

  camera.flash.mockImplementation(
    (
      _duration: unknown,
      _red: unknown,
      _green: unknown,
      _blue: unknown,
      _force: unknown,
      callback?: unknown,
    ) => {
      fireCallback(callback, camera, 1);
      return camera;
    },
  );

  const fadeImplementation = (
    _duration: unknown,
    _red: unknown,
    _green: unknown,
    _blue: unknown,
    callback?: unknown,
  ) => {
    fireCallback(callback, camera, 1);
    return camera;
  };
  camera.fadeOut.mockImplementation(fadeImplementation);
  camera.fadeIn.mockImplementation(fadeImplementation);
  camera.resetFX.mockImplementation(() => camera);

  return camera;
}

function createFakeScene(options: {
  withTime?: boolean;
  delayedCall?: ReturnType<typeof vi.fn>;
  camera?: ReturnType<typeof createFakeCamera>;
} = {}) {
  const camera = options.camera ?? createFakeCamera();
  const delayedCall =
    options.delayedCall ??
    vi.fn((_delay: number, callback: () => void) => {
      callback();
      return { remove: vi.fn() };
    });
  const scene = {
    cameras: { main: camera },
    ...(options.withTime === false ? {} : { time: { delayedCall } }),
  } as unknown as Phaser.Scene;
  return { scene, camera, delayedCall };
}

function expectResolvesQuickly(promise: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('命令未在预期时间内完成')), 120);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('纯辅助函数', () => {
  it('clampNumber 校验有限数值并夹在范围内', () => {
    expect(clampNumber(5, 1, 0, 10)).toBe(5);
    expect(clampNumber(20, 1, 0, 10)).toBe(10);
    expect(clampNumber(-20, 1, 0, 10)).toBe(0);
    expect(clampNumber('7.5', 1, 0, 10)).toBe(7.5);
    expect(clampNumber('abc', 4, 0, 10)).toBe(4);
    expect(clampNumber(undefined, 4, 0, 10)).toBe(4);
    expect(clampNumber(Number.NaN, 4, 0, 10)).toBe(4);
    expect(clampNumber(Number.POSITIVE_INFINITY, 4, 0, 10)).toBe(4);
    expect(clampNumber(true, 4, 0, 10)).toBe(4);
    expect(clampNumber('', 4, 0, 10)).toBe(4);
    expect(clampNumber(500, 0, 0, 600_000)).toBe(500);
  });

  it('parseCutsceneColor 支持十六进制、数字与 RGB 三元组', () => {
    expect(parseCutsceneColor('#ff8800')).toBe(0xff8800);
    expect(parseCutsceneColor('#F80')).toBe(0xff8800);
    expect(parseCutsceneColor('  #123456  ')).toBe(0x123456);
    expect(parseCutsceneColor(0xabcdef)).toBe(0xabcdef);
    expect(parseCutsceneColor([255, 136, 0])).toBe(0xff8800);
    expect(parseCutsceneColor([300, -20, 128])).toBe(0xff0080);
    expect(parseCutsceneColor(0)).toBe(0);
  });

  it('parseCutsceneColor 对非法输入回退到白色或指定 fallback', () => {
    const invalidValues: unknown[] = [
      undefined,
      null,
      '',
      'red',
      '#12',
      '#1234',
      '#gggggg',
      '123456',
      -1,
      0x1000000,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      [1, 2],
      [1, 2, 'x'],
      [1, 2, 3, 4],
      {},
      true,
    ];
    for (const invalid of invalidValues) {
      expect(parseCutsceneColor(invalid)).toBe(DEFAULT_CUTSCENE_COLOR);
      expect(parseCutsceneColor(invalid, 0x112233)).toBe(0x112233);
    }
    expect(parseCutsceneColor('bad', Number.NaN)).toBe(DEFAULT_CUTSCENE_COLOR);
    expect(colorToRgb(0x123456)).toEqual([0x12, 0x34, 0x56]);
    expect(colorToRgb(-10)).toEqual([255, 255, 255]);
  });

  it('parseCutsceneEase 仅接受 Phaser EaseMap 名称', () => {
    expect(parseCutsceneEase('Sine.easeInOut')).toBe('Sine.easeInOut');
    expect(parseCutsceneEase(' Linear ')).toBe('Linear');
    expect(parseCutsceneEase('NotAnEase')).toBe('Linear');
    expect(parseCutsceneEase(undefined)).toBe('Linear');
    expect(parseCutsceneEase(123)).toBe('Linear');
    expect(parseCutsceneEase('bad', 'Cubic.easeOut')).toBe('Cubic.easeOut');
    expect(parseCutsceneEase('bad', 'nope')).toBe('Linear');
  });
});

describe('内置相机命令', () => {
  it('构造时保存初始相机位置，camera.pan 调用 pan 并传递校验后的参数', async () => {
    const { scene, camera } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);
    expect(camera.scrollX).toBe(30);
    expect(camera.scrollY).toBe(40);
    expect(camera.zoom).toBe(1.25);

    await director.run('camera.pan', {
      x: 120,
      y: 80,
      duration: 400,
      ease: 'Sine.easeInOut',
    });

    expect(camera.pan).toHaveBeenCalledWith(
      120,
      80,
      400,
      'Sine.easeInOut',
      true,
      expect.any(Function),
      scene,
    );
  });

  it('camera.move 是 camera.pan 的别名并支持默认参数', async () => {
    const { scene, camera } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);

    await director.run('camera.move', { x: 50, y: 60 });

    expect(camera.pan).toHaveBeenCalledWith(
      50,
      60,
      1000,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );
  });

  it('camera.pan 对非法坐标/时长/缓动使用安全回退', async () => {
    const { scene, camera } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);

    await director.run('camera.pan', {
      x: 'not-a-number',
      y: null,
      duration: 'bad',
      ease: 'MysteryEase',
    });

    expect(camera.pan).toHaveBeenCalledWith(
      30,
      40,
      1000,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );

    camera.pan.mockClear();
    await director.run('camera.pan', { x: 10, y: 20, duration: -50 });
    expect(camera.pan).toHaveBeenCalledWith(
      10,
      20,
      0,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );
  });

  it('camera.zoom 调用 zoomTo，缺省/非法值回退当前倍率', async () => {
    const { scene, camera } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);

    await director.run('camera.zoom', {
      zoom: 2,
      duration: 300,
      ease: 'Cubic.easeInOut',
    });
    expect(camera.zoomTo).toHaveBeenCalledWith(
      2,
      300,
      'Cubic.easeInOut',
      true,
      expect.any(Function),
      scene,
    );

    camera.zoom = 1.5;
    camera.zoomTo.mockClear();
    await director.run('camera.zoom', { zoom: 'oops', duration: 'oops', ease: 'oops' });
    expect(camera.zoomTo).toHaveBeenCalledWith(
      1.5,
      1000,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );

    camera.zoomTo.mockClear();
    await director.run('camera.zoom', { zoom: 0 });
    expect(camera.zoomTo).toHaveBeenCalledWith(
      1.5,
      1000,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );
  });

  it('camera.shake 调用 shake 并校验时长与强度', async () => {
    const { scene, camera } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);

    await director.run('camera.shake', { duration: 250, intensity: 0.02 });
    expect(camera.shake).toHaveBeenCalledWith(
      250,
      0.02,
      false,
      expect.any(Function),
      scene,
    );

    camera.shake.mockClear();
    await director.run('camera.shake', { duration: 'bad', intensity: 'bad' });
    expect(camera.shake).toHaveBeenCalledWith(
      100,
      0.05,
      false,
      expect.any(Function),
      scene,
    );

    camera.shake.mockClear();
    await director.run('camera.shake', { intensity: 5 });
    expect(camera.shake).toHaveBeenCalledWith(
      100,
      1,
      false,
      expect.any(Function),
      scene,
    );
  });

  it('camera.flash 调用 flash 并解析颜色与 force', async () => {
    const { scene, camera } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);

    await director.run('camera.flash', {
      duration: 180,
      color: '#f00',
      force: true,
    });
    expect(camera.flash).toHaveBeenCalledWith(
      180,
      255,
      0,
      0,
      true,
      expect.any(Function),
      scene,
    );

    camera.flash.mockClear();
    await director.run('camera.flash', {});
    expect(camera.flash).toHaveBeenCalledWith(
      250,
      255,
      255,
      255,
      false,
      expect.any(Function),
      scene,
    );

    camera.flash.mockClear();
    await director.run('camera.flash', {
      color: [0, 128, 255],
      duration: 'bad',
    });
    expect(camera.flash).toHaveBeenCalledWith(
      250,
      0,
      128,
      255,
      false,
      expect.any(Function),
      scene,
    );
  });

  it('camera.fade 根据 direction 调用 fadeOut/fadeIn 并解析颜色', async () => {
    const { scene, camera } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);

    await director.run('camera.fade', {});
    expect(camera.fadeOut).toHaveBeenCalledWith(
      1000,
      255,
      255,
      255,
      expect.any(Function),
      scene,
    );

    camera.fadeIn.mockClear();
    await director.run('camera.fade', {
      direction: 'in',
      duration: 320,
      color: '#123456',
      force: true,
    });
    expect(camera.fadeIn).toHaveBeenCalledWith(
      320,
      0x12,
      0x34,
      0x56,
      expect.any(Function),
      scene,
    );

    camera.fadeOut.mockClear();
    await director.run('camera.fade', { direction: 'sideways', duration: 'bad' });
    expect(camera.fadeOut).toHaveBeenCalledWith(
      1000,
      255,
      255,
      255,
      expect.any(Function),
      scene,
    );
  });

  it('camera.reset 恢复初始 scroll/zoom 并按需调用 resetFX', async () => {
    const { scene, camera } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);
    camera.scrollX = 999;
    camera.scrollY = 777;
    camera.zoom = 3;

    await director.run('camera.reset', { duration: 500, ease: 'Quad.easeOut' });

    expect(camera.pan).toHaveBeenCalledWith(
      30,
      40,
      500,
      'Quad.easeOut',
      true,
      expect.any(Function),
      scene,
    );
    expect(camera.zoomTo).toHaveBeenCalledWith(
      1.25,
      500,
      'Quad.easeOut',
      true,
      expect.any(Function),
      scene,
    );
    expect(camera.resetFX).not.toHaveBeenCalled();

    camera.resetFX.mockClear();
    camera.pan.mockClear();
    camera.zoomTo.mockClear();
    await director.run('camera.reset', { duration: 0, resetFX: true });
    expect(camera.resetFX).toHaveBeenCalledTimes(1);
    expect(camera.pan).toHaveBeenCalledWith(
      30,
      40,
      0,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );
    expect(camera.zoomTo).toHaveBeenCalledWith(
      1.25,
      0,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );
  });

  it('可复用方法 pan / zoom / shake / flash / fade / focus / resetCamera', async () => {
    const { scene, camera } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);

    await director.pan(10, 20, { duration: 100, ease: 'Linear' });
    expect(camera.pan).toHaveBeenLastCalledWith(
      10,
      20,
      100,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );

    await director.zoom(2, { duration: 100 });
    expect(camera.zoomTo).toHaveBeenLastCalledWith(
      2,
      100,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );

    await director.shake({ duration: 120, intensity: 0.03 });
    expect(camera.shake).toHaveBeenLastCalledWith(
      120,
      0.03,
      false,
      expect.any(Function),
      scene,
    );

    await director.flash({ duration: 120, color: 0x00ff00 });
    expect(camera.flash).toHaveBeenLastCalledWith(
      120,
      0,
      255,
      0,
      false,
      expect.any(Function),
      scene,
    );

    await director.fade({ direction: 'out', duration: 120, color: '#000000' });
    expect(camera.fadeOut).toHaveBeenLastCalledWith(
      120,
      0,
      0,
      0,
      expect.any(Function),
      scene,
    );

    camera.pan.mockClear();
    camera.zoomTo.mockClear();
    await director.focus(200, 300, {
      duration: 200,
      ease: 'Sine.easeOut',
      zoom: 1.8,
    });
    expect(camera.pan).toHaveBeenCalledWith(
      200,
      300,
      200,
      'Sine.easeOut',
      true,
      expect.any(Function),
      scene,
    );
    expect(camera.zoomTo).toHaveBeenCalledWith(
      1.8,
      200,
      'Sine.easeOut',
      true,
      expect.any(Function),
      scene,
    );

    camera.pan.mockClear();
    camera.zoomTo.mockClear();
    await director.focus(5, 6);
    expect(camera.pan).toHaveBeenCalledTimes(1);
    expect(camera.zoomTo).not.toHaveBeenCalled();

    camera.pan.mockClear();
    camera.zoomTo.mockClear();
    await director.resetCamera({ duration: 0 });
    expect(camera.pan).toHaveBeenCalledTimes(1);
    expect(camera.zoomTo).toHaveBeenCalledTimes(1);
  });
});

describe('等待与兜底', () => {
  it('wait 优先使用 scene.time.delayedCall', async () => {
    let fire: (() => void) | undefined;
    const delayedCall = vi.fn((_delay: number, callback: () => void) => {
      fire = callback;
      return { remove: vi.fn() };
    });
    const { scene } = createFakeScene({ delayedCall });
    const director = new PhaserCutsceneDirector(scene);

    let resolved = false;
    const promise = director.run('wait', { duration: 250 }).then(() => {
      resolved = true;
    });
    expect(delayedCall).toHaveBeenCalledTimes(1);
    expect(delayedCall.mock.calls[0]?.[0]).toBe(250);
    expect(resolved).toBe(false);
    fire?.();
    await promise;
    expect(resolved).toBe(true);
  });

  it('wait 在缺少 scene.time 时回退 setTimeout，缺省/非正时长立即完成', async () => {
    vi.useFakeTimers();
    const { scene, delayedCall } = createFakeScene({ withTime: false });
    const director = new PhaserCutsceneDirector(scene);

    let resolved = false;
    const promise = director.run('wait', { duration: 120 }).then(() => {
      resolved = true;
    });
    await vi.advanceTimersByTimeAsync(119);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(resolved).toBe(true);
    expect(delayedCall).not.toHaveBeenCalled();

    await expectResolvesQuickly(director.run('wait', {}));
    await expectResolvesQuickly(director.run('wait', { duration: 0 }));
    await expectResolvesQuickly(director.run('wait', { duration: 'bad' }));
    await expectResolvesQuickly(director.run('wait', { duration: -100 }));
  });

  it('相机回调丢失时由 duration + fallbackTimeoutMs 兜底完成', async () => {
    vi.useFakeTimers();
    const { scene, camera } = createFakeScene();
    camera.pan.mockImplementation(() => camera);
    const director = new PhaserCutsceneDirector(scene, { fallbackTimeoutMs: 100 });

    let resolved = false;
    const promise = director.run('camera.pan', { x: 1, y: 2, duration: 200 }).then(() => {
      resolved = true;
    });

    await vi.advanceTimersByTimeAsync(299);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(resolved).toBe(true);
  });

  it('兜底超时至少 50ms 且默认 fallback 为 500ms', async () => {
    vi.useFakeTimers();
    const { scene, camera } = createFakeScene();
    camera.zoomTo.mockImplementation(() => camera);

    const minDirector = new PhaserCutsceneDirector(scene, { fallbackTimeoutMs: 0 });
    const minPromise = minDirector.run('camera.zoom', { zoom: 2, duration: 10 });
    let minResolved = false;
    void minPromise.then(() => {
      minResolved = true;
    });
    await vi.advanceTimersByTimeAsync(49);
    expect(minResolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await minPromise;
    expect(minResolved).toBe(true);

    const defaultDirector = new PhaserCutsceneDirector(scene);
    const defaultPromise = defaultDirector.run('camera.zoom', { zoom: 2, duration: 100 });
    let defaultResolved = false;
    void defaultPromise.then(() => {
      defaultResolved = true;
    });
    await vi.advanceTimersByTimeAsync(599);
    expect(defaultResolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await defaultPromise;
    expect(defaultResolved).toBe(true);
  });

  it('duration <= 0 时立即完成而不等待相机回调', async () => {
    const { scene, camera } = createFakeScene();
    camera.pan.mockImplementation(() => camera);
    const director = new PhaserCutsceneDirector(scene);

    await expectResolvesQuickly(director.run('camera.pan', { x: 5, y: 6, duration: 0 }));
    expect(camera.pan).toHaveBeenCalledWith(
      5,
      6,
      0,
      'Linear',
      true,
      expect.any(Function),
      scene,
    );

    camera.pan.mockClear();
    await expectResolvesQuickly(director.run('camera.pan', { x: 5, y: 6, duration: -10 }));
    expect(camera.pan).toHaveBeenCalledTimes(1);
  });

  it('相机方法抛出同步异常时不会让 run 抛出', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { scene, camera } = createFakeScene();
    camera.pan.mockImplementation(() => {
      throw new Error('camera pan failed');
    });
    const director = new PhaserCutsceneDirector(scene);

    await expect(director.run('camera.pan', { x: 1, y: 2, duration: 100 })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});

describe('自定义命令与容错', () => {
  it('构造选项中的自定义命令会覆盖内置命令并接收参数与上下文', async () => {
    const { scene, camera } = createFakeScene();
    const handler = vi.fn();
    const director = new PhaserCutsceneDirector(scene, {
      commands: {
        'camera.pan': handler,
        'custom.greet': handler,
      },
    });

    const args = { name: 'sylvie', repeat: 2 };
    await director.run('custom.greet', args);

    expect(camera.pan).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalledWith(args, { scene, director });

    await director.run('camera.pan', { x: 1, y: 2 });
    expect(camera.pan).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('registerCommand 可注册与覆盖命令，并忽略无效注册', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { scene } = createFakeScene();
    const first = vi.fn();
    const second = vi.fn();
    const director = new PhaserCutsceneDirector(scene);

    director.registerCommand('story.show', first);
    await director.run('story.show', { id: 'star' });
    expect(first).toHaveBeenCalledWith({ id: 'star' }, { scene, director });

    director.registerCommand('story.show', second);
    await director.run('story.show');
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith({}, { scene, director });

    director.registerCommand('', second);
    expect(warn).toHaveBeenCalled();
  });

  it('未知命令仅告警并立即完成', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { scene } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene);

    await expectResolvesQuickly(director.run('does.not.exist', { foo: 'bar' }));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('does.not.exist'));

    warn.mockClear();
    await expectResolvesQuickly(director.run(''));
    expect(warn).toHaveBeenCalled();
  });

  it('自定义命令抛出异常或 reject 时不会向外抛出', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { scene } = createFakeScene();
    const director = new PhaserCutsceneDirector(scene, {
      commands: {
        asyncBroken: async () => {
          throw new Error('async boom');
        },
        syncBroken: () => {
          throw new Error('sync boom');
        },
      },
    });

    await expect(director.run('asyncBroken')).resolves.toBeUndefined();
    await expect(director.run('syncBroken')).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledTimes(2);
  });

  it('非对象 args 会被归一化为空对象，缺少相机方法时安全跳过', async () => {
    const { scene } = createFakeScene();
    const partialScene = {
      cameras: { main: {} },
    } as unknown as Phaser.Scene;
    const director = new PhaserCutsceneDirector(partialScene);
    expect(scene).toBeDefined();

    await expect(
      director.run('camera.pan', null as unknown as Record<string, unknown>),
    ).resolves.toBeUndefined();
    await expect(director.run('camera.reset')).resolves.toBeUndefined();
    await expect(director.run('camera.fade', { direction: 'in' })).resolves.toBeUndefined();

    const handler = vi.fn((args: Record<string, unknown>) => {
      expect(args).toEqual({});
    });
    director.registerCommand('inspect', handler);
    await director.run('inspect', ['not', 'object'] as unknown as Record<string, unknown>);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('导出命令上下文类型可直接用于自定义处理器', async () => {
    const { scene, camera } = createFakeScene();
    const contexts: CutsceneCommandContext[] = [];
    const director = new PhaserCutsceneDirector(scene, {
      commands: {
        'camera.flash': (_args, context) => {
          contexts.push(context);
          void context.director;
        },
      },
    });
    await director.run('camera.flash', { color: '#ffffff' });
    expect(contexts).toHaveLength(1);
    expect(contexts[0]?.scene).toBe(scene);
    expect(contexts[0]?.director).toBe(director);
    expect(camera.flash).not.toHaveBeenCalled();
  });
});
