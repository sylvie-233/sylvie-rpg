import { describe, expect, it } from 'vitest';

import {
  isValidAnimationName,
  isValidAtlasKey,
  normalizeAtlasFrameRate,
  normalizeAtlasRepeat,
  readPngDimensions,
  sanitizeFrameName,
  validateAtlasDocument,
} from '../src/atlas';
import type { AtlasDocument } from '../src/atlas';
import { encodePng } from '../src/png';

function makeAtlas(): AtlasDocument {
  return {
    frames: {
      'hero-walk-0': {
        frame: { x: 0, y: 0, w: 32, h: 32 },
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w: 32, h: 32 },
        sourceSize: { w: 32, h: 32 },
      },
      'hero-walk-1': {
        frame: { x: 32, y: 0, w: 24, h: 30 },
        rotated: false,
        trimmed: true,
        spriteSourceSize: { x: 0, y: 2, w: 24, h: 30 },
        sourceSize: { w: 32, h: 32 },
      },
    },
    animations: {
      walk: ['hero-walk-0', 'hero-walk-1'],
    },
    animationSettings: {
      walk: { frameRate: 12, repeat: -1, yoyo: true },
    },
    meta: {
      app: 'Sylvie Sprite Editor',
      version: '1.0',
      image: 'hero-atlas.png',
      format: 'RGBA8888',
      size: { w: 64, h: 32 },
      scale: '1',
    },
  };
}

describe('图集共享校验', () => {
  it('接受带动画设置与 trim 信息的合法图集', () => {
    expect(validateAtlasDocument(makeAtlas())).toEqual([]);
  });

  it('校验帧边界、sourceSize 与 trim 越界', () => {
    const atlas = makeAtlas();
    atlas.frames['hero-walk-0']!.frame.x = 40;
    atlas.frames['hero-walk-0']!.sourceSize = { w: 0, h: 32 };
    atlas.frames['hero-walk-1']!.spriteSourceSize = { x: 20, y: 2, w: 24, h: 30 };
    const messages = validateAtlasDocument(atlas).map((issue) => issue.message);
    expect(messages.some((message) => message.includes('超出图集尺寸'))).toBe(true);
    expect(messages.some((message) => message.includes('sourceSize 必须大于 0'))).toBe(true);
    expect(messages.some((message) => message.includes('trim 区域超出源画布'))).toBe(true);
  });

  it('校验动画引用、动画名与重复帧引用', () => {
    const atlas = makeAtlas();
    atlas.animations = {
      'bad name': ['missing', 'hero-walk-0', 'hero-walk-0'],
      empty: [],
    };
    atlas.animationSettings = { ghost: { frameRate: 8 } };
    const issues = validateAtlasDocument(atlas);
    expect(issues.some((issue) => issue.message.includes('动画名不合法'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('missing'))).toBe(true);
    expect(
      issues.some((issue) => issue.severity === 'warning' && issue.message.includes('重复引用帧')),
    ).toBe(true);
    expect(issues.some((issue) => issue.message.includes('没有帧'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('不存在的动画：ghost'))).toBe(true);
  });

  it('校验动画设置范围：frameRate 正数、repeat 整数 >= -1、yoyo 布尔', () => {
    const atlas = makeAtlas();
    atlas.animationSettings = {
      walk: { frameRate: 0, repeat: -2, yoyo: 'yes' as unknown as boolean },
    };
    const issues = validateAtlasDocument(atlas).filter((issue) => issue.severity === 'error');
    const messages = issues.map((issue) => issue.message).join('\n');
    expect(messages).toContain('frameRate 必须是正数');
    expect(messages).toContain('repeat 必须是 >= -1 的整数');
    expect(messages).toContain('yoyo 必须是布尔值');

    atlas.animationSettings = { walk: { frameRate: 0.5, repeat: 0, yoyo: false } };
    expect(validateAtlasDocument(atlas)).toEqual([]);
  });

  it('校验空帧集与 meta 信息', () => {
    const empty = validateAtlasDocument({
      frames: {},
      meta: { image: '', size: { w: 0, h: 0 } },
    });
    expect(empty.some((issue) => issue.message.includes('没有帧'))).toBe(true);
    expect(empty.some((issue) => issue.message.includes('meta.size'))).toBe(true);
    expect(empty.some((issue) => issue.message.includes('meta.image'))).toBe(true);
  });

  it('读取 PNG 签名与 IHDR 尺寸并拒绝非法数据', () => {
    const png = encodePng(7, 5, () => [0, 0, 0, 0]);
    expect(readPngDimensions(png)).toEqual({ width: 7, height: 5 });

    const badSignature = Buffer.from(png);
    badSignature[0] = 0;
    expect(readPngDimensions(badSignature)).toBeNull();
    expect(readPngDimensions(new Uint8Array(10))).toBeNull();
    const badType = Buffer.from(png);
    badType[12] = 0;
    expect(readPngDimensions(badType)).toBeNull();
  });

  it('提供图集 key / 动画名与参数归一化工具', () => {
    expect(isValidAtlasKey('hero-atlas_1')).toBe(true);
    expect(isValidAtlasKey('英雄')).toBe(false);
    expect(isValidAnimationName('walk-down')).toBe(true);
    expect(isValidAnimationName('walk down')).toBe(false);
    expect(normalizeAtlasFrameRate(0)).toBe(8);
    expect(normalizeAtlasFrameRate(-3)).toBe(8);
    expect(normalizeAtlasFrameRate(12)).toBe(12);
    expect(normalizeAtlasRepeat(-2)).toBe(-1);
    expect(normalizeAtlasRepeat(1.5)).toBe(-1);
    expect(normalizeAtlasRepeat(0)).toBe(0);
    expect(sanitizeFrameName('hero walk 0')).toBe('hero_walk_0');
    expect(sanitizeFrameName('英雄-走路-0')).toBe('u82f1_u96c4-u8d70_u8def-0');
    expect(sanitizeFrameName('相同')).toBe('u76f8_u540c');
  });
});
