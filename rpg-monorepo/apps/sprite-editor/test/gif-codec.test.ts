import { describe, expect, it } from 'vitest';

import {
  decodeGif,
  encodeGif,
  isGifBytes,
} from '../src/lib/gif-codec';
import type { GifEncodeOptions } from '../src/lib/gif-codec';
import type { RGB, RGBAFrame } from '../src/lib/sequence-model';

type Pixel = [number, number, number, number];

function makeFrame(
  width: number,
  height: number,
  painter: (x: number, y: number, index: number) => Pixel,
  options: { name?: string; delayMs?: number } = {},
): RGBAFrame {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixelIndex = y * width + x;
      const [r, g, b, a] = painter(x, y, pixelIndex);
      const offset = pixelIndex * 4;
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = a;
    }
  }
  const name = options.name ?? 'frame';
  return {
    id: `frame-${name}`,
    name,
    width,
    height,
    data,
    delayMs: options.delayMs ?? 100,
  };
}

function solidFrame(
  width: number,
  height: number,
  color: Pixel,
  delayMs = 100,
  name = 'solid',
): RGBAFrame {
  return makeFrame(width, height, () => color, { name, delayMs });
}

function pixelAt(frame: RGBAFrame, x: number, y: number): Pixel {
  const offset = (y * frame.width + x) * 4;
  return [
    frame.data[offset] ?? 0,
    frame.data[offset + 1] ?? 0,
    frame.data[offset + 2] ?? 0,
    frame.data[offset + 3] ?? 0,
  ];
}

function concatBytes(...parts: Array<Uint8Array | number[]>): Uint8Array {
  const arrays = parts.map((part) =>
    part instanceof Uint8Array ? part : Uint8Array.from(part),
  );
  const total = arrays.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of arrays) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

function asciiBytes(text: string): number[] {
  return Array.from(text).map((char) => char.charCodeAt(0));
}

function containsAscii(bytes: Uint8Array, text: string): boolean {
  const needle = asciiBytes(text);
  if (needle.length === 0 || needle.length > bytes.length) return false;
  for (let start = 0; start <= bytes.length - needle.length; start += 1) {
    let matched = true;
    for (let index = 0; index < needle.length; index += 1) {
      if (bytes[start + index] !== needle[index]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function handTableSize(entryCount: number): number {
  let size = 2;
  while (size < entryCount) size *= 2;
  return size;
}

function handTableBits(entryCount: number): number {
  let bits = 0;
  let size = 2;
  while (size < entryCount) {
    size *= 2;
    bits += 1;
  }
  return bits;
}

function appendColorTable(
  out: number[],
  palette: RGB[],
  tableSize: number,
): void {
  for (let index = 0; index < tableSize; index += 1) {
    const color = palette[index];
    if (color) {
      out.push(color[0], color[1], color[2]);
    } else {
      out.push(0, 0, 0);
    }
  }
}

function wrapSubBlocks(data: number[], chunkSize = 255): number[] {
  const out: number[] = [];
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    const chunk = data.slice(offset, offset + chunkSize);
    out.push(chunk.length, ...chunk);
  }
  out.push(0);
  return out;
}

/**
 * 测试用极简 LZW 码流：每个像素前都发 clear，保证码宽始终为 minCodeSize + 1，
 * 不依赖编码器的字典增长逻辑，专门用于构造手工 GIF 测试解码器合帧/处置/隔行等语义。
 */
function literalLzwBytes(indices: number[], minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  const codeWidth = minCodeSize + 1;
  const bytes: number[] = [];
  let accumulator = 0;
  let bitCount = 0;
  const emit = (code: number): void => {
    accumulator |= code << bitCount;
    bitCount += codeWidth;
    while (bitCount >= 8) {
      bytes.push(accumulator & 0xff);
      accumulator >>>= 8;
      bitCount -= 8;
    }
  };
  emit(clearCode);
  for (const index of indices) {
    emit(index);
    emit(clearCode);
  }
  emit(endCode);
  if (bitCount > 0) {
    bytes.push(accumulator & 0xff);
  }
  return bytes;
}

function packFixedWidthCodes(codes: number[], codeWidth: number): number[] {
  const bytes: number[] = [];
  let accumulator = 0;
  let bitCount = 0;
  for (const code of codes) {
    accumulator |= code << bitCount;
    bitCount += codeWidth;
    while (bitCount >= 8) {
      bytes.push(accumulator & 0xff);
      accumulator >>>= 8;
      bitCount -= 8;
    }
  }
  if (bitCount > 0) {
    bytes.push(accumulator & 0xff);
  }
  return bytes;
}

function toInterlacedStream(
  indices: number[],
  width: number,
  height: number,
): number[] {
  const out: number[] = [];
  const passes: ReadonlyArray<readonly [number, number]> = [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ];
  for (const [start, step] of passes) {
    for (let y = start; y < height; y += step) {
      for (let x = 0; x < width; x += 1) {
        out.push(indices[y * width + x] ?? 0);
      }
    }
  }
  return out;
}

interface HandcraftedFrame {
  left?: number;
  top?: number;
  width: number;
  height: number;
  /** 按显示顺序（行优先）排列的像素索引 */
  indices: number[];
  palette?: RGB[];
  disposal?: number;
  transparentIndex?: number | null;
  /** 省略且无 disposal/transparentIndex 时不写 GCE */
  delayCs?: number;
  interlaced?: boolean;
  subBlockSize?: number;
}

interface HandcraftedGifOptions {
  width: number;
  height: number;
  palette?: RGB[] | null;
  frames: HandcraftedFrame[];
  version?: 'GIF87a' | 'GIF89a';
  loopCount?: number | null;
  comments?: string[];
  rawBlocks?: number[];
  trailer?: boolean;
}

function buildHandcraftedGif(options: HandcraftedGifOptions): Uint8Array {
  const out: number[] = [];
  const pushUint16 = (value: number): void => {
    out.push(value & 0xff, (value >> 8) & 0xff);
  };
  out.push(...asciiBytes(options.version ?? 'GIF89a'));
  pushUint16(options.width);
  pushUint16(options.height);

  const globalPalette = options.palette ?? null;
  if (globalPalette && globalPalette.length > 0) {
    const tableSize = handTableSize(globalPalette.length);
    out.push(0x80 | handTableBits(tableSize));
    out.push(0, 0);
    appendColorTable(out, globalPalette, tableSize);
  } else {
    out.push(0x70, 0, 0);
  }

  if (options.loopCount !== null && options.loopCount !== undefined) {
    out.push(0x21, 0xff, 0x0b, ...asciiBytes('NETSCAPE2.0'));
    out.push(0x03, 0x01);
    pushUint16(options.loopCount);
    out.push(0);
  }

  for (const comment of options.comments ?? []) {
    out.push(0x21, 0xfe, ...wrapSubBlocks(asciiBytes(comment)));
  }
  if (options.rawBlocks) {
    out.push(...options.rawBlocks);
  }

  for (const frame of options.frames) {
    const dispose = frame.disposal;
    const transparentIndex = frame.transparentIndex ?? null;
    const delayCs = frame.delayCs;
    if (
      dispose !== undefined ||
      transparentIndex !== null ||
      delayCs !== undefined
    ) {
      const packed =
        ((dispose ?? 0) << 2) | (transparentIndex !== null ? 0x01 : 0x00);
      out.push(0x21, 0xf9, 0x04, packed);
      pushUint16(delayCs ?? 0);
      out.push(transparentIndex ?? 0, 0);
    }

    const localPalette = frame.palette;
    const localTableSize = localPalette ? handTableSize(localPalette.length) : 0;
    const packed =
      (localPalette ? 0x80 | handTableBits(localTableSize) : 0x00) |
      (frame.interlaced ? 0x40 : 0x00);
    out.push(0x2c);
    pushUint16(frame.left ?? 0);
    pushUint16(frame.top ?? 0);
    pushUint16(frame.width);
    pushUint16(frame.height);
    out.push(packed);
    if (localPalette) {
      appendColorTable(out, localPalette, localTableSize);
    }

    let maxIndex = 0;
    for (const value of frame.indices) {
      if (value > maxIndex) maxIndex = value;
    }
    let minCodeSize = 2;
    while (1 << minCodeSize <= maxIndex) {
      minCodeSize += 1;
    }
    const streamIndices = frame.interlaced
      ? toInterlacedStream(frame.indices, frame.width, frame.height)
      : frame.indices;
    const lzw = literalLzwBytes(streamIndices, minCodeSize);
    out.push(minCodeSize);
    out.push(...wrapSubBlocks(lzw, frame.subBlockSize ?? 255));
  }

  if (options.trailer !== false) {
    out.push(0x3b);
  }
  return Uint8Array.from(out);
}

const RED: RGB = [255, 0, 0];
const GREEN: RGB = [0, 255, 0];
const BLUE: RGB = [0, 0, 255];
const WHITE: RGB = [255, 255, 255];

describe('GIF 文件识别', () => {
  it('识别 GIF87a / GIF89a 签名并拒绝其它数据', () => {
    expect(isGifBytes(Uint8Array.from([...asciiBytes('GIF89a'), 0]))).toBe(true);
    expect(isGifBytes(Uint8Array.from([...asciiBytes('GIF87a'), 0]))).toBe(true);
    expect(isGifBytes(Uint8Array.from(asciiBytes('GIF90a')))).toBe(false);
    expect(isGifBytes(Uint8Array.from(asciiBytes('GIF89')))).toBe(false);
    expect(isGifBytes(new Uint8Array(0))).toBe(false);
  });
});

describe('GIF 编码 / 解码往返', () => {
  it('实心与图案帧往返，保留透明与 alpha 阈值语义', () => {
    const frame1 = makeFrame(
      8,
      3,
      (x) => {
        if (x < 2) return [200, 10, 20, 0];
        if (x === 2) return [10, 200, 20, 127];
        if (x === 3) return [20, 10, 200, 128];
        if (x === 4) return [250, 240, 10, 200];
        return [x * 20, 100, 150, 255];
      },
      { name: 'left', delayMs: 80 },
    );
    const frame2 = makeFrame(
      8,
      3,
      (x, y) => (x + y) % 2 === 0
        ? [30, 40, 50, 255]
        : [60, 70, 80, 0],
      { name: 'checker', delayMs: 120 },
    );

    const decoded = decodeGif(encodeGif([frame1, frame2]));

    expect(decoded.width).toBe(8);
    expect(decoded.height).toBe(3);
    expect(decoded.frames).toHaveLength(2);
    expect(decoded.loopCount).toBe(0);
    expect(decoded.durationMs).toBe(200);
    expect(decoded.frames.map((frame) => frame.delayMs)).toEqual([80, 120]);
    expect(decoded.frames.map((frame) => frame.name)).toEqual([
      'gif_000',
      'gif_001',
    ]);
    expect(new Set(decoded.frames.map((frame) => frame.id)).size).toBe(2);

    const out1 = decoded.frames[0]!;
    expect(out1.width).toBe(8);
    expect(out1.height).toBe(3);
    // alpha 0 与 127（< 128）写为透明
    expect(pixelAt(out1, 0, 1)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(out1, 2, 1)).toEqual([0, 0, 0, 0]);
    // alpha 128（>= 128）与 200 按不透明像素保留原 RGB
    expect(pixelAt(out1, 3, 1)).toEqual([20, 10, 200, 255]);
    expect(pixelAt(out1, 4, 1)).toEqual([250, 240, 10, 255]);
    expect(pixelAt(out1, 6, 2)).toEqual([120, 100, 150, 255]);

    const out2 = decoded.frames[1]!;
    expect(pixelAt(out2, 0, 0)).toEqual([30, 40, 50, 255]);
    expect(pixelAt(out2, 1, 0)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(out2, 7, 2)).toEqual([0, 0, 0, 0]);
  });

  it('延迟取整、0 延迟回退与循环开关语义稳定', () => {
    const frames = [
      solidFrame(2, 1, [255, 0, 0, 255], 80, 'a'),
      solidFrame(2, 1, [0, 255, 0, 255], 150, 'b'),
      solidFrame(2, 1, [0, 0, 255, 255], 0, 'c'),
      solidFrame(2, 1, [255, 255, 0, 255], 3, 'd'),
    ];
    const loopedBytes = encodeGif(frames);
    const looped = decodeGif(loopedBytes);

    expect(containsAscii(loopedBytes, 'NETSCAPE2.0')).toBe(true);
    expect(looped.loopCount).toBe(0);
    // 0cs 在解码端回退为 100ms；3ms 四舍五入后至少 1cs = 10ms
    expect(looped.frames.map((frame) => frame.delayMs)).toEqual([
      80, 150, 100, 10,
    ]);
    expect(looped.durationMs).toBe(340);

    const singleBytes = encodeGif(frames, { loop: false });
    const single = decodeGif(singleBytes);
    expect(containsAscii(singleBytes, 'NETSCAPE2.0')).toBe(false);
    expect(single.loopCount).toBe(1);
    expect(single.durationMs).toBe(340);
  });

  it('自定义透明阈值控制半透明像素的保留与丢弃', () => {
    const frame = solidFrame(2, 1, [255, 128, 0, 180], 100, 'semi');
    const defaultDecoded = decodeGif(encodeGif([frame]));
    expect(pixelAt(defaultDecoded.frames[0]!, 0, 0)).toEqual([
      255, 128, 0, 255,
    ]);

    const strictDecoded = decodeGif(
      encodeGif([frame], { transparentThreshold: 200 }),
    );
    expect(pixelAt(strictDecoded.frames[0]!, 0, 0)).toEqual([0, 0, 0, 0]);

    const transparentZero = decodeGif(
      encodeGif([frame], { transparentThreshold: 0 }),
    );
    expect(pixelAt(transparentZero.frames[0]!, 0, 0)).toEqual([
      255, 128, 0, 255,
    ]);
  });

  it('matte 铺底生成不透明 GIF 并正确混合半透明像素', () => {
    const frame = makeFrame(
      2,
      1,
      (x) => (x === 0 ? [255, 0, 0, 0] : [255, 0, 0, 128]),
      { delayMs: 60 },
    );
    const options: GifEncodeOptions = {
      matte: [0, 0, 255],
      transparentThreshold: 255,
    };
    const decoded = decodeGif(encodeGif([frame], options));
    const out = decoded.frames[0]!;
    expect(pixelAt(out, 0, 0)).toEqual([0, 0, 255, 255]);
    const blended = pixelAt(out, 1, 0);
    expect(blended[0]).toBeGreaterThanOrEqual(127);
    expect(blended[0]).toBeLessThanOrEqual(129);
    expect(blended[1]).toBe(0);
    expect(blended[2]).toBeGreaterThanOrEqual(126);
    expect(blended[2]).toBeLessThanOrEqual(128);
    expect(blended[3]).toBe(255);
  });

  it('不同尺寸帧按左上角对齐到最大画布', () => {
    const small = makeFrame(4, 3, () => [255, 0, 0, 255], {
      name: 'small',
      delayMs: 50,
    });
    const wide = makeFrame(8, 5, () => [0, 0, 255, 255], {
      name: 'wide',
      delayMs: 70,
    });
    const tall = makeFrame(
      2,
      7,
      (_x, y) => (y < 2 ? [0, 255, 0, 255] : [0, 0, 0, 0]),
      { name: 'tall', delayMs: 90 },
    );

    const decoded = decodeGif(encodeGif([small, wide, tall]));
    expect(decoded.width).toBe(8);
    expect(decoded.height).toBe(7);
    expect(decoded.frames).toHaveLength(3);

    const first = decoded.frames[0]!;
    expect(pixelAt(first, 3, 2)).toEqual([255, 0, 0, 255]);
    expect(pixelAt(first, 4, 0)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(first, 7, 6)).toEqual([0, 0, 0, 0]);

    const second = decoded.frames[1]!;
    expect(pixelAt(second, 7, 4)).toEqual([0, 0, 255, 255]);
    expect(pixelAt(second, 0, 5)).toEqual([0, 0, 0, 0]);

    const third = decoded.frames[2]!;
    expect(pixelAt(third, 1, 1)).toEqual([0, 255, 0, 255]);
    expect(pixelAt(third, 2, 1)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(third, 2, 0)).toEqual([0, 0, 0, 0]);
    expect(third.delayMs).toBe(90);
  });

  it('低色数与灰度图保留精确颜色，全透明 / 单像素帧可往返', () => {
    const grays: Pixel[] = [
      [0, 0, 0, 255],
      [64, 64, 64, 255],
      [128, 128, 128, 255],
      [192, 192, 192, 255],
      [255, 255, 255, 255],
    ];
    const frame = makeFrame(
      6,
      2,
      (x) => (x < 5 ? grays[x]! : [255, 0, 0, 0]),
      { delayMs: 40 },
    );
    const decoded = decodeGif(encodeGif([frame], { maxColors: 8 }));
    const out = decoded.frames[0]!;
    for (let x = 0; x < 5; x += 1) {
      expect(pixelAt(out, x, 0)).toEqual(grays[x]);
      expect(pixelAt(out, x, 1)).toEqual(grays[x]);
    }
    expect(pixelAt(out, 5, 0)).toEqual([0, 0, 0, 0]);

    const empty = solidFrame(3, 3, [10, 20, 30, 0], 20, 'empty');
    const emptyDecoded = decodeGif(encodeGif([empty]));
    for (let index = 0; index < emptyDecoded.frames[0]!.data.length; index += 4) {
      expect(emptyDecoded.frames[0]!.data[index + 3]).toBe(0);
    }

    const onePixel = solidFrame(1, 1, [12, 34, 56, 255], 30, 'one');
    const oneDecoded = decodeGif(encodeGif([onePixel]));
    expect(oneDecoded.width).toBe(1);
    expect(oneDecoded.height).toBe(1);
    expect(pixelAt(oneDecoded.frames[0]!, 0, 0)).toEqual([12, 34, 56, 255]);
  });

  it('maxColors 限制调色板大小，需要透明时最多 255 个不透明色', () => {
    const paletteColors: Pixel[] = [
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 255],
      [255, 255, 0, 255],
      [255, 0, 255, 255],
      [0, 255, 255, 255],
    ];
    const sixColors = makeFrame(6, 1, (x) => paletteColors[x]!);
    const limited = decodeGif(encodeGif([sixColors], { maxColors: 4 }));
    const limitedColors = new Set<string>();
    const limitedData = limited.frames[0]!.data;
    for (let offset = 0; offset < limitedData.length; offset += 4) {
      expect(limitedData[offset + 3]).toBe(255);
      limitedColors.add(
        `${limitedData[offset]},${limitedData[offset + 1]},${limitedData[offset + 2]}`,
      );
    }
    expect(limitedColors.size).toBeLessThanOrEqual(4);

    const manyColors = makeFrame(
      20,
      16,
      (_x, _y, index) => {
        if (index < 20) return [0, 0, 0, 0];
        const value = index - 20;
        return [value % 256, Math.floor(value / 256) * 128, (value * 37) % 256, 255];
      },
      { delayMs: 50 },
    );
    const manyDecoded = decodeGif(encodeGif([manyColors]));
    const manyColorsSeen = new Set<string>();
    let transparentPixels = 0;
    const manyData = manyDecoded.frames[0]!.data;
    for (let offset = 0; offset < manyData.length; offset += 4) {
      if (manyData[offset + 3] === 0) {
        transparentPixels += 1;
        continue;
      }
      expect(manyData[offset + 3]).toBe(255);
      manyColorsSeen.add(
        `${manyData[offset]},${manyData[offset + 1]},${manyData[offset + 2]}`,
      );
    }
    expect(transparentPixels).toBe(20);
    expect(manyColorsSeen.size).toBeGreaterThan(1);
    expect(manyColorsSeen.size).toBeLessThanOrEqual(255);

    const opaqueMany = makeFrame(20, 15, (_x, _y, index) => [
      index % 256,
      Math.floor(index / 256) * 128,
      (index * 37) % 256,
      255,
    ]);
    const opaqueDecoded = decodeGif(encodeGif([opaqueMany]));
    const opaqueColors = new Set<string>();
    const opaqueData = opaqueDecoded.frames[0]!.data;
    for (let offset = 0; offset < opaqueData.length; offset += 4) {
      expect(opaqueData[offset + 3]).toBe(255);
      opaqueColors.add(
        `${opaqueData[offset]},${opaqueData[offset + 1]},${opaqueData[offset + 2]}`,
      );
    }
    expect(opaqueColors.size).toBeLessThanOrEqual(256);
  });

  it('128x128 渐变与 256x256 二值噪声覆盖 LZW 码宽增长与码表重置', () => {
    const gradient = makeFrame(
      128,
      128,
      (x, y) => [x * 2, y * 2, (x + y) % 256, 255],
      { delayMs: 100 },
    );
    const gradientDecoded = decodeGif(encodeGif([gradient]));
    expect(gradientDecoded.width).toBe(128);
    expect(gradientDecoded.height).toBe(128);
    expect(gradientDecoded.frames).toHaveLength(1);
    let errorSum = 0;
    const gradientOut = gradientDecoded.frames[0]!.data;
    for (let offset = 0; offset < gradient.data.length; offset += 4) {
      errorSum +=
        Math.abs((gradient.data[offset] ?? 0) - (gradientOut[offset] ?? 0)) +
        Math.abs((gradient.data[offset + 1] ?? 0) - (gradientOut[offset + 1] ?? 0)) +
        Math.abs((gradient.data[offset + 2] ?? 0) - (gradientOut[offset + 2] ?? 0));
    }
    const meanError = errorSum / ((128 * 128) * 3);
    expect(meanError).toBeLessThan(12);

    let seed = 12345;
    const randomByte = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed >>> 24;
    };
    const noise = makeFrame(
      256,
      256,
      () => {
        const bit = randomByte() & 1;
        return bit === 1 ? [255, 255, 255, 255] : [0, 0, 0, 255];
      },
      { delayMs: 40 },
    );
    const noiseBytes = encodeGif([noise]);
    const noiseDecoded = decodeGif(noiseBytes);
    expect(noiseDecoded.width).toBe(256);
    expect(noiseDecoded.height).toBe(256);
    expect(noiseBytes.length).toBeGreaterThan(1000);
    let mismatches = 0;
    const noiseOut = noiseDecoded.frames[0]!.data;
    for (let offset = 0; offset < noise.data.length; offset += 4) {
      if (
        noiseOut[offset] !== noise.data[offset] ||
        noiseOut[offset + 1] !== noise.data[offset + 1] ||
        noiseOut[offset + 2] !== noise.data[offset + 2] ||
        noiseOut[offset + 3] !== 255
      ) {
        mismatches += 1;
      }
    }
    expect(mismatches).toBe(0);
  });

  it('Floyd–Steinberg 抖动路径不崩溃且保持透明区域', () => {
    const gradient = makeFrame(
      32,
      32,
      (x, y) => [x * 8, y * 8, 128, 255],
      { delayMs: 100 },
    );
    const plain = decodeGif(encodeGif([gradient], { maxColors: 16 }));
    const dithered = decodeGif(
      encodeGif([gradient], { maxColors: 16, dither: true }),
    );
    expect(dithered.width).toBe(32);
    expect(dithered.height).toBe(32);
    const plainData = plain.frames[0]!.data;
    const ditherData = dithered.frames[0]!.data;
    let differingPixels = 0;
    let ditherError = 0;
    for (let offset = 0; offset < gradient.data.length; offset += 4) {
      if (plainData[offset] !== ditherData[offset] || plainData[offset + 1] !== ditherData[offset + 1]) {
        differingPixels += 1;
      }
      ditherError +=
        Math.abs((gradient.data[offset] ?? 0) - (ditherData[offset] ?? 0)) +
        Math.abs((gradient.data[offset + 1] ?? 0) - (ditherData[offset + 1] ?? 0)) +
        Math.abs((gradient.data[offset + 2] ?? 0) - (ditherData[offset + 2] ?? 0));
    }
    expect(differingPixels).toBeGreaterThan(0);
    expect(ditherError / ((32 * 32) * 3)).toBeLessThan(80);

    const semiTransparent = makeFrame(16, 16, (x) => {
      if (x < 8) return [x * 16, 40, 200, 255];
      return [10, 20, 30, 0];
    });
    const withAlpha = decodeGif(
      encodeGif([semiTransparent], { dither: true, maxColors: 8 }),
    );
    const alphaOut = withAlpha.frames[0]!;
    expect(pixelAt(alphaOut, 0, 0)[3]).toBe(255);
    expect(pixelAt(alphaOut, 15, 0)[3]).toBe(0);
    expect(pixelAt(alphaOut, 15, 15)[3]).toBe(0);

    for (const [width, height] of [[1, 1], [2, 1], [1, 3]] as const) {
      const tiny = makeFrame(width, height, (x, y) => [
        (x * 90 + y * 30) % 256,
        (y * 80 + 20) % 256,
        90,
        255,
      ]);
      const decoded = decodeGif(
        encodeGif([tiny], { dither: true, maxColors: 2 }),
      );
      expect(decoded.width).toBe(width);
      expect(decoded.height).toBe(height);
      expect(decoded.frames[0]!.data.length).toBe(width * height * 4);
    }
  });

  it('编码器为每帧写入处置方式 2，逐帧不残留上一帧像素', () => {
    const frames = [
      makeFrame(4, 1, (x) => (x < 2 ? [255, 0, 0, 255] : [0, 0, 0, 0]), {
        delayMs: 50,
      }),
      makeFrame(4, 1, (x) => (x >= 2 ? [0, 0, 255, 255] : [0, 0, 0, 0]), {
        delayMs: 50,
      }),
    ];
    const bytes = encodeGif(frames);
    const gceIndex = (() => {
      for (let index = 0; index + 2 < bytes.length; index += 1) {
        if (
          bytes[index] === 0x21 &&
          bytes[index + 1] === 0xf9 &&
          bytes[index + 2] === 0x04
        ) {
          return index;
        }
      }
      return -1;
    })();
    expect(gceIndex).toBeGreaterThanOrEqual(0);
    expect(((bytes[gceIndex + 3] ?? 0) >> 2) & 0x07).toBe(2);

    const decoded = decodeGif(bytes);
    expect(pixelAt(decoded.frames[0]!, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(pixelAt(decoded.frames[0]!, 2, 0)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(decoded.frames[1]!, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(decoded.frames[1]!, 2, 0)).toEqual([0, 0, 255, 255]);
  });

  it('编码参数校验：空帧、尺寸与数据长度、matte 格式错误均抛出', () => {
    expect(() => encodeGif([])).toThrow(/至少需要一帧/);
    const valid = solidFrame(2, 2, [1, 2, 3, 255]);
    expect(() =>
      encodeGif([{ ...valid, data: new Uint8ClampedArray(3) }]),
    ).toThrow(/RGBA 数据长度不匹配/);
    expect(() =>
      encodeGif([{ ...valid, width: 0, height: 2, data: new Uint8ClampedArray(0) }]),
    ).toThrow(/尺寸无效/);
    expect(() =>
      encodeGif([valid], { matte: [1, 2] as unknown as RGB }),
    ).toThrow(/matte/);
  });
});

describe('GIF 解码：手工构造帧、处置方式、隔行与扩展块', () => {
  it('处置方式 0/1 保留画布，透明像素不覆盖底层', () => {
    const bytes = buildHandcraftedGif({
      width: 4,
      height: 1,
      palette: [RED, GREEN, BLUE, WHITE],
      frames: [
        { width: 2, height: 1, indices: [0, 0], disposal: 1, delayCs: 5 },
        { width: 1, height: 1, left: 1, indices: [1], disposal: 0, delayCs: 6 },
        {
          width: 2,
          height: 1,
          indices: [3, 3],
          disposal: 0,
          transparentIndex: 3,
          delayCs: 0,
        },
      ],
    });
    const decoded = decodeGif(bytes);
    expect(decoded.width).toBe(4);
    expect(decoded.height).toBe(1);
    expect(decoded.frames).toHaveLength(3);
    expect(decoded.frames[0]!.delayMs).toBe(50);
    expect(decoded.frames[1]!.delayMs).toBe(60);
    expect(decoded.frames[2]!.delayMs).toBe(100);

    expect(Array.from(decoded.frames[0]!.data)).toEqual([
      255, 0, 0, 255,
      255, 0, 0, 255,
      0, 0, 0, 0,
      0, 0, 0, 0,
    ]);
    expect(Array.from(decoded.frames[1]!.data)).toEqual([
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 0, 0,
      0, 0, 0, 0,
    ]);
    expect(Array.from(decoded.frames[2]!.data)).toEqual([
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 0, 0,
      0, 0, 0, 0,
    ]);
  });

  it('处置方式 2 将上一帧区域清为透明背景', () => {
    const bytes = buildHandcraftedGif({
      width: 4,
      height: 1,
      palette: [RED, GREEN, BLUE, WHITE],
      frames: [
        { width: 2, height: 1, indices: [0, 0], disposal: 2, delayCs: 10 },
        { width: 1, height: 1, left: 1, indices: [1], disposal: 0, delayCs: 10 },
      ],
    });
    const decoded = decodeGif(bytes);
    expect(Array.from(decoded.frames[0]!.data)).toEqual([
      255, 0, 0, 255,
      255, 0, 0, 255,
      0, 0, 0, 0,
      0, 0, 0, 0,
    ]);
    // 上一帧区域 (0..1) 已清透明，仅 x=1 被第二帧覆盖为绿色
    expect(Array.from(decoded.frames[1]!.data)).toEqual([
      0, 0, 0, 0,
      0, 255, 0, 255,
      0, 0, 0, 0,
      0, 0, 0, 0,
    ]);
  });

  it('处置方式 3 恢复绘制前画布', () => {
    const bytes = buildHandcraftedGif({
      width: 4,
      height: 1,
      palette: [RED, GREEN, BLUE, WHITE],
      frames: [
        { width: 1, height: 1, indices: [0], disposal: 1, delayCs: 10 },
        { width: 1, height: 1, left: 1, indices: [1], disposal: 3, delayCs: 10 },
        {
          width: 1,
          height: 1,
          indices: [3],
          disposal: 0,
          transparentIndex: 3,
          delayCs: 10,
        },
      ],
    });
    const decoded = decodeGif(bytes);
    expect(decoded.frames).toHaveLength(3);
    expect(Array.from(decoded.frames[0]!.data.slice(0, 8))).toEqual([
      255, 0, 0, 255,
      0, 0, 0, 0,
    ]);
    // 第二帧叠加绿色
    expect(Array.from(decoded.frames[1]!.data.slice(0, 8))).toEqual([
      255, 0, 0, 255,
      0, 255, 0, 255,
    ]);
    // 第三帧仅绘制透明像素，画布已恢复到第二帧绘制前：只剩红色
    expect(Array.from(decoded.frames[2]!.data.slice(0, 8))).toEqual([
      255, 0, 0, 255,
      0, 0, 0, 0,
    ]);
  });

  it('隔行扫描、局部色表与小尺寸子块正确还原', () => {
    const palette: RGB[] = [RED, GREEN, BLUE, WHITE];
    const width = 4;
    const height = 8;
    const indices: number[] = [];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        indices.push((y + x) % 4);
      }
    }
    const bytes = buildHandcraftedGif({
      width,
      height,
      palette: null,
      comments: ['interlaced local palette'],
      frames: [
        {
          width,
          height,
          indices,
          palette,
          interlaced: true,
          subBlockSize: 2,
        },
      ],
    });
    const decoded = decodeGif(bytes);
    expect(decoded.width).toBe(width);
    expect(decoded.height).toBe(height);
    expect(decoded.frames).toHaveLength(1);
    const frame = decoded.frames[0]!;
    expect(frame.name).toBe('gif_000');
    expect(frame.delayMs).toBe(100);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const color = palette[(y + x) % 4]!;
        expect(pixelAt(frame, x, y)).toEqual([color[0], color[1], color[2], 255]);
      }
    }
  });

  it('跳过注释 / 纯文本 / 未知应用扩展，并解析 NETSCAPE 循环与延迟', () => {
    const plainTextExtension = [
      0x21, 0x01, 0x0c,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      0x02, 0x41, 0x42, 0x00,
    ];
    const unknownAppExtension = [
      0x21, 0xff, 0x0b, ...asciiBytes('XMP DataXMP'), 0x00,
    ];
    const bytes = buildHandcraftedGif({
      width: 2,
      height: 1,
      palette: [RED, GREEN],
      loopCount: 5,
      comments: ['hello comment'],
      rawBlocks: [...plainTextExtension, ...unknownAppExtension],
      frames: [
        { width: 2, height: 1, indices: [0, 1], delayCs: 7 },
        { width: 2, height: 1, indices: [1, 0] },
      ],
    });
    const decoded = decodeGif(bytes);
    expect(decoded.loopCount).toBe(5);
    expect(decoded.frames).toHaveLength(2);
    expect(decoded.frames.map((frame) => frame.delayMs)).toEqual([70, 100]);
    expect(decoded.durationMs).toBe(170);
    expect(Array.from(decoded.frames[0]!.data)).toEqual([
      255, 0, 0, 255,
      0, 255, 0, 255,
    ]);
    expect(Array.from(decoded.frames[1]!.data)).toEqual([
      0, 255, 0, 255,
      255, 0, 0, 255,
    ]);
  });

  it('支持 GIF87a 无扩展静态图并默认 100ms 延迟', () => {
    const bytes = buildHandcraftedGif({
      version: 'GIF87a',
      width: 2,
      height: 1,
      palette: [BLUE, WHITE],
      frames: [{ width: 2, height: 1, indices: [0, 1] }],
    });
    expect(isGifBytes(bytes)).toBe(true);
    const decoded = decodeGif(bytes);
    expect(decoded.loopCount).toBe(1);
    expect(decoded.frames[0]!.delayMs).toBe(100);
    expect(decoded.durationMs).toBe(100);
    expect(Array.from(decoded.frames[0]!.data)).toEqual([
      0, 0, 255, 255,
      255, 255, 255, 255,
    ]);
  });
});

describe('GIF 解码：畸形数据拒绝', () => {
  it('拒绝非法签名、过短文件与截断数据', () => {
    expect(() => decodeGif(new Uint8Array(0))).toThrow(/截断/);
    expect(() => decodeGif(Uint8Array.from(asciiBytes('GIF89')))).toThrow(/截断/);
    expect(() => decodeGif(Uint8Array.from(asciiBytes('GIF90a')))).toThrow(/签名/);
    expect(() =>
      decodeGif(Uint8Array.from([...asciiBytes('GIF89a'), 1, 0])),
    ).toThrow(/截断/);

    const valid = buildHandcraftedGif({
      width: 2,
      height: 2,
      palette: [RED, GREEN],
      frames: [{ width: 2, height: 2, indices: [0, 1, 1, 0] }],
    });
    expect(() => decodeGif(valid.subarray(0, valid.length - 1))).toThrow(/GIF/);
    expect(() => decodeGif(valid.subarray(0, 20))).toThrow(/GIF/);
  });

  it('拒绝缺少颜色表、空帧与非法数据块', () => {
    const noTable = concatBytes(
      asciiBytes('GIF89a'),
      [2, 0, 1, 0, 0x00, 0, 0],
      [0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0x00],
      [2, ...wrapSubBlocks(literalLzwBytes([0, 0], 2)), 0x3b],
    );
    expect(() => decodeGif(noTable)).toThrow(/缺少颜色表/);

    const noFrames = buildHandcraftedGif({
      width: 2,
      height: 2,
      palette: [RED, GREEN],
      frames: [],
    });
    expect(() => decodeGif(noFrames)).toThrow(/不包含任何图像帧/);

    const badBlock = concatBytes(
      buildHandcraftedGif({
        width: 1,
        height: 1,
        palette: [RED, GREEN],
        frames: [],
        trailer: false,
      }),
      [0x99, 0x3b],
    );
    expect(() => decodeGif(badBlock)).toThrow(/无效的 GIF 数据块标识/);
  });

  it('拒绝非法逻辑屏幕尺寸与图形控制扩展', () => {
    const zeroWidth = concatBytes(
      asciiBytes('GIF89a'),
      [0, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x3b],
    );
    expect(() => decodeGif(zeroWidth)).toThrow(/尺寸无效/);

    const huge = concatBytes(
      asciiBytes('GIF89a'),
      [0xff, 0xff, 0xff, 0xff, 0x00, 0, 0, 0x3b],
    );
    expect(() => decodeGif(huge)).toThrow(/尺寸无效/);

    const badGce = concatBytes(
      asciiBytes('GIF89a'),
      [1, 0, 1, 0, 0x80, 0, 0, 255, 0, 0, 0, 0, 0, 0],
      [0x21, 0xf9, 0x03, 0x00, 0x00, 0x00, 0x00],
      [0x3b],
    );
    expect(() => decodeGif(badGce)).toThrow(/图形控制扩展块大小无效/);
  });

  it('拒绝非法 LZW 最小码长、非法码、越界颜色索引与截断码流', () => {
    const basePalette = [RED, GREEN, BLUE, WHITE];
    const valid = buildHandcraftedGif({
      width: 2,
      height: 1,
      palette: basePalette,
      frames: [{ width: 2, height: 1, indices: [0, 0] }],
    });
    // 4 色全局色表：头部 6 + LSD 7 + GCT 12 = 25，图像描述符 10 字节后即最小码长
    const minCodeOffset = 6 + 7 + basePalette.length * 3 + 10;
    expect(valid[minCodeOffset]).toBe(2);
    const badMinCode = new Uint8Array(valid);
    badMinCode[minCodeOffset] = 9;
    expect(() => decodeGif(badMinCode)).toThrow(/最小码长无效/);

    const invalidCodeData = packFixedWidthCodes([6], 3);
    const invalidLzw = concatBytes(
      asciiBytes('GIF89a'),
      [2, 0, 1, 0, 0x81, 0, 0],
      [255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255],
      [0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0x00],
      [2, ...wrapSubBlocks(invalidCodeData), 0x3b],
    );
    expect(() => decodeGif(invalidLzw)).toThrow(/LZW 无效码/);

    const truncatedLzw = concatBytes(
      asciiBytes('GIF89a'),
      [2, 0, 1, 0, 0x81, 0, 0],
      [255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255],
      [0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0x00],
      [2, 0x00, 0x3b],
    );
    expect(() => decodeGif(truncatedLzw)).toThrow(/LZW/);

    const badSubBlock = concatBytes(
      asciiBytes('GIF89a'),
      [1, 0, 1, 0, 0x81, 0, 0],
      [255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255],
      [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x00],
      [2, 5, 0x00, 0x01, 0x3b],
    );
    expect(() => decodeGif(badSubBlock)).toThrow(/截断|子块/);

    const outOfRangeIndex = buildHandcraftedGif({
      width: 1,
      height: 1,
      palette: [RED, GREEN],
      frames: [{ width: 1, height: 1, indices: [3] }],
    });
    expect(() => decodeGif(outOfRangeIndex)).toThrow(/颜色索引越界/);
  });

  it('缺少结束标记 0x3B 时拒绝并报告截断', () => {
    const noTrailer = buildHandcraftedGif({
      width: 2,
      height: 1,
      palette: [RED, GREEN],
      frames: [{ width: 2, height: 1, indices: [0, 1] }],
      trailer: false,
    });
    expect(() => decodeGif(noTrailer)).toThrow(/缺少结束标记/);
  });
});

describe('decodeGif 资源上限', () => {
  it('按 maxFrames / maxBytes 提前拒绝超预算 GIF', () => {
    const frames = [
      solidFrame(4, 4, [255, 0, 0, 255], 100, 'a'),
      solidFrame(4, 4, [0, 0, 255, 255], 100, 'b'),
    ];
    const bytes = encodeGif(frames, { loop: true });
    expect(decodeGif(bytes).frames).toHaveLength(2);
    expect(() => decodeGif(bytes, { maxFrames: 1 })).toThrow(/帧数量超过上限/);
    expect(() => decodeGif(bytes, { maxBytes: 63 })).toThrow(/内存预算不足/);
    expect(() => decodeGif(bytes, { maxBytes: 70 })).toThrow(/超出内存预算/);
    expect(decodeGif(bytes, { maxFrames: 2, maxBytes: 128 }).frames).toHaveLength(2);
  });
});
