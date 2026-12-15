import { describe, expect, it } from 'vitest';

import {
  isAllowedMediaFileName,
  mediaContentType,
  mediaKindFromFileName,
  parseByteRange,
} from '../src/lib/media-http';

describe('媒体文件名白名单', () => {
  it('仅允许白名单扩展名的单层文件名', () => {
    expect(isAllowedMediaFileName('forest-restored.webm')).toBe(true);
    expect(isAllowedMediaFileName('star-sanctum.png')).toBe(true);
    expect(isAllowedMediaFileName('clip.MP4')).toBe(true);
    expect(isAllowedMediaFileName('photo.JPEG')).toBe(true);
    expect(isAllowedMediaFileName('poster.webp')).toBe(true);

    expect(isAllowedMediaFileName('')).toBe(false);
    expect(isAllowedMediaFileName('notes.txt')).toBe(false);
    expect(isAllowedMediaFileName('script.js')).toBe(false);
    expect(isAllowedMediaFileName('no-extension')).toBe(false);
    expect(isAllowedMediaFileName('../star-sanctum.png')).toBe(false);
    expect(isAllowedMediaFileName('sub/star-sanctum.png')).toBe(false);
    expect(isAllowedMediaFileName('sub\\star-sanctum.png')).toBe(false);
    expect(isAllowedMediaFileName('C:star-sanctum.png')).toBe(false);
    expect(isAllowedMediaFileName('star-sanctum.png\u0000')).toBe(false);
    expect(isAllowedMediaFileName(' star-sanctum.png')).toBe(false);
    expect(isAllowedMediaFileName('..')).toBe(false);
  });

  it('映射媒体类型与分类', () => {
    expect(mediaKindFromFileName('clip.webm')).toBe('video');
    expect(mediaKindFromFileName('clip.mp4')).toBe('video');
    expect(mediaKindFromFileName('image.png')).toBe('image');
    expect(mediaKindFromFileName('image.jpg')).toBe('image');
    expect(mediaKindFromFileName('image.jpeg')).toBe('image');
    expect(mediaKindFromFileName('image.webp')).toBe('image');
    expect(mediaKindFromFileName('file.txt')).toBeUndefined();
    expect(mediaContentType('clip.webm')).toBe('video/webm');
    expect(mediaContentType('clip.mp4')).toBe('video/mp4');
    expect(mediaContentType('image.png')).toBe('image/png');
    expect(mediaContentType('image.jpg')).toBe('image/jpeg');
    expect(mediaContentType('image.webp')).toBe('image/webp');
  });
});

describe('Range 解析', () => {
  it('解析 start-end / start- / -suffix', () => {
    expect(parseByteRange('bytes=0-99', 1000)).toEqual({
      ok: true,
      start: 0,
      end: 99,
    });
    expect(parseByteRange('bytes=100-', 1000)).toEqual({
      ok: true,
      start: 100,
      end: 999,
    });
    expect(parseByteRange('bytes=-200', 1000)).toEqual({
      ok: true,
      start: 800,
      end: 999,
    });
    expect(parseByteRange('bytes=900-5000', 1000)).toEqual({
      ok: true,
      start: 900,
      end: 999,
    });
    expect(parseByteRange('bytes=-5000', 1000)).toEqual({
      ok: true,
      start: 0,
      end: 999,
    });
    expect(parseByteRange('BYTES=0-0', 1)).toEqual({
      ok: true,
      start: 0,
      end: 0,
    });
  });

  it('拒绝多区间、非法语法与越界区间', () => {
    expect(parseByteRange('bytes=0-10,20-30', 100).ok).toBe(false);
    expect(parseByteRange('items=0-10', 100).ok).toBe(false);
    expect(parseByteRange('bytes=-', 100).ok).toBe(false);
    expect(parseByteRange('bytes=10-5', 100).ok).toBe(false);
    expect(parseByteRange('bytes=100-150', 100).ok).toBe(false);
    expect(parseByteRange('bytes=-0', 100).ok).toBe(false);
    expect(parseByteRange('bytes=0-10', 0).ok).toBe(false);
    expect(parseByteRange('bytes=abc-def', 100).ok).toBe(false);
  });
});
