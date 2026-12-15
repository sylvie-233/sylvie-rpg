import { describe, expect, it } from 'vitest';
import {
  isGifFile,
  isSupportedImageFile,
  isVideoFile,
  parseColorInput,
  resolveOutputSize,
  rgbToHex,
} from '../src/lib/media-extract';

function fakeFile(name: string, type: string): File {
  return { name, type } as File;
}

describe('resolveOutputSize', () => {
  it('未指定尺寸时沿用源尺寸并取整', () => {
    expect(resolveOutputSize(64, 48)).toEqual({ width: 64, height: 48 });
    expect(resolveOutputSize(64.4, 47.6)).toEqual({ width: 64, height: 48 });
  });

  it('只指定一边时按比例推导另一边', () => {
    expect(resolveOutputSize(128, 64, 32)).toEqual({ width: 32, height: 16 });
    expect(resolveOutputSize(64, 128, undefined, 64)).toEqual({ width: 32, height: 64 });
  });

  it('同时指定宽高时直接使用目标尺寸', () => {
    expect(resolveOutputSize(64, 64, 96, 32)).toEqual({ width: 96, height: 32 });
  });

  it('源宽高非法时至少为 1，忽略非正目标值', () => {
    expect(resolveOutputSize(0, -5)).toEqual({ width: 1, height: 1 });
    expect(resolveOutputSize(64, 32, 0, -10)).toEqual({ width: 64, height: 32 });
  });

  it('超过最大尺寸 8192 时抛出错误', () => {
    expect(() => resolveOutputSize(64, 64, 9000, 64)).toThrow(/8192/);
    expect(() => resolveOutputSize(9000, 64)).toThrow(/8192/);
  });
});

describe('颜色解析与格式化', () => {
  it('解析 3/4/6/8 位十六进制与 rgb/rgba', () => {
    expect(parseColorInput('#abc')).toEqual([170, 187, 204]);
    expect(parseColorInput('abcd')).toEqual([170, 187, 204]);
    expect(parseColorInput('#14c850')).toEqual([20, 200, 80]);
    expect(parseColorInput('#14c850ff')).toEqual([20, 200, 80]);
    expect(parseColorInput('rgb(12, 34, 56)')).toEqual([12, 34, 56]);
    expect(parseColorInput('rgba(300, 0, 256, 0.5)')).toEqual([255, 0, 255]);
  });

  it('非法颜色返回 null', () => {
    expect(parseColorInput('')).toBeNull();
    expect(parseColorInput('not-a-color')).toBeNull();
    expect(parseColorInput('#12345')).toBeNull();
  });

  it('rgbToHex 裁剪范围并补齐两位', () => {
    expect(rgbToHex([20, 200, 80])).toBe('#14c850');
    expect(rgbToHex([-10, 300, 7.6])).toBe('#00ff08');
  });
});

describe('文件类型判断', () => {
  it('识别视频、GIF 与图片', () => {
    expect(isVideoFile(fakeFile('clip.mp4', ''))).toBe(true);
    expect(isVideoFile(fakeFile('blob', 'video/webm'))).toBe(true);
    expect(isVideoFile(fakeFile('frame.png', 'image/png'))).toBe(false);

    expect(isGifFile(fakeFile('anim.gif', ''))).toBe(true);
    expect(isGifFile(fakeFile('blob', 'image/gif'))).toBe(true);
    expect(isGifFile(fakeFile('anim.webp', ''))).toBe(false);

    expect(isSupportedImageFile(fakeFile('hero.svg', ''))).toBe(true);
    expect(isSupportedImageFile(fakeFile('blob', 'image/webp'))).toBe(true);
    expect(isSupportedImageFile(fakeFile('movie.mp4', 'video/mp4'))).toBe(false);
  });
});
