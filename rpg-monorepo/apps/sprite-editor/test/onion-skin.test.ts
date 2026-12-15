import { describe, expect, it } from 'vitest';

import {
  animationSequence,
  animationSettingLoops,
  onionSkinNeighbors,
  resolveAnimationOnionSkin,
  resolveOnionSkin,
} from '../src/lib/sprite-model';
import type { AtlasAnimationSettings } from '../src/lib/sprite-model';

interface PreviewFrame {
  name: string;
  rect: { x: number; y: number; w: number; h: number };
}

function frame(name: string, index: number): PreviewFrame {
  return { name, rect: { x: index * 16, y: 0, w: 16, h: 16 } };
}

describe('洋葱皮相邻帧计算', () => {
  it('循环序列首尾相接，非循环序列首尾不跨界', () => {
    expect(onionSkinNeighbors(0, 4, true)).toEqual({ previous: 3, next: 1 });
    expect(onionSkinNeighbors(1, 4, true)).toEqual({ previous: 0, next: 2 });
    expect(onionSkinNeighbors(3, 4, true)).toEqual({ previous: 2, next: 0 });

    expect(onionSkinNeighbors(0, 4, false)).toEqual({ previous: null, next: 1 });
    expect(onionSkinNeighbors(1, 4, false)).toEqual({ previous: 0, next: 2 });
    expect(onionSkinNeighbors(3, 4, false)).toEqual({ previous: 2, next: null });
  });

  it('空序列、单帧与越界索引不产生叠影', () => {
    expect(onionSkinNeighbors(0, 0, true)).toEqual({ previous: null, next: null });
    expect(onionSkinNeighbors(0, 1, true)).toEqual({ previous: null, next: null });
    expect(onionSkinNeighbors(0, 1, false)).toEqual({ previous: null, next: null });
    expect(onionSkinNeighbors(-1, 3, true)).toEqual({ previous: null, next: null });
    expect(onionSkinNeighbors(3, 3, true)).toEqual({ previous: null, next: null });
    expect(onionSkinNeighbors(1.5, 3, true)).toEqual({ previous: null, next: null });
  });

  it('解析子集 / 排除帧后的相邻帧索引', () => {
    const frames = [frame('walk-0', 0), frame('walk-2', 2), frame('walk-3', 3)];
    const looped = resolveOnionSkin(frames, 0, true);
    expect(looped.previous).toEqual({ index: 2, frame: frames[2] });
    expect(looped.next).toEqual({ index: 1, frame: frames[1] });
    expect(looped.looping).toBe(true);

    const nonLooped = resolveOnionSkin(frames, 0, false);
    expect(nonLooped.previous).toBeNull();
    expect(nonLooped.next).toEqual({ index: 1, frame: frames[1] });

    const last = resolveOnionSkin(frames, 2, false);
    expect(last.previous).toEqual({ index: 1, frame: frames[1] });
    expect(last.next).toBeNull();

    expect(resolveOnionSkin(frames, 5, true)).toMatchObject({
      previous: null,
      next: null,
    });
    expect(resolveOnionSkin([frames[0]!], 0, true)).toMatchObject({
      previous: null,
      next: null,
    });
  });

  it('按动画设置区分循环与非循环，并在切换动画组时跟随组内序列', () => {
    expect(animationSettingLoops(undefined)).toBe(true);
    expect(animationSettingLoops({ frameRate: 12 })).toBe(true);
    expect(animationSettingLoops({ repeat: -1 })).toBe(true);
    expect(animationSettingLoops({ repeat: 2 })).toBe(true);
    expect(animationSettingLoops({ repeat: 0 })).toBe(false);

    const frames = [
      frame('walk-0', 0),
      frame('walk-1', 1),
      frame('walk-2', 2),
      frame('idle-0', 3),
      frame('idle-1', 4),
      frame('idle-2', 5),
    ];
    const animations = {
      walk: ['walk-0', 'walk-1', 'walk-2'],
      idle: ['idle-0', 'idle-1', 'idle-2'],
    };
    const settings: AtlasAnimationSettings = {
      walk: { frameRate: 8, repeat: 0, yoyo: false },
      idle: { frameRate: 8, repeat: -1, yoyo: false },
    };

    const walkFirst = resolveAnimationOnionSkin(
      frames,
      animations,
      'walk',
      0,
      settings,
    );
    expect(walkFirst.looping).toBe(false);
    expect(walkFirst.previous).toBeNull();
    expect(walkFirst.next?.frame.name).toBe('walk-1');

    const walkLast = resolveAnimationOnionSkin(
      frames,
      animations,
      'walk',
      2,
      settings,
    );
    expect(walkLast.previous?.frame.name).toBe('walk-1');
    expect(walkLast.next).toBeNull();

    const idleFirst = resolveAnimationOnionSkin(
      frames,
      animations,
      'idle',
      0,
      settings,
    );
    expect(idleFirst.looping).toBe(true);
    expect(idleFirst.previous?.frame.name).toBe('idle-2');
    expect(idleFirst.next?.frame.name).toBe('idle-1');

    // 「全部帧」默认循环；组内顺序沿用动画定义，不按帧原始顺序。
    const allFrames = resolveAnimationOnionSkin(frames, animations, '', 0, settings);
    expect(allFrames.looping).toBe(true);
    expect(allFrames.previous?.frame.name).toBe('idle-2');
    expect(allFrames.next?.frame.name).toBe('walk-1');

    // 动画组内的帧顺序即使与原始帧顺序不同，洋葱皮也按组内序列取相邻帧。
    const reordered = {
      ...animations,
      walk: ['walk-2', 'walk-0', 'walk-1'],
    };
    const reorderedFirst = resolveAnimationOnionSkin(
      frames,
      reordered,
      'walk',
      0,
      settings,
    );
    expect(reorderedFirst.previous).toBeNull();
    expect(reorderedFirst.next?.frame.name).toBe('walk-0');

    expect(animationSequence(frames, animations, 'idle').map((f) => f.name)).toEqual([
      'idle-0',
      'idle-1',
      'idle-2',
    ]);
  });
});
