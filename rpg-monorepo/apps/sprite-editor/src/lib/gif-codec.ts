/**
 * 纯 TypeScript、零依赖的 GIF89a 解码器 / 编码器。
 *
 * 面向精灵序列帧工作流设计：
 * - 解码：完整解析 GIF87a / GIF89a，支持全局 / 局部色表、Graphic Control Extension、
 *   NETSCAPE2.0 循环次数、隔行扫描、LZW 子块、处置方式 0/1/2/3 与透明色，
 *   最终把每一帧合成为逻辑屏幕尺寸的完整 RGBA 帧；
 * - 编码：把 RGBA 帧量化为不超过 maxColors 的调色板（低色数时保留精确颜色，
 *   否则使用中位切分 median-cut），支持可选的 Floyd–Steinberg 抖动、透明色与
 *   哑光背景（matte）铺底，输出带每帧局部色表、处置方式 2 的动画 GIF89a。
 *
 * 重要语义说明（GIF 只能表达 1-bit 透明，无法表达半透明）：
 * - 未设置 matte 时：alpha < transparentThreshold（默认 128）的像素写为透明索引；
 *   alpha >= transparentThreshold 的像素（包括 128..254 的半透明像素）按原 RGB
 *   当作完全不透明像素编码。需要保留半透明观感时，可在导出前自行做 matte 铺底；
 * - 设置 matte 时：所有像素按 alpha 叠加到 matte 颜色上，输出完全不透明 GIF
 *   （不写入透明索引，transparentThreshold 被忽略）；
 * - 帧延迟换算为 1/100 秒：正延迟四舍五入且至少 1cs、至多 65535cs；0 / 负数 /
 *   NaN 写为 0cs（“尽可能快 / 由播放器决定”）。解码时 0cs 或缺失延迟统一回退为
 *   100ms，其余为 delayCs * 10ms（与主流播放器对极小延迟的处理不同，这里不做
 *   20ms 下限钳制，以便编辑器精确控制时间线）；
 * - GIF 格式本身不保存帧名称；解码时按 `gif_000` 规则生成名称与唯一 ID。
 * - 不同尺寸的输入帧按左上角对齐合成到最大宽高画布，空余区域视为透明。
 */

import type { RGB, RGBAFrame } from './sequence-model';

export interface GifEncodeOptions {
  /** 是否写入 NETSCAPE2.0 无限循环扩展（默认 true，loopCount = 0 表示无限循环）；false 时省略该扩展。 */
  loop?: boolean;
  /** 透明阈值 0..255（默认 128）：未设置 matte 时 alpha 低于该值写为透明，其余按不透明处理。 */
  transparentThreshold?: number;
  /** 调色板最大颜色数（默认 256，钳制到 2..256）；需要透明色时最多使用 255 个不透明色 + 1 个透明槽。 */
  maxColors?: number;
  /** 哑光铺底颜色 [r, g, b]；设置后所有像素叠加到该颜色上，输出完全不透明 GIF。 */
  matte?: RGB | null;
  /** 是否对量化后的帧使用 Floyd–Steinberg 误差扩散抖动（默认 false；精确调色板时不起作用）。 */
  dither?: boolean;
}

export interface GifDecodeResult {
  width: number;
  height: number;
  frames: RGBAFrame[];
  /** NETSCAPE2.0 循环次数：0 表示无限循环；未出现扩展时为 1（播放一次）。 */
  loopCount: number;
  /** 所有帧 delayMs 之和。 */
  durationMs: number;
}

export interface GifDecodeOptions {
  /** 最多允许解码的帧数（默认内部上限 10000） */
  maxFrames?: number;
  /** 预计 RGBA 内存上限（字节）；超出时在分配/合成下一帧前抛出错误 */
  maxBytes?: number;
}

const GIF_SIGNATURE_87 = 'GIF87a';
const GIF_SIGNATURE_89 = 'GIF89a';
const MAX_GIF_DIMENSION = 65535;
const MAX_GIF_PIXELS = 64_000_000;
const MAX_GIF_FRAMES = 10_000;
const MAX_IMAGE_DATA_BYTES = 64 * 1024 * 1024;
const DEFAULT_DECODE_DELAY_MS = 100;
const MAX_LZW_CODE = 4096;
const MAX_LZW_CODE_WIDTH = 12;
const COLOR_CACHE_LIMIT = 65_536;

/* ------------------------------------------------------------------ */
/* 基础工具                                                             */
/* ------------------------------------------------------------------ */

function clampByte(value: number): number {
  return Number.isFinite(value) ? Math.min(255, Math.max(0, Math.round(value))) : 0;
}

function isValidDimension(width: number, height: number): boolean {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0 &&
    width <= MAX_GIF_DIMENSION &&
    height <= MAX_GIF_DIMENSION &&
    width * height <= MAX_GIF_PIXELS
  );
}

function asciiFromBytes(bytes: Uint8Array): string {
  let result = '';
  for (let index = 0; index < bytes.length; index += 1) {
    result += String.fromCharCode(bytes[index] ?? 0);
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* 字节读取 / 写入                                                      */
/* ------------------------------------------------------------------ */

class GifReader {
  private readonly bytes: Uint8Array;

  private offset = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  get remaining(): number {
    return this.bytes.length - this.offset;
  }

  readByte(context: string): number {
    if (this.offset >= this.bytes.length) {
      throw new Error(`GIF 数据截断：读取${context}时意外结束（偏移 ${this.offset}）`);
    }
    const value = this.bytes[this.offset]!;
    this.offset += 1;
    return value;
  }

  readUint16(context: string): number {
    const low = this.readByte(context);
    const high = this.readByte(context);
    return low | (high << 8);
  }

  readBytes(count: number, context: string): Uint8Array {
    if (count < 0 || this.offset + count > this.bytes.length) {
      throw new Error(
        `GIF 数据截断：读取${context}需要 ${count} 字节，仅剩 ${this.remaining} 字节`,
      );
    }
    const slice = this.bytes.subarray(this.offset, this.offset + count);
    this.offset += count;
    return slice;
  }

  skipBytes(count: number, context: string): void {
    this.readBytes(count, context);
  }

  /** 读取并拼接子块，直到长度为 0 的终止块；总长度受限以防畸形数据耗尽内存。 */
  readSubBlocks(context: string, maxTotalBytes = MAX_IMAGE_DATA_BYTES): Uint8Array {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const length = this.readByte(`${context}子块长度`);
      if (length === 0) break;
      if (this.offset + length > this.bytes.length) {
        throw new Error(
          `GIF 数据截断：${context}子块声明 ${length} 字节，仅剩 ${this.remaining} 字节`,
        );
      }
      total += length;
      if (total > maxTotalBytes) {
        throw new Error(`GIF ${context}数据过大：超过 ${maxTotalBytes} 字节上限`);
      }
      chunks.push(this.bytes.subarray(this.offset, this.offset + length));
      this.offset += length;
    }
    if (chunks.length === 0) return new Uint8Array(0);
    if (chunks.length === 1) return chunks[0]!;
    const merged = new Uint8Array(total);
    let cursor = 0;
    for (const chunk of chunks) {
      merged.set(chunk, cursor);
      cursor += chunk.length;
    }
    return merged;
  }

  skipSubBlocks(context: string): void {
    for (;;) {
      const length = this.readByte(`${context}子块长度`);
      if (length === 0) return;
      if (this.offset + length > this.bytes.length) {
        throw new Error(
          `GIF 数据截断：${context}子块声明 ${length} 字节，仅剩 ${this.remaining} 字节`,
        );
      }
      this.offset += length;
    }
  }

  readColorTable(entryCount: number, context: string): Uint8Array {
    return this.readBytes(entryCount * 3, context);
  }
}

class ByteWriter {
  private buffer = new Uint8Array(1024);

  private length = 0;

  private ensure(extra: number): void {
    const required = this.length + extra;
    if (required <= this.buffer.length) return;
    let capacity = this.buffer.length;
    while (capacity < required) {
      capacity *= 2;
    }
    const next = new Uint8Array(capacity);
    next.set(this.buffer.subarray(0, this.length));
    this.buffer = next;
  }

  pushByte(value: number): void {
    this.ensure(1);
    this.buffer[this.length] = value & 0xff;
    this.length += 1;
  }

  pushUint16(value: number): void {
    this.pushByte(value & 0xff);
    this.pushByte((value >> 8) & 0xff);
  }

  pushBytes(bytes: Uint8Array): void {
    this.ensure(bytes.length);
    this.buffer.set(bytes, this.length);
    this.length += bytes.length;
  }

  pushAscii(text: string): void {
    for (let index = 0; index < text.length; index += 1) {
      this.pushByte(text.charCodeAt(index));
    }
  }

  toUint8Array(): Uint8Array {
    return this.buffer.slice(0, this.length);
  }
}

/** GIF 数据子块写入器：每块最多 255 字节，finish() 写入 0 终止符。 */
class GifBlockWriter {
  private readonly block = new Uint8Array(255);

  private readonly writer: ByteWriter;

  private length = 0;

  constructor(writer: ByteWriter) {
    this.writer = writer;
  }

  writeByte(value: number): void {
    this.block[this.length] = value & 0xff;
    this.length += 1;
    if (this.length === 255) {
      this.flush();
    }
  }

  flush(): void {
    if (this.length === 0) return;
    this.writer.pushByte(this.length);
    this.writer.pushBytes(this.block.subarray(0, this.length));
    this.length = 0;
  }

  finish(): void {
    this.flush();
    this.writer.pushByte(0);
  }
}

/* ------------------------------------------------------------------ */
/* GIF 解码：LZW                                                        */
/* ------------------------------------------------------------------ */

/**
 * 解码 GIF LZW 码流为像素索引。
 * 支持 clear / EOI、码宽增长（minCodeSize 2..8 -> 最大 12 位）、KwKwK 特例与子块拼接数据。
 */
function decodeLzw(
  data: Uint8Array,
  minCodeSize: number,
  expectedPixels: number,
): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const endOfInfo = clearCode + 1;
  const prefix = new Int16Array(MAX_LZW_CODE).fill(-1);
  const suffix = new Uint8Array(MAX_LZW_CODE);
  const stack = new Uint8Array(MAX_LZW_CODE);
  const output = new Uint8Array(expectedPixels);

  let byteIndex = 0;
  let bitAccumulator = 0;
  let bitCount = 0;

  const readCode = (codeSize: number): number => {
    while (bitCount < codeSize) {
      if (byteIndex >= data.length) {
        throw new Error('GIF LZW 码流截断：数据在解码完成前结束');
      }
      bitAccumulator |= data[byteIndex]! << bitCount;
      bitCount += 8;
      byteIndex += 1;
    }
    const code = bitAccumulator & ((1 << codeSize) - 1);
    bitAccumulator >>>= codeSize;
    bitCount -= codeSize;
    return code;
  };

  let codeSize = minCodeSize + 1;
  let nextCode = endOfInfo + 1;
  let previousCode = -1;
  let outputLength = 0;

  /** 把 startCode 对应的字符串按倒序压入 stack，返回栈顶长度；栈底（stack[top-1]）即首字符。 */
  const expandToStack = (startCode: number, allowedNextCode: number): number => {
    let current = startCode;
    let top = 0;
    while (current >= clearCode) {
      if (current < clearCode + 2 || current >= allowedNextCode) {
        throw new Error(`GIF LZW 无效码表引用：${current}`);
      }
      if (top >= stack.length) {
        throw new Error('GIF LZW 字符串长度超出字典上限');
      }
      const parent = prefix[current] ?? -1;
      if (parent < 0) {
        throw new Error(`GIF LZW 码表项损坏：${current}`);
      }
      stack[top] = suffix[current] ?? 0;
      top += 1;
      current = parent;
    }
    if (current < 0 || current >= clearCode) {
      throw new Error(`GIF LZW 码表根节点无效：${current}`);
    }
    if (top >= stack.length) {
      throw new Error('GIF LZW 字符串长度超出字典上限');
    }
    stack[top] = current;
    return top + 1;
  };

  while (outputLength < expectedPixels) {
    let code: number;
    try {
      code = readCode(codeSize);
    } catch {
      throw new Error(
        `GIF LZW 数据截断：仅解码 ${outputLength}/${expectedPixels} 像素`,
      );
    }

    if (code === clearCode) {
      codeSize = minCodeSize + 1;
      nextCode = endOfInfo + 1;
      previousCode = -1;
      continue;
    }
    if (code === endOfInfo) {
      break;
    }

    let first: number;

    if (code === nextCode) {
      // KwKwK 特例：当前码尚未写入字典，等价于 previous + first(previous)
      if (previousCode < 0) {
        throw new Error(`GIF LZW 无效码：首个数据码不能是未定义码 ${code}`);
      }
      const top = expandToStack(previousCode, nextCode);
      first = stack[top - 1] ?? 0;
      if (outputLength + top + 1 > expectedPixels) {
        throw new Error(
          `GIF LZW 解码像素数超过帧尺寸：期望 ${expectedPixels}，实际超出 ${outputLength + top + 1 - expectedPixels}`,
        );
      }
      for (let index = top - 1; index >= 0; index -= 1) {
        output[outputLength] = stack[index] ?? 0;
        outputLength += 1;
      }
      output[outputLength] = first;
      outputLength += 1;
    } else if (code < nextCode) {
      if (code < clearCode) {
        first = code;
        if (outputLength + 1 > expectedPixels) {
          throw new Error(
            `GIF LZW 解码像素数超过帧尺寸：期望 ${expectedPixels}`,
          );
        }
        output[outputLength] = code;
        outputLength += 1;
      } else {
        if (code < clearCode + 2) {
          throw new Error(`GIF LZW 无效码：${code}`);
        }
        const top = expandToStack(code, nextCode);
        first = stack[top - 1] ?? 0;
        if (outputLength + top > expectedPixels) {
          throw new Error(
            `GIF LZW 解码像素数超过帧尺寸：期望 ${expectedPixels}，实际超出 ${outputLength + top - expectedPixels}`,
          );
        }
        for (let index = top - 1; index >= 0; index -= 1) {
          output[outputLength] = stack[index] ?? 0;
          outputLength += 1;
        }
      }
    } else {
      throw new Error(`GIF LZW 无效码：${code} 超出当前码表范围 ${nextCode}`);
    }

    if (previousCode >= 0 && nextCode < MAX_LZW_CODE) {
      prefix[nextCode] = previousCode;
      suffix[nextCode] = first;
      nextCode += 1;
      if (nextCode === 1 << codeSize && codeSize < MAX_LZW_CODE_WIDTH) {
        codeSize += 1;
      }
    }
    previousCode = code;
  }

  if (outputLength !== expectedPixels) {
    throw new Error(
      `GIF LZW 数据不完整：仅解码 ${outputLength}/${expectedPixels} 像素`,
    );
  }
  return output;
}

/* ------------------------------------------------------------------ */
/* GIF 解码：帧合成                                                     */
/* ------------------------------------------------------------------ */

interface GraphicControlState {
  disposal: number;
  transparent: boolean;
  transparentIndex: number;
  delayCs: number;
}

function createGraphicControlState(): GraphicControlState {
  return {
    disposal: 0,
    transparent: false,
    transparentIndex: -1,
    delayCs: 0,
  };
}

function buildInterlacedRowOrder(height: number): Uint32Array {
  const order = new Uint32Array(height);
  let cursor = 0;
  const passes: ReadonlyArray<readonly [number, number]> = [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ];
  for (const [start, step] of passes) {
    for (let y = start; y < height; y += step) {
      if (cursor < height) {
        order[cursor] = y;
        cursor += 1;
      }
    }
  }
  return order;
}

function clearCanvasRegion(
  canvas: Uint8ClampedArray,
  canvasWidth: number,
  canvasHeight: number,
  regionX: number,
  regionY: number,
  regionWidth: number,
  regionHeight: number,
): void {
  const startX = Math.max(0, regionX);
  const startY = Math.max(0, regionY);
  const endX = Math.min(canvasWidth, regionX + regionWidth);
  const endY = Math.min(canvasHeight, regionY + regionHeight);
  if (startX >= endX || startY >= endY) return;
  for (let y = startY; y < endY; y += 1) {
    const rowStart = (y * canvasWidth + startX) * 4;
    const rowEnd = (y * canvasWidth + endX) * 4;
    canvas.fill(0, rowStart, rowEnd);
  }
}

export function isGifBytes(bytes: Uint8Array): boolean {
  if (!(bytes instanceof Uint8Array) || bytes.length < 6) return false;
  const signature = asciiFromBytes(bytes.subarray(0, 6));
  return signature === GIF_SIGNATURE_87 || signature === GIF_SIGNATURE_89;
}

/**
 * 解码 GIF87a / GIF89a 为完整逻辑屏幕尺寸的 RGBA 帧序列。
 * - 初始画布完全透明；处置方式 2 将帧区域清为透明，3 恢复绘制前画布，0/1 保留画布；
 * - 帧内透明像素不覆盖画布已有内容（符合 GIF 渐进合成语义）；
 * - delayCs 为 0 或缺失时 delayMs 回退为 100ms，否则 delayMs = delayCs * 10；
 * - 越界帧矩形按逻辑屏幕裁剪；缺少终止符 / 帧 / 色表、LZW 非法或截断均抛出带上下文的 Error。
 */
export function decodeGif(
  bytes: Uint8Array,
  options: GifDecodeOptions = {},
): GifDecodeResult {
  if (!(bytes instanceof Uint8Array)) {
    throw new Error('GIF 解码失败：输入必须是 Uint8Array');
  }
  if (bytes.length < 6) {
    throw new Error(`GIF 数据截断：文件头至少需要 6 字节，实际 ${bytes.length}`);
  }
  const signature = asciiFromBytes(bytes.subarray(0, 6));
  if (signature !== GIF_SIGNATURE_87 && signature !== GIF_SIGNATURE_89) {
    throw new Error(`无效的 GIF 签名：期望 GIF87a / GIF89a，实际 ${JSON.stringify(signature)}`);
  }

  const reader = new GifReader(bytes);
  try {
    reader.skipBytes(6, '文件头');
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'GIF 文件头读取失败');
  }

  const width = reader.readUint16('逻辑屏幕宽度');
  const height = reader.readUint16('逻辑屏幕高度');
  if (!isValidDimension(width, height)) {
    throw new Error(`GIF 逻辑屏幕尺寸无效：${width}x${height}`);
  }
  const screenPacked = reader.readByte('逻辑屏幕标志');
  // 背景色索引与像素宽高比：当前按“透明背景”语义处理，保留读取以校验字段完整性。
  reader.readByte('背景色索引');
  reader.readByte('像素宽高比');

  let globalColorTable: Uint8Array | null = null;
  if ((screenPacked & 0x80) !== 0) {
    const tableEntries = 1 << ((screenPacked & 0x07) + 1);
    globalColorTable = reader.readColorTable(tableEntries, '全局色表');
  }

  const frameBytes = width * height * 4;
  const maxFrames =
    options.maxFrames !== undefined
      ? Math.max(1, Math.min(MAX_GIF_FRAMES, Math.floor(options.maxFrames)))
      : MAX_GIF_FRAMES;
  const maxBytes =
    options.maxBytes !== undefined && Number.isFinite(options.maxBytes)
      ? Math.max(0, Math.floor(options.maxBytes))
      : Number.POSITIVE_INFINITY;
  if (frameBytes > maxBytes) {
    throw new Error(
      `GIF 内存预算不足：单帧 ${width}x${height} 需要 ${frameBytes} 字节，超过上限 ${maxBytes} 字节`,
    );
  }
  const canvas = new Uint8ClampedArray(frameBytes);
  const frames: RGBAFrame[] = [];
  let loopCount = 1;
  let pendingGce = createGraphicControlState();
  let hasTrailer = false;

  while (reader.remaining > 0) {
    const introducer = reader.readByte('数据块标识');

    if (introducer === 0x3b) {
      hasTrailer = true;
      break;
    }

    if (introducer === 0x00) {
      // 容错：忽略数据块之间的填充零字节。
      continue;
    }

    if (introducer === 0x21) {
      const label = reader.readByte('扩展块标签');

      if (label === 0xf9) {
        const blockSize = reader.readByte('图形控制扩展块大小');
        if (blockSize !== 4) {
          throw new Error(`GIF 图形控制扩展块大小无效：期望 4，实际 ${blockSize}`);
        }
        const packed = reader.readByte('图形控制扩展标志');
        const delayCs = reader.readUint16('图形控制扩展延迟');
        const transparentColorIndex = reader.readByte('图形控制扩展透明色索引');
        const terminator = reader.readByte('图形控制扩展终止符');
        if (terminator !== 0) {
          throw new Error(
            `GIF 图形控制扩展终止符无效：期望 0，实际 ${terminator}`,
          );
        }
        const transparent = (packed & 0x01) !== 0;
        pendingGce = {
          disposal: (packed >> 2) & 0x07,
          transparent,
          transparentIndex: transparent ? transparentColorIndex : -1,
          delayCs,
        };
        continue;
      }

      if (label === 0xff) {
        const identifierLength = reader.readByte('应用扩展标识长度');
        const identifier = asciiFromBytes(
          reader.readBytes(identifierLength, '应用扩展标识'),
        );
        if (identifier === 'NETSCAPE2.0' || identifier === 'ANIMEXTS1.0') {
          for (;;) {
            const subLength = reader.readByte('应用扩展子块长度');
            if (subLength === 0) break;
            const data = reader.readBytes(subLength, '应用扩展子块');
            if (data.length >= 3 && data[0] === 1) {
              loopCount = (data[1] ?? 0) | ((data[2] ?? 0) << 8);
            }
          }
        } else {
          reader.skipSubBlocks('应用扩展');
        }
        continue;
      }

      if (label === 0x01) {
        const headerLength = reader.readByte('纯文本扩展块大小');
        reader.skipBytes(headerLength, '纯文本扩展头');
        reader.skipSubBlocks('纯文本扩展');
        continue;
      }

      reader.skipSubBlocks(label === 0xfe ? '注释扩展' : `扩展块 0x${label.toString(16)}`);
      continue;
    }

    if (introducer === 0x2c) {
      const left = reader.readUint16('图像描述符左侧坐标');
      const top = reader.readUint16('图像描述符顶部坐标');
      const frameWidth = reader.readUint16('图像描述符宽度');
      const frameHeight = reader.readUint16('图像描述符高度');
      if (!isValidDimension(frameWidth, frameHeight)) {
        throw new Error(`GIF 图像帧尺寸无效：${frameWidth}x${frameHeight}`);
      }
      const packed = reader.readByte('图像描述符标志');
      const hasLocalColorTable = (packed & 0x80) !== 0;
      const interlaced = (packed & 0x40) !== 0;

      let colorTable = globalColorTable;
      if (hasLocalColorTable) {
        const tableEntries = 1 << ((packed & 0x07) + 1);
        colorTable = reader.readColorTable(tableEntries, '局部色表');
      }
      if (!colorTable) {
        throw new Error('GIF 图像缺少颜色表：既无全局色表也无局部色表');
      }
      const paletteSize = Math.floor(colorTable.length / 3);

      const minCodeSize = reader.readByte('LZW 最小码长');
      if (minCodeSize < 2 || minCodeSize > 8) {
        throw new Error(`GIF LZW 最小码长无效：${minCodeSize}（允许 2..8）`);
      }
      const compressed = reader.readSubBlocks('图像数据');
      const indices = decodeLzw(compressed, minCodeSize, frameWidth * frameHeight);

      const disposal = pendingGce.disposal;
      if (frames.length >= maxFrames) {
        throw new Error(`GIF 帧数量超过上限 ${maxFrames}`);
      }
      const requiredBytes =
        (frames.length + 1) * frameBytes + (disposal === 3 ? frameBytes : 0);
      if (requiredBytes > maxBytes) {
        throw new Error(
          `GIF 解码超出内存预算：需要 ${requiredBytes} 字节，超过上限 ${maxBytes} 字节`,
        );
      }
      const previousCanvas =
        disposal === 3 ? new Uint8ClampedArray(canvas) : null;
      const rowOrder = interlaced ? buildInterlacedRowOrder(frameHeight) : null;

      for (let sourceY = 0; sourceY < frameHeight; sourceY += 1) {
        const targetY = top + (rowOrder ? (rowOrder[sourceY] ?? sourceY) : sourceY);
        if (targetY >= height) continue;
        const sourceRow = sourceY * frameWidth;
        for (let sourceX = 0; sourceX < frameWidth; sourceX += 1) {
          const targetX = left + sourceX;
          if (targetX >= width) continue;
          const colorIndex = indices[sourceRow + sourceX] ?? 0;
          if (pendingGce.transparent && colorIndex === pendingGce.transparentIndex) {
            // 透明像素保留画布底层内容。
            continue;
          }
          if (colorIndex >= paletteSize) {
            throw new Error(
              `GIF 颜色索引越界：索引 ${colorIndex} 超出调色板 ${paletteSize} 色`,
            );
          }
          const paletteOffset = colorIndex * 3;
          const canvasOffset = (targetY * width + targetX) * 4;
          canvas[canvasOffset] = colorTable[paletteOffset] ?? 0;
          canvas[canvasOffset + 1] = colorTable[paletteOffset + 1] ?? 0;
          canvas[canvasOffset + 2] = colorTable[paletteOffset + 2] ?? 0;
          canvas[canvasOffset + 3] = 255;
        }
      }

      const frameIndex = frames.length;
      const suffix = String(frameIndex).padStart(3, '0');
      frames.push({
        id: `gif-frame-${suffix}`,
        name: `gif_${suffix}`,
        width,
        height,
        data: new Uint8ClampedArray(canvas),
        delayMs:
          pendingGce.delayCs > 0
            ? pendingGce.delayCs * 10
            : DEFAULT_DECODE_DELAY_MS,
      });

      if (disposal === 2) {
        // 恢复为背景：编辑器场景统一按透明处理（初始画布也是透明的）。
        clearCanvasRegion(
          canvas,
          width,
          height,
          left,
          top,
          frameWidth,
          frameHeight,
        );
      } else if (disposal === 3 && previousCanvas) {
        canvas.set(previousCanvas);
      }

      pendingGce = createGraphicControlState();
      continue;
    }

    throw new Error(
      `无效的 GIF 数据块标识 0x${introducer.toString(16)}（偏移 ${reader.remaining === 0 ? bytes.length : bytes.length - reader.remaining - 1}）`,
    );
  }

  if (!hasTrailer) {
    throw new Error('GIF 数据截断：缺少结束标记 0x3B');
  }
  if (frames.length === 0) {
    throw new Error('GIF 不包含任何图像帧');
  }

  const durationMs = frames.reduce((sum, frame) => sum + frame.delayMs, 0);
  return { width, height, frames, loopCount, durationMs };
}

/* ------------------------------------------------------------------ */
/* GIF 编码：调色板量化                                                 */
/* ------------------------------------------------------------------ */

interface ColorEntry {
  r: number;
  g: number;
  b: number;
  count: number;
}

interface ColorBox {
  entries: ColorEntry[];
  count: number;
  rMin: number;
  rMax: number;
  gMin: number;
  gMax: number;
  bMin: number;
  bMax: number;
  priority: number;
}

function createColorBox(entries: ColorEntry[]): ColorBox {
  let rMin = 255;
  let rMax = 0;
  let gMin = 255;
  let gMax = 0;
  let bMin = 255;
  let bMax = 0;
  let count = 0;
  for (const entry of entries) {
    if (entry.r < rMin) rMin = entry.r;
    if (entry.r > rMax) rMax = entry.r;
    if (entry.g < gMin) gMin = entry.g;
    if (entry.g > gMax) gMax = entry.g;
    if (entry.b < bMin) bMin = entry.b;
    if (entry.b > bMax) bMax = entry.b;
    count += entry.count;
  }
  const maxRange = Math.max(rMax - rMin, gMax - gMin, bMax - bMin);
  return {
    entries,
    count,
    rMin,
    rMax,
    gMin,
    gMax,
    bMin,
    bMax,
    priority: maxRange * Math.sqrt(count),
  };
}

function splitColorBox(box: ColorBox): [ColorBox, ColorBox] | null {
  if (box.entries.length <= 1) return null;
  const rRange = box.rMax - box.rMin;
  const gRange = box.gMax - box.gMin;
  const bRange = box.bMax - box.bMin;
  let channel: 'r' | 'g' | 'b' = 'r';
  if (gRange >= rRange && gRange >= bRange) {
    channel = 'g';
  } else if (bRange >= rRange && bRange >= gRange) {
    channel = 'b';
  }
  const sorted = [...box.entries].sort((left, right) => {
    if (left[channel] !== right[channel]) {
      return left[channel] - right[channel];
    }
    if (left.r !== right.r) return left.r - right.r;
    if (left.g !== right.g) return left.g - right.g;
    return left.b - right.b;
  });
  const half = box.count / 2;
  let accumulated = 0;
  let splitIndex = sorted.length - 1;
  for (let index = 0; index < sorted.length - 1; index += 1) {
    accumulated += sorted[index]!.count;
    splitIndex = index + 1;
    if (accumulated >= half) break;
  }
  if (splitIndex <= 0 || splitIndex >= sorted.length) return null;
  return [
    createColorBox(sorted.slice(0, splitIndex)),
    createColorBox(sorted.slice(splitIndex)),
  ];
}

function averageBoxColor(entries: ColorEntry[]): RGB {
  let total = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (const entry of entries) {
    total += entry.count;
    r += entry.r * entry.count;
    g += entry.g * entry.count;
    b += entry.b * entry.count;
  }
  if (total <= 0) return [0, 0, 0];
  return [clampByte(r / total), clampByte(g / total), clampByte(b / total)];
}

/** 中位切分（median-cut）：按最大颜色范围加权拆分颜色盒，返回不超过 maxColors 的代表色。 */
function medianCutPalette(entries: ColorEntry[], maxColors: number): RGB[] {
  if (entries.length <= maxColors) {
    return entries.map((entry) => [entry.r, entry.g, entry.b] as RGB);
  }
  const boxes: ColorBox[] = [createColorBox(entries)];
  while (boxes.length < maxColors) {
    let bestIndex = -1;
    let bestPriority = 0;
    for (let index = 0; index < boxes.length; index += 1) {
      const box = boxes[index]!;
      if (box.entries.length <= 1) continue;
      if (box.priority > bestPriority) {
        bestPriority = box.priority;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) break;
    const split = splitColorBox(boxes[bestIndex]!);
    if (!split) break;
    boxes.splice(bestIndex, 1, split[0], split[1]);
  }
  return boxes.map((box) => averageBoxColor(box.entries));
}

function createPaletteLookup(palette: RGB[]): (r: number, g: number, b: number) => number {
  const length = palette.length;
  const paletteR = new Uint8Array(length);
  const paletteG = new Uint8Array(length);
  const paletteB = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    const color = palette[index]!;
    paletteR[index] = color[0];
    paletteG[index] = color[1];
    paletteB[index] = color[2];
  }
  const cache = new Map<number, number>();
  return (r: number, g: number, b: number): number => {
    const key = (r << 16) | (g << 8) | b;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    let bestIndex = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < length; index += 1) {
      const dr = r - (paletteR[index] ?? 0);
      const dg = g - (paletteG[index] ?? 0);
      const db = b - (paletteB[index] ?? 0);
      const distance = dr * dr + dg * dg + db * db;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
        if (distance === 0) break;
      }
    }
    if (cache.size < COLOR_CACHE_LIMIT) {
      cache.set(key, bestIndex);
    }
    return bestIndex;
  };
}

function tableSizeForEntries(entryCount: number): number {
  let size = 2;
  while (size < entryCount && size < 256) {
    size *= 2;
  }
  return size;
}

function tableSizeBits(tableSize: number): number {
  let bits = 0;
  let size = 2;
  while (size < tableSize) {
    size *= 2;
    bits += 1;
  }
  return bits;
}

interface QuantizedFrame {
  palette: RGB[];
  /** 调色板索引；透明像素写入 transparentIndex */
  indices: Uint8Array;
  transparentIndex: number | null;
  tableSize: number;
}

/**
 * 对单帧 RGBA 做调色板量化并生成索引图。
 * 颜色数不超过 maxOpaqueColors 时使用精确色表；否则中位切分 + 最近色缓存。
 * 透明像素（transparent=true 且 alpha < transparentThreshold）使用保留的透明槽。
 */
function quantizeFrame(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  transparent: boolean,
  transparentThreshold: number,
  maxOpaqueColors: number,
  dither: boolean,
): QuantizedFrame {
  const pixelCount = width * height;
  const histogram = new Map<number, ColorEntry>();
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const offset = pixel * 4;
    if (transparent && (rgba[offset + 3] ?? 0) < transparentThreshold) {
      continue;
    }
    const r = rgba[offset] ?? 0;
    const g = rgba[offset + 1] ?? 0;
    const b = rgba[offset + 2] ?? 0;
    const key = (r << 16) | (g << 8) | b;
    const existing = histogram.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      histogram.set(key, { r, g, b, count: 1 });
    }
  }

  const entries = [...histogram.values()];
  const exact = entries.length <= maxOpaqueColors;
  const palette = exact
    ? entries.map((entry) => [entry.r, entry.g, entry.b] as RGB)
    : medianCutPalette(entries, maxOpaqueColors);
  const transparentIndex = transparent ? palette.length : null;
  const totalEntries = palette.length + (transparent ? 1 : 0);
  const tableSize = tableSizeForEntries(Math.max(2, totalEntries));
  const indices = new Uint8Array(pixelCount);

  if (palette.length === 0) {
    // 整帧全透明：所有像素指向透明槽。
    indices.fill(transparentIndex ?? 0);
    return { palette, indices, transparentIndex, tableSize };
  }

  if (exact) {
    const paletteIndexByKey = new Map<number, number>();
    entries.forEach((entry, index) => {
      paletteIndexByKey.set((entry.r << 16) | (entry.g << 8) | entry.b, index);
    });
    for (let pixel = 0; pixel < pixelCount; pixel += 1) {
      const offset = pixel * 4;
      if (transparent && (rgba[offset + 3] ?? 0) < transparentThreshold) {
        indices[pixel] = transparentIndex ?? 0;
        continue;
      }
      const key =
        ((rgba[offset] ?? 0) << 16) |
        ((rgba[offset + 1] ?? 0) << 8) |
        (rgba[offset + 2] ?? 0);
      indices[pixel] = paletteIndexByKey.get(key) ?? 0;
    }
    return { palette, indices, transparentIndex, tableSize };
  }

  const nearest = createPaletteLookup(palette);
  const paletteR = new Uint8Array(palette.length);
  const paletteG = new Uint8Array(palette.length);
  const paletteB = new Uint8Array(palette.length);
  for (let index = 0; index < palette.length; index += 1) {
    const color = palette[index]!;
    paletteR[index] = color[0];
    paletteG[index] = color[1];
    paletteB[index] = color[2];
  }

  if (!dither) {
    for (let pixel = 0; pixel < pixelCount; pixel += 1) {
      const offset = pixel * 4;
      if (transparent && (rgba[offset + 3] ?? 0) < transparentThreshold) {
        indices[pixel] = transparentIndex ?? 0;
        continue;
      }
      indices[pixel] = nearest(
        rgba[offset] ?? 0,
        rgba[offset + 1] ?? 0,
        rgba[offset + 2] ?? 0,
      );
    }
    return { palette, indices, transparentIndex, tableSize };
  }

  // Floyd–Steinberg 误差扩散：使用当前行 / 下一行误差缓冲，内存与图像高度无关。
  const isOpaque = (pixel: number): boolean => {
    if (!transparent) return true;
    return (rgba[pixel * 4 + 3] ?? 0) >= transparentThreshold;
  };
  let currentR = new Float32Array(width);
  let currentG = new Float32Array(width);
  let currentB = new Float32Array(width);
  let nextR = new Float32Array(width);
  let nextG = new Float32Array(width);
  let nextB = new Float32Array(width);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x;
      if (!isOpaque(pixel)) {
        indices[pixel] = transparentIndex ?? 0;
        continue;
      }
      const offset = pixel * 4;
      const valueR = clampByte(
        (rgba[offset] ?? 0) + (currentR[x] ?? 0),
      );
      const valueG = clampByte(
        (rgba[offset + 1] ?? 0) + (currentG[x] ?? 0),
      );
      const valueB = clampByte(
        (rgba[offset + 2] ?? 0) + (currentB[x] ?? 0),
      );
      const paletteIndex = nearest(valueR, valueG, valueB);
      indices[pixel] = paletteIndex;
      const errorR = valueR - (paletteR[paletteIndex] ?? 0);
      const errorG = valueG - (paletteG[paletteIndex] ?? 0);
      const errorB = valueB - (paletteB[paletteIndex] ?? 0);

      if (x + 1 < width && isOpaque(pixel + 1)) {
        currentR[x + 1] = (currentR[x + 1] ?? 0) + (errorR * 7) / 16;
        currentG[x + 1] = (currentG[x + 1] ?? 0) + (errorG * 7) / 16;
        currentB[x + 1] = (currentB[x + 1] ?? 0) + (errorB * 7) / 16;
      }
      if (y + 1 < height) {
        const below = pixel + width;
        if (x > 0 && isOpaque(below - 1)) {
          nextR[x - 1] = (nextR[x - 1] ?? 0) + (errorR * 3) / 16;
          nextG[x - 1] = (nextG[x - 1] ?? 0) + (errorG * 3) / 16;
          nextB[x - 1] = (nextB[x - 1] ?? 0) + (errorB * 3) / 16;
        }
        if (isOpaque(below)) {
          nextR[x] = (nextR[x] ?? 0) + (errorR * 5) / 16;
          nextG[x] = (nextG[x] ?? 0) + (errorG * 5) / 16;
          nextB[x] = (nextB[x] ?? 0) + (errorB * 5) / 16;
        }
        if (x + 1 < width && isOpaque(below + 1)) {
          nextR[x + 1] = (nextR[x + 1] ?? 0) + (errorR * 1) / 16;
          nextG[x + 1] = (nextG[x + 1] ?? 0) + (errorG * 1) / 16;
          nextB[x + 1] = (nextB[x + 1] ?? 0) + (errorB * 1) / 16;
        }
      }
    }
    const swapR = currentR;
    currentR = nextR;
    nextR = swapR;
    const swapG = currentG;
    currentG = nextG;
    nextG = swapG;
    const swapB = currentB;
    currentB = nextB;
    nextB = swapB;
    nextR.fill(0);
    nextG.fill(0);
    nextB.fill(0);
  }

  return { palette, indices, transparentIndex, tableSize };
}

/* ------------------------------------------------------------------ */
/* GIF 编码：LZW                                                        */
/* ------------------------------------------------------------------ */

/**
 * GIF LZW 编码：LSB-first 位打包、clear / EOI、码宽增长与码表满时重置。
 * 码宽增长时机与 GIF 解码器一致：字典新增的码达到需要更宽位的临界点时，在后续码前增长。
 */
function encodeLzw(
  indices: Uint8Array,
  minCodeSize: number,
  output: GifBlockWriter,
): void {
  const clearCode = 1 << minCodeSize;
  const endOfInfo = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = endOfInfo + 1;
  const dictionary = new Map<number, number>();
  let bitBuffer = 0;
  let bitCount = 0;

  const emit = (code: number): void => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      output.writeByte(bitBuffer & 0xff);
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };

  emit(clearCode);

  if (indices.length > 0) {
    let prefix = indices[0] ?? 0;
    for (let index = 1; index < indices.length; index += 1) {
      const suffix = indices[index] ?? 0;
      const key = (prefix << 8) | suffix;
      const existing = dictionary.get(key);
      if (existing !== undefined) {
        prefix = existing;
        continue;
      }
      emit(prefix);
      if (nextCode < MAX_LZW_CODE) {
        dictionary.set(key, nextCode);
        const assigned = nextCode;
        nextCode += 1;
        if (assigned >= 1 << codeSize && codeSize < MAX_LZW_CODE_WIDTH) {
          codeSize += 1;
        }
      } else {
        // 码表已满（4096 项）：写入 clear 并重置字典与码宽。
        emit(clearCode);
        dictionary.clear();
        nextCode = endOfInfo + 1;
        codeSize = minCodeSize + 1;
      }
      prefix = suffix;
    }
    emit(prefix);
  }

  emit(endOfInfo);

  if (bitCount > 0) {
    output.writeByte(bitBuffer & 0xff);
  }
  output.finish();
}

/* ------------------------------------------------------------------ */
/* GIF 编码：主流程                                                     */
/* ------------------------------------------------------------------ */

function delayMsToCentiseconds(delayMs: number): number {
  if (!Number.isFinite(delayMs) || delayMs <= 0) return 0;
  return Math.min(65535, Math.max(1, Math.round(delayMs / 10)));
}

function flattenOnMatte(
  data: Uint8ClampedArray,
  matte: RGB,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length);
  const matteR = matte[0];
  const matteG = matte[1];
  const matteB = matte[2];
  for (let index = 0; index < data.length; index += 4) {
    const alpha = (data[index + 3] ?? 0) / 255;
    out[index] = clampByte((data[index] ?? 0) * alpha + matteR * (1 - alpha));
    out[index + 1] = clampByte(
      (data[index + 1] ?? 0) * alpha + matteG * (1 - alpha),
    );
    out[index + 2] = clampByte(
      (data[index + 2] ?? 0) * alpha + matteB * (1 - alpha),
    );
    out[index + 3] = 255;
  }
  return out;
}

/**
 * 编码为动画 GIF89a。
 *
 * 行为约定：
 * - 帧为空数组时抛出 Error；每帧尺寸必须为正整数且 data 长度为 width*height*4；
 * - 所有帧统一到最大宽高画布（左上角对齐，空余透明），按帧写出完整画面；
 * - 每帧使用独立局部色表与处置方式 2（播放后恢复透明），保证动画帧之间不残留；
 * - 每帧写入 Graphic Control Extension，延迟按 delayMsToCentiseconds 换算；
 * - loop !== false（默认）时写入 NETSCAPE2.0 无限循环扩展（loopCount = 0）；
 * - matte 非空时先铺底再量化，输出无透明色；否则 alpha < transparentThreshold
 *   的像素使用透明索引，其余像素（含半透明）按不透明处理。
 */
export function encodeGif(
  frames: RGBAFrame[],
  options: GifEncodeOptions = {},
): Uint8Array {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error('encodeGif 至少需要一帧图像');
  }

  let canvasWidth = 0;
  let canvasHeight = 0;
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index];
    if (!frame) {
      throw new Error(`第 ${index} 帧为空`);
    }
    if (!isValidDimension(frame.width, frame.height)) {
      throw new Error(
        `第 ${index} 帧尺寸无效：${String(frame.width)}x${String(frame.height)}`,
      );
    }
    const expectedLength = frame.width * frame.height * 4;
    if (!frame.data || frame.data.length !== expectedLength) {
      throw new Error(
        `第 ${index} 帧 RGBA 数据长度不匹配：期望 ${expectedLength}，实际 ${frame.data?.length ?? 0}`,
      );
    }
    canvasWidth = Math.max(canvasWidth, frame.width);
    canvasHeight = Math.max(canvasHeight, frame.height);
  }
  if (!isValidDimension(canvasWidth, canvasHeight)) {
    throw new Error(`GIF 画布尺寸无效：${canvasWidth}x${canvasHeight}`);
  }

  const loop = options.loop !== false;
  const rawMaxColors = options.maxColors ?? 256;
  const maxColors = Number.isFinite(rawMaxColors)
    ? Math.min(256, Math.max(2, Math.floor(rawMaxColors)))
    : 256;
  const rawThreshold = options.transparentThreshold ?? 128;
  const transparentThreshold = Number.isFinite(rawThreshold)
    ? Math.min(255, Math.max(0, Math.round(rawThreshold)))
    : 128;
  const matte = options.matte ?? null;
  if (
    matte !== null &&
    (!Array.isArray(matte) ||
      matte.length !== 3 ||
      !matte.every((channel) => Number.isFinite(channel)))
  ) {
    throw new Error('encodeGif 的 matte 必须是 [r, g, b] 三个数值');
  }
  const dither = options.dither === true;

  const writer = new ByteWriter();
  writer.pushAscii(GIF_SIGNATURE_89);
  writer.pushUint16(canvasWidth);
  writer.pushUint16(canvasHeight);
  // 无全局色表；颜色深度 8-bit；不排序。
  writer.pushByte(0x70);
  writer.pushByte(0);
  writer.pushByte(0);

  if (loop) {
    writer.pushByte(0x21);
    writer.pushByte(0xff);
    writer.pushByte(0x0b);
    writer.pushAscii('NETSCAPE2.0');
    writer.pushByte(0x03);
    writer.pushByte(0x01);
    writer.pushUint16(0);
    writer.pushByte(0);
  }

  for (let frameIndex = 0; frameIndex < frames.length; frameIndex += 1) {
    const frame = frames[frameIndex]!;
    let rgba: Uint8ClampedArray;
    if (frame.width === canvasWidth && frame.height === canvasHeight) {
      rgba = frame.data;
    } else {
      const canvas = new Uint8ClampedArray(canvasWidth * canvasHeight * 4);
      for (let y = 0; y < frame.height; y += 1) {
        const sourceStart = y * frame.width * 4;
        const targetStart = y * canvasWidth * 4;
        canvas.set(
          frame.data.subarray(sourceStart, sourceStart + frame.width * 4),
          targetStart,
        );
      }
      rgba = canvas;
    }

    if (matte !== null) {
      rgba = flattenOnMatte(rgba, matte);
    }

    let transparent = false;
    if (matte === null && transparentThreshold > 0) {
      for (let offset = 3; offset < rgba.length; offset += 4) {
        if ((rgba[offset] ?? 0) < transparentThreshold) {
          transparent = true;
          break;
        }
      }
    }

    // 透明色占用一个槽位时最多保留 maxColors - 1 个不透明色（默认 255 + 1 = 256）。
    const colorBudget = transparent ? Math.min(maxColors, 255) : maxColors;
    const maxOpaqueColors = Math.max(1, colorBudget - (transparent ? 1 : 0));
    const quantized = quantizeFrame(
      rgba,
      canvasWidth,
      canvasHeight,
      transparent,
      transparentThreshold,
      maxOpaqueColors,
      dither,
    );
    const { palette, indices, transparentIndex, tableSize } = quantized;
    const delayCs = delayMsToCentiseconds(frame.delayMs);
    const transparentFlag = transparentIndex !== null;

    // Graphic Control Extension：处置方式 2（恢复透明），可选透明色。
    writer.pushByte(0x21);
    writer.pushByte(0xf9);
    writer.pushByte(0x04);
    writer.pushByte((2 << 2) | (transparentFlag ? 0x01 : 0x00));
    writer.pushUint16(delayCs);
    writer.pushByte(transparentFlag ? transparentIndex : 0);
    writer.pushByte(0);

    // Image Descriptor：左上角 (0,0)，局部色表，非隔行。
    const sizeBits = tableSizeBits(tableSize);
    writer.pushByte(0x2c);
    writer.pushUint16(0);
    writer.pushUint16(0);
    writer.pushUint16(canvasWidth);
    writer.pushUint16(canvasHeight);
    writer.pushByte(0x80 | sizeBits);

    for (let entry = 0; entry < tableSize; entry += 1) {
      const color = palette[entry];
      if (color) {
        writer.pushByte(color[0]);
        writer.pushByte(color[1]);
        writer.pushByte(color[2]);
      } else {
        writer.pushByte(0);
        writer.pushByte(0);
        writer.pushByte(0);
      }
    }

    const minCodeSize = Math.max(2, sizeBits + 1);
    writer.pushByte(minCodeSize);
    const blockWriter = new GifBlockWriter(writer);
    encodeLzw(indices, minCodeSize, blockWriter);
  }

  writer.pushByte(0x3b);
  return writer.toUint8Array();
}
