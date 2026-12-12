import { deflateSync } from 'node:zlib';

import { contentAssetSize } from './assets';
import type { PlaceholderAssetKind } from './assets';

type Rgba = [number, number, number, number];

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

let crcTable: Uint32Array | null = null;

function getCrcTable(): Uint32Array {
  if (crcTable) {
    return crcTable;
  }
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  crcTable = table;
  return table;
}

function crc32(data: Buffer): number {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = (crc >>> 8) ^ (table[(crc ^ byte) & 0xff] ?? 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

/** 将逐像素回调编码为 8 位 RGBA PNG；不依赖第三方图像库 */
export function encodePng(
  width: number,
  height: number,
  pixel: (x: number, y: number) => Rgba,
): Buffer {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const [red, green, blue, alpha] = pixel(x, y);
      const offset = rowStart + 1 + x * 4;
      raw[offset] = red;
      raw[offset + 1] = green;
      raw[offset + 2] = blue;
      raw[offset + 3] = alpha;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hslToRgb(hue: number, saturation: number, lightness: number): [number, number, number] {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const section = ((hue % 360) + 360) % 360 / 60;
  const secondary = chroma * (1 - Math.abs((section % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;
  if (section < 1) {
    red = chroma;
    green = secondary;
  } else if (section < 2) {
    red = secondary;
    green = chroma;
  } else if (section < 3) {
    green = chroma;
    blue = secondary;
  } else if (section < 4) {
    green = secondary;
    blue = chroma;
  } else if (section < 5) {
    red = secondary;
    blue = chroma;
  } else {
    red = chroma;
    blue = secondary;
  }
  const match = lightness - chroma / 2;
  return [
    Math.round((red + match) * 255),
    Math.round((green + match) * 255),
    Math.round((blue + match) * 255),
  ];
}

/**
 * 生成带棋盘格、边框与网格的占位 PNG，便于快速补上缺失资源。
 * 输出只用于占位，不应作为正式素材。
 */
export function createPlaceholderPng(kind: PlaceholderAssetKind, name: string): Buffer {
  const size = contentAssetSize(kind);
  if (!size) {
    throw new Error(`资源类型不支持占位图：${kind}`);
  }
  const { width, height } = size;
  const hue = hashString(`${kind}:${name}`) % 360;
  const base = hslToRgb(hue, 0.42, 0.26);
  const alternate = hslToRgb(hue, 0.42, 0.36);
  const accent = hslToRgb(hue, 0.7, 0.72);
  const border = Math.max(1, Math.round(Math.min(width, height) * 0.035));
  const cell = kind === 'background' ? 64 : kind === 'icon' ? 4 : 16;
  const spriteGrid =
    kind === 'character-sprite' || kind === 'enemy-sprite'
      ? Math.round(width / 4)
      : 0;
  const drawCross = kind === 'icon' || kind === 'portrait';

  return encodePng(width, height, (x, y) => {
    if (x < border || y < border || x >= width - border || y >= height - border) {
      return [229, 192, 106, 255];
    }
    if (drawCross && width > 1 && height > 1) {
      const diagonalA = Math.abs(x / (width - 1) - y / (height - 1));
      const diagonalB = Math.abs(x / (width - 1) - (1 - y / (height - 1)));
      if (diagonalA < 0.055 || diagonalB < 0.055) {
        return [accent[0], accent[1], accent[2], 235];
      }
    }
    if (spriteGrid > 0 && (x % spriteGrid === 0 || y % spriteGrid === 0)) {
      return [accent[0], accent[1], accent[2], 150];
    }
    const light = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0;
    return light
      ? [base[0], base[1], base[2], 255]
      : [alternate[0], alternate[1], alternate[2], 255];
  });
}
