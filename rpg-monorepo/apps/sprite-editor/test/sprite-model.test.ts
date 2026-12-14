import { describe, expect, it } from 'vitest';

import {
  MAX_GRID_FRAMES,
  animationSequence,
  buildAtlasJson,
  detectSpriteRegions,
  gridFrameCount,
  gridFrames,
  groupAnimations,
  packFrames,
  sanitizeFrameName,
  validateAtlasDocument,
  reorderItems,
  uniqueFrameNames,
} from '../src/lib/sprite-model';

describe('精灵表模型', () => {
  it('按网格切分并处理间距/偏移', () => {
    const frames = gridFrames(70, 70, {
      frameWidth: 32,
      frameHeight: 32,
      offsetX: 2,
      offsetY: 2,
      gapX: 2,
      gapY: 2,
      columns: 2,
      rows: 2,
      prefix: 'hero',
    });
    expect(frames).toHaveLength(4);
    expect(frames[0]?.rect).toEqual({ x: 2, y: 2, w: 32, h: 32 });
    expect(frames[1]?.rect.x).toBe(36);
    expect(frames[2]?.name).toBe('hero_002');
  });

  it('自动检测透明背景上的连通区域', () => {
    const width = 12;
    const height = 8;
    const data = new Uint8ClampedArray(width * height * 4);
    const paint = (x: number, y: number): void => {
      const offset = (y * width + x) * 4;
      data[offset] = 255;
      data[offset + 3] = 255;
    };
    paint(1, 1);
    paint(2, 1);
    paint(1, 2);
    paint(8, 4);
    paint(9, 4);

    const regions = detectSpriteRegions(data, width, height, {
      alphaThreshold: 1,
      minWidth: 1,
      minHeight: 1,
    });
    expect(regions).toEqual([
      { x: 1, y: 1, w: 2, h: 2 },
      { x: 8, y: 4, w: 2, h: 1 },
    ]);
  });

  it('打包多帧并生成 atlas JSON', () => {
    const packed = packFrames(
      [
        { id: 'a', name: 'walk-0', width: 16, height: 16 },
        { id: 'b', name: 'walk-1', width: 16, height: 16 },
        { id: 'c', name: 'walk-2', width: 16, height: 16 },
      ],
      2,
      2,
    );
    expect(packed.width).toBe(36);
    expect(packed.height).toBe(36);
    expect(packed.frames[2]?.x).toBe(2);
    expect(packed.frames[2]?.y).toBe(20);

    const json = buildAtlasJson(
      packed.frames.map((frame) => ({
        name: frame.name,
        x: frame.x,
        y: frame.y,
        w: frame.width,
        h: frame.height,
      })),
      'hero.png',
      packed.width,
      packed.height,
      { walk: ['walk-0', 'walk-1', 'walk-2'] },
    );
    expect(json.meta.image).toBe('hero.png');
    expect(json.frames['walk-1']?.frame).toEqual({ x: 20, y: 2, w: 16, h: 16 });
    expect(json.animations?.walk).toEqual(['walk-0', 'walk-1', 'walk-2']);
  });

  it('生成安全且唯一的帧名与动画分组', () => {
    const names = uniqueFrameNames(['hero walk 0', 'hero walk 0', 'hero-walk-1']);
    expect(names).toEqual(['hero_walk_0', 'hero_walk_0_2', 'hero-walk-1']);
    expect(groupAnimations(['walk-0', 'walk-1', 'idle'])).toEqual({
      walk: ['walk-0', 'walk-1'],
    });
  });

  it('把不同尺寸帧归一化到统一源画布', () => {
    const frames = [
      { name: 'a', x: 0, y: 0, w: 16, h: 12 },
      { name: 'b', x: 16, y: 0, w: 24, h: 20 },
    ];
    const bottom = buildAtlasJson(frames, 'hero.png', 64, 32, undefined, {
      anchor: 'bottom-center',
    });
    expect(bottom.frames.a?.sourceSize).toEqual({ w: 24, h: 20 });
    expect(bottom.frames.a?.spriteSourceSize).toEqual({
      x: 4,
      y: 8,
      w: 16,
      h: 12,
    });
    expect(bottom.frames.a?.trimmed).toBe(true);
    expect(bottom.frames.b?.trimmed).toBe(false);

    const centered = buildAtlasJson(frames, 'hero.png', 64, 32, undefined, {
      anchor: 'center',
    });
    expect(centered.frames.a?.spriteSourceSize.y).toBe(4);

    const topLeft = buildAtlasJson(frames, 'hero.png', 64, 32);
    expect(topLeft.frames.a?.spriteSourceSize.x).toBe(0);
    expect(topLeft.frames.a?.spriteSourceSize.y).toBe(0);
    expect(topLeft.frames.a?.sourceSize).toEqual({ w: 24, h: 20 });

    const raw = buildAtlasJson(frames, 'hero.png', 64, 32, undefined, {
      align: false,
    });
    expect(raw.frames.a?.sourceSize).toEqual({ w: 16, h: 12 });
    expect(raw.frames.a?.trimmed).toBe(false);
  });

  it('重排帧顺序并按动画组筛选序列', () => {
    const frames = [
      { name: 'hero_000' },
      { name: 'hero_001' },
      { name: 'hero_002' },
      { name: 'enemy_000' },
    ];
    const moved = reorderItems(frames, 3, 0);
    expect(moved.map((frame) => frame.name)).toEqual([
      'enemy_000',
      'hero_000',
      'hero_001',
      'hero_002',
    ]);
    expect(reorderItems(frames, -1, 2).map((frame) => frame.name)).toEqual(
      frames.map((frame) => frame.name),
    );
    const animations = {
      hero: ['hero_001', 'hero_000', 'hero_002'],
      missing: ['ghost_000'],
    };
    expect(animationSequence(frames, animations, 'hero').map((f) => f.name)).toEqual([
      'hero_001',
      'hero_000',
      'hero_002',
    ]);
    expect(animationSequence(frames, animations, 'missing')).toEqual([]);
    expect(animationSequence(frames, animations, '')).toEqual(frames);
  });

  it('校验图集帧边界、trim 区域与动画引用', () => {
    const atlas = buildAtlasJson(
      [{ name: 'hero_000', x: 0, y: 0, w: 16, h: 16 }],
      'hero.png',
      16,
      16,
      { hero: ['hero_000'] },
    );
    expect(validateAtlasDocument(atlas)).toEqual([]);
    atlas.frames.hero_000!.frame.x = 8;
    atlas.animations = { hero: ['hero_000', 'missing_001'] };
    const issues = validateAtlasDocument(atlas);
    expect(issues.some((issue) => issue.message.includes('超出图集尺寸'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('missing_001'))).toBe(true);
    const empty = validateAtlasDocument({
      frames: {},
      meta: { app: 'x', version: '1', image: '', format: 'RGBA8888', size: { w: 0, h: 0 }, scale: '1' },
    });
    expect(empty.some((issue) => issue.message.includes('没有帧'))).toBe(true);
  });

  it('保证帧名全局唯一，后缀不撞已有名称', () => {
    expect(uniqueFrameNames(['a', 'a', 'a_2'])).toEqual(['a', 'a_2', 'a_2_2']);
    expect(uniqueFrameNames(['a', 'a_2', 'a', 'a'])).toEqual(['a', 'a_2', 'a_3', 'a_4']);
    expect(uniqueFrameNames(['a_2', 'a', 'a'])).toEqual(['a_2', 'a', 'a_3']);
  });

  it('非 ASCII 帧名按确定性规则编码并保留动画分组', () => {
    expect(sanitizeFrameName('hero walk 0')).toBe('hero_walk_0');
    expect(sanitizeFrameName('hero--walk')).toBe('hero--walk');
    expect(sanitizeFrameName('英雄-走路-0')).toBe('u82f1_u96c4-u8d70_u8def-0');
    expect(sanitizeFrameName('英雄-走路-1')).toBe('u82f1_u96c4-u8d70_u8def-1');
    expect(groupAnimations(['英雄-走路-0', '英雄-走路-1'])).toEqual({
      '英雄-走路': ['英雄-走路-0', '英雄-走路-1'],
    });
    const names = uniqueFrameNames(['英雄-走路-0', '英雄-走路-1']);
    expect(names).toEqual([
      'u82f1_u96c4-u8d70_u8def-0',
      'u82f1_u96c4-u8d70_u8def-1',
    ]);
    expect(groupAnimations(names)).toEqual({
      'u82f1_u96c4-u8d70_u8def': [
        'u82f1_u96c4-u8d70_u8def-0',
        'u82f1_u96c4-u8d70_u8def-1',
      ],
    });
    expect(uniqueFrameNames(['相同', '相同'])).toEqual([
      'u76f8_u540c',
      'u76f8_u540c_2',
    ]);
  });

  it('动画组内顺序跟随传入帧顺序，未重排时保持数字顺序', () => {
    expect(groupAnimations(['walk-0', 'walk-1', 'walk-2'])).toEqual({
      walk: ['walk-0', 'walk-1', 'walk-2'],
    });
    expect(groupAnimations(['walk-2', 'walk-0', 'walk-1'])).toEqual({
      walk: ['walk-2', 'walk-0', 'walk-1'],
    });
    expect(groupAnimations(['idle-1', 'walk-0', 'idle-0'])).toEqual({
      idle: ['idle-1', 'idle-0'],
    });
  });

  it('buildAtlasJson 遇到重复帧名抛错并写入动画设置', () => {
    expect(() =>
      buildAtlasJson(
        [
          { name: 'a', x: 0, y: 0, w: 8, h: 8 },
          { name: 'a', x: 8, y: 0, w: 8, h: 8 },
        ],
        'hero.png',
        16,
        8,
      ),
    ).toThrow(/重复帧名/);

    const json = buildAtlasJson(
      [{ name: 'walk-0', x: 0, y: 0, w: 8, h: 8 }],
      'hero.png',
      8,
      8,
      { walk: ['walk-0'] },
      {
        animationSettings: {
          walk: { frameRate: 12, repeat: 0, yoyo: true },
          ghost: { frameRate: 4 },
        },
      },
    );
    expect(json.animationSettings).toEqual({
      walk: { frameRate: 12, repeat: 0, yoyo: true },
    });
    expect(validateAtlasDocument(json)).toEqual([]);
  });

  it('网格切分限制最大帧数并暴露总帧数供 UI 提示', () => {
    const options = { frameWidth: 1, frameHeight: 1 };
    expect(gridFrameCount(100, 100, options)).toBe(10000);
    const frames = gridFrames(100, 100, options);
    expect(frames).toHaveLength(MAX_GRID_FRAMES);
    expect(frames[frames.length - 1]?.id).toBe(`grid-${MAX_GRID_FRAMES - 1}`);
  });

  it('自动查找：阈值 0 不把透明背景视为区域，最小尺寸在 padding 前判断', () => {
    const width = 6;
    const height = 6;
    const data = new Uint8ClampedArray(width * height * 4);
    const paint = (x: number, y: number): void => {
      data[(y * width + x) * 4 + 3] = 255;
    };
    paint(2, 2);
    // 透明像素不应因阈值 0 被纳入
    expect(
      detectSpriteRegions(data, width, height, {
        alphaThreshold: 0,
        minWidth: 1,
        minHeight: 1,
      }),
    ).toEqual([{ x: 2, y: 2, w: 1, h: 1 }]);
    // 透明整图 + 阈值 0 应为空
    expect(
      detectSpriteRegions(new Uint8ClampedArray(width * height * 4), width, height, {
        alphaThreshold: 0,
      }),
    ).toEqual([]);
    // 1×1 内容即使外扩 2px 也不应通过最小 2×2 过滤
    expect(
      detectSpriteRegions(data, width, height, {
        alphaThreshold: 1,
        minWidth: 2,
        minHeight: 2,
        padding: 2,
      }),
    ).toEqual([]);
    expect(
      detectSpriteRegions(data, width, height, {
        alphaThreshold: 1,
        minWidth: 1,
        minHeight: 1,
        padding: 2,
      }),
    ).toEqual([{ x: 0, y: 0, w: 5, h: 5 }]);
  });
});
