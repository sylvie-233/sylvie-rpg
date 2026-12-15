/**
 * 编辑器媒体接口的纯函数工具：文件名白名单校验、Content-Type 映射与单区间 Range 解析。
 * 不依赖 Node.js API，可在服务端与单元测试中复用。
 */

export const MEDIA_CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export const VIDEO_EXTENSIONS = ['.webm', '.mp4'] as const;
export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'] as const;

export type MediaKind = 'video' | 'image';

export function mediaExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

export function mediaKindFromFileName(fileName: string): MediaKind | undefined {
  const extension = mediaExtension(fileName);
  if ((VIDEO_EXTENSIONS as readonly string[]).includes(extension)) {
    return 'video';
  }
  if ((IMAGE_EXTENSIONS as readonly string[]).includes(extension)) {
    return 'image';
  }
  return undefined;
}

/**
 * 仅允许单层文件名且扩展名在白名单内，防止路径穿越与任意文件读取。
 * 拒绝路径分隔符、Windows 保留字符、控制字符与空字节。
 */
export function isAllowedMediaFileName(fileName: string): boolean {
  if (!fileName || fileName.trim() !== fileName) {
    return false;
  }
  if (fileName === '.' || fileName === '..') {
    return false;
  }
  if (/[\\/:*?"<>|]/.test(fileName)) {
    return false;
  }
  for (let index = 0; index < fileName.length; index += 1) {
    if (fileName.charCodeAt(index) < 32) {
      return false;
    }
  }
  return mediaKindFromFileName(fileName) !== undefined;
}

export function mediaContentType(fileName: string): string {
  return MEDIA_CONTENT_TYPES[mediaExtension(fileName)] ?? 'application/octet-stream';
}

export type ByteRangeResult =
  | { ok: true; start: number; end: number }
  | { ok: false; reason: string };

/**
 * 解析单个 `bytes=start-end` / `bytes=start-` / `bytes=-suffix` 区间。
 * 多区间、非法语法或越界区间返回 ok: false，由调用方返回 416。
 */
export function parseByteRange(header: string, size: number): ByteRangeResult {
  if (!Number.isFinite(size) || size < 0) {
    return { ok: false, reason: '文件大小无效' };
  }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match) {
    return { ok: false, reason: '仅支持单个字节区间（bytes=start-end）' };
  }
  const rawStart = match[1] ?? '';
  const rawEnd = match[2] ?? '';
  if (!rawStart && !rawEnd) {
    return { ok: false, reason: '字节区间不能为空' };
  }
  if (size === 0) {
    return { ok: false, reason: '文件为空，无法满足字节区间' };
  }
  if (!rawStart) {
    const suffix = Number(rawEnd);
    if (!Number.isInteger(suffix) || suffix <= 0) {
      return { ok: false, reason: '后缀长度必须是正整数' };
    }
    const start = Math.max(0, size - suffix);
    return { ok: true, start, end: size - 1 };
  }
  const start = Number(rawStart);
  if (!Number.isInteger(start) || start < 0) {
    return { ok: false, reason: '起始字节必须是非负整数' };
  }
  let end: number;
  if (rawEnd) {
    const parsedEnd = Number(rawEnd);
    if (!Number.isInteger(parsedEnd) || parsedEnd < start) {
      return { ok: false, reason: '结束字节必须不小于起始字节' };
    }
    end = Math.min(parsedEnd, size - 1);
  } else {
    end = size - 1;
  }
  if (start >= size || end < start) {
    return { ok: false, reason: '字节区间超出文件范围' };
  }
  return { ok: true, start, end };
}
