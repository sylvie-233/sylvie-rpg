/**
 * WebM 导出：纯 EBML/WebM 封装器 + 浏览器 WebCodecs（VP8 / VP9）编码管线。
 *
 * - 纯封装函数 `muxWebM` 不依赖 DOM，可在 Node 单测中直接验证字节结构；
 * - Chromium/Electron 的 WebCodecs 仅支持 `alpha: 'discard'` 的 VP8/VP9 编码，
 *   因此这里导出的是不透明 WebM：每帧先按背景色铺底，再由 VideoEncoder 编码；
 *   不会伪造透明通道，结果中的 `alphaSupported` 始终真实反映为 `false`；
 * - 模块顶层不访问任何 DOM / WebCodecs 全局对象，Node 中 import 安全。
 */

import {
  composeFrameOnCanvas,
  flattenFrameOnColor,
  type RGB,
  type RGBAFrame,
} from './sequence-model';

/* ------------------------------------------------------------------ */
/* 对外类型                                                             */
/* ------------------------------------------------------------------ */

export interface WebMFrameInput {
  data: Uint8Array;
  timestampMs: number;
  durationMs: number;
  keyframe: boolean;
}

export interface WebMMuxOptions {
  width: number;
  height: number;
  codecId: 'V_VP8' | 'V_VP9';
  durationMs: number;
  frames: WebMFrameInput[];
}

export interface WebMExportOptions {
  frames: RGBAFrame[];
  width?: number;
  height?: number;
  background?: RGB;
  bitrate?: number;
  fps?: number;
  signal?: AbortSignal;
  onProgress?: (ratio: number) => void;
}

export interface WebMExportResult {
  blob: Blob;
  width: number;
  height: number;
  durationMs: number;
  codec: 'vp8' | 'vp9';
  alphaSupported: boolean;
}

/* ------------------------------------------------------------------ */
/* EBML 基础编码                                                        */
/* ------------------------------------------------------------------ */

const ID_EBML = [0x1a, 0x45, 0xdf, 0xa3] as const;
const ID_EBML_VERSION = [0x42, 0x86] as const;
const ID_EBML_READ_VERSION = [0x42, 0xf7] as const;
const ID_EBML_MAX_ID_LENGTH = [0x42, 0xf2] as const;
const ID_EBML_MAX_SIZE_LENGTH = [0x42, 0xf3] as const;
const ID_DOC_TYPE = [0x42, 0x82] as const;
const ID_DOC_TYPE_VERSION = [0x42, 0x87] as const;
const ID_DOC_TYPE_READ_VERSION = [0x42, 0x85] as const;

const ID_SEGMENT = [0x18, 0x53, 0x80, 0x67] as const;
const ID_INFO = [0x15, 0x49, 0xa9, 0x66] as const;
const ID_TIMECODE_SCALE = [0x2a, 0xd7, 0xb1] as const;
const ID_DURATION = [0x44, 0x89] as const;
const ID_MUXING_APP = [0x4d, 0x80] as const;
const ID_WRITING_APP = [0x57, 0x41] as const;

const ID_TRACKS = [0x16, 0x54, 0xae, 0x6b] as const;
const ID_TRACK_ENTRY = [0xae] as const;
const ID_TRACK_NUMBER = [0xd7] as const;
const ID_TRACK_UID = [0x73, 0xc5] as const;
const ID_TRACK_TYPE = [0x83] as const;
const ID_FLAG_LACING = [0x9c] as const;
const ID_CODEC_ID = [0x86] as const;
const ID_DEFAULT_DURATION = [0x23, 0xe3, 0x83] as const;
const ID_VIDEO = [0xe0] as const;
const ID_PIXEL_WIDTH = [0xb0] as const;
const ID_PIXEL_HEIGHT = [0xba] as const;

const ID_CLUSTER = [0x1f, 0x43, 0xb6, 0x75] as const;
const ID_TIMECODE = [0xe7] as const;
const ID_SIMPLE_BLOCK = [0xa3] as const;

const TRACK_NUMBER = 1;
const VIDEO_TRACK_TYPE = 1;
const TIMECODE_SCALE_MS = 1_000_000;
const MAX_SIMPLE_BLOCK_RELATIVE_MS = 32767;
const MIN_SIMPLE_BLOCK_RELATIVE_MS = -32768;
const MUXING_APP = 'sylvie-sprite-editor';
const WRITING_APP = 'sylvie-sprite-editor-webm';

/** EBML 变长整数（VINT）尺寸编码：1–8 字节，自动选择最短形式。 */
function encodeVintSize(value: number): Uint8Array {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`EBML 长度无效：${String(value)}`);
  }
  let length = 1;
  // n 字节 VINT 可表示的最大有效值为 2^(7n) - 2（全 1 保留给未知长度）。
  while (length < 8 && value >= 2 ** (7 * length) - 1) {
    length += 1;
  }
  if (value >= 2 ** (7 * 8) - 1) {
    throw new Error('EBML 元素过大，超出 8 字节长度上限');
  }
  const bytes = new Uint8Array(length);
  let remaining = value;
  for (let index = length - 1; index >= 1; index -= 1) {
    bytes[index] = remaining % 256;
    remaining = Math.floor(remaining / 256);
  }
  const marker = 0x80 >> (length - 1);
  bytes[0] = marker | remaining;
  return bytes;
}

/** EBML 无符号整数：最短大端字节序列（0 编码为单字节 0）。 */
function encodeUint(value: number): Uint8Array {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`EBML 无符号整数无效：${String(value)}`);
  }
  if (value === 0) {
    return Uint8Array.of(0);
  }
  const bytes: number[] = [];
  let remaining = value;
  while (remaining > 0) {
    bytes.unshift(remaining % 256);
    remaining = Math.floor(remaining / 256);
  }
  return Uint8Array.from(bytes);
}

/** EBML 浮点数：固定 8 字节 IEEE 754 大端。 */
function encodeFloat64(value: number): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value, false);
  return bytes;
}

function encodeAscii(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index) & 0x7f;
  }
  return bytes;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) {
    total += part.length;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** 按 EBML 元素结构（ID + VINT 尺寸 + 分段负载）一次性写出字节，避免临时拼接拷贝。 */
function elementFromParts(id: readonly number[], parts: readonly Uint8Array[]): Uint8Array {
  let payloadLength = 0;
  for (const part of parts) {
    payloadLength += part.length;
  }
  const size = encodeVintSize(payloadLength);
  const out = new Uint8Array(id.length + size.length + payloadLength);
  out.set(id, 0);
  out.set(size, id.length);
  let offset = id.length + size.length;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function makeElement(id: readonly number[], payload: Uint8Array): Uint8Array {
  return elementFromParts(id, [payload]);
}

/**
 * SimpleBlock：轨道号 VINT + 相对簇时间码 int16（大端）+ 标志位 + 帧数据。
 * 标志位仅使用关键帧位 0x80，无 lacing。
 */
function makeSimpleBlock(
  trackNumber: number,
  relativeTimecode: number,
  keyframe: boolean,
  data: Uint8Array,
): Uint8Array {
  if (!Number.isInteger(relativeTimecode) || relativeTimecode < MIN_SIMPLE_BLOCK_RELATIVE_MS) {
    throw new Error(`SimpleBlock 相对时间码无效：${String(relativeTimecode)}`);
  }
  if (relativeTimecode > MAX_SIMPLE_BLOCK_RELATIVE_MS) {
    throw new Error(`SimpleBlock 相对时间码超出 int16 上限：${String(relativeTimecode)}`);
  }
  if (!Number.isInteger(trackNumber) || trackNumber < 1 || trackNumber > 126) {
    throw new Error(`SimpleBlock 轨道号无效：${String(trackNumber)}`);
  }
  const trackBytes = encodeVintSize(trackNumber);
  const header = new Uint8Array(3);
  header[0] = (relativeTimecode >> 8) & 0xff;
  header[1] = relativeTimecode & 0xff;
  header[2] = keyframe ? 0x80 : 0x00;
  return elementFromParts(ID_SIMPLE_BLOCK, [trackBytes, header, data]);
}

/* ------------------------------------------------------------------ */
/* 纯 WebM 封装器                                                       */
/* ------------------------------------------------------------------ */

function validateMuxDimension(value: number, label: string): number {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value <= 0) {
    throw new Error(`WebM ${label}必须为正整数：${String(value)}`);
  }
  if (!Number.isSafeInteger(value)) {
    throw new Error(`WebM ${label}超出可表示范围：${String(value)}`);
  }
  return value;
}

function validateMuxFrame(frame: WebMFrameInput, index: number): void {
  const label = `WebM 第 ${index + 1} 帧`;
  if (!frame || typeof frame !== 'object') {
    throw new Error(`${label}无效`);
  }
  if (!(frame.data instanceof Uint8Array)) {
    throw new Error(`${label}数据必须是 Uint8Array`);
  }
  if (frame.data.byteLength === 0) {
    throw new Error(`${label}数据为空`);
  }
  if (!Number.isFinite(frame.timestampMs) || frame.timestampMs < 0) {
    throw new Error(`${label}时间戳无效：${String(frame.timestampMs)}`);
  }
  if (!Number.isSafeInteger(Math.round(frame.timestampMs))) {
    throw new Error(`${label}时间戳超出范围：${String(frame.timestampMs)}`);
  }
  if (!Number.isFinite(frame.durationMs) || frame.durationMs < 0) {
    throw new Error(`${label}时长无效：${String(frame.durationMs)}`);
  }
}

/**
 * 将已编码的 VP8/VP9 帧封装为完整 WebM（EBML Header + Segment）。
 * 时间精度为 1ms（TimecodeScale=1000000ns）；时间戳跨越 int16 范围时自动切分新 Cluster。
 */
export function muxWebM(options: WebMMuxOptions): Uint8Array {
  if (!options || typeof options !== 'object') {
    throw new Error('WebM 封装参数无效');
  }
  const width = validateMuxDimension(options.width, '宽度');
  const height = validateMuxDimension(options.height, '高度');
  if (options.codecId !== 'V_VP8' && options.codecId !== 'V_VP9') {
    throw new Error(`不支持的 WebM 编解码器：${String(options.codecId)}`);
  }
  if (!Number.isFinite(options.durationMs) || options.durationMs <= 0) {
    throw new Error(`WebM 总时长必须为正数：${String(options.durationMs)}`);
  }
  const frames = options.frames;
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error('封装 WebM 至少需要一帧数据');
  }
  frames.forEach((frame, index) => {
    validateMuxFrame(frame, index);
  });

  const firstDuration = frames[0]!.durationMs;
  const uniformDuration = frames.every((frame) => frame.durationMs === firstDuration);
  const rawDefaultDurationNs =
    uniformDuration && firstDuration > 0 ? Math.round(firstDuration * 1_000_000) : 0;
  const defaultDurationNs =
    Number.isSafeInteger(rawDefaultDurationNs) && rawDefaultDurationNs > 0
      ? rawDefaultDurationNs
      : null;

  // 按 int16 相对时间码范围切分 Cluster。
  const clusters: Uint8Array[] = [];
  const pushCluster = (baseMs: number, blocks: Uint8Array[]): void => {
    clusters.push(
      elementFromParts(ID_CLUSTER, [
        makeElement(ID_TIMECODE, encodeUint(baseMs)),
        ...blocks,
      ]),
    );
  };

  let clusterBase: number | null = null;
  let clusterBlocks: Uint8Array[] = [];
  for (const frame of frames) {
    const timestampMs = Math.round(frame.timestampMs);
    const previousBase = clusterBase;
    const needsNewCluster =
      previousBase === null ||
      timestampMs - previousBase > MAX_SIMPLE_BLOCK_RELATIVE_MS ||
      timestampMs - previousBase < MIN_SIMPLE_BLOCK_RELATIVE_MS;
    let base: number;
    if (needsNewCluster) {
      if (previousBase !== null) {
        pushCluster(previousBase, clusterBlocks);
      }
      base = timestampMs;
      clusterBase = timestampMs;
      clusterBlocks = [];
    } else {
      base = previousBase;
    }
    const relativeTimecode = timestampMs - base;
    clusterBlocks.push(makeSimpleBlock(TRACK_NUMBER, relativeTimecode, frame.keyframe, frame.data));
  }
  if (clusterBase !== null) {
    pushCluster(clusterBase, clusterBlocks);
  }

  const video = elementFromParts(ID_VIDEO, [
    makeElement(ID_PIXEL_WIDTH, encodeUint(width)),
    makeElement(ID_PIXEL_HEIGHT, encodeUint(height)),
  ]);
  const trackEntryParts: Uint8Array[] = [
    makeElement(ID_TRACK_NUMBER, encodeUint(TRACK_NUMBER)),
    makeElement(ID_TRACK_UID, encodeUint(TRACK_NUMBER)),
    makeElement(ID_TRACK_TYPE, encodeUint(VIDEO_TRACK_TYPE)),
    makeElement(ID_FLAG_LACING, encodeUint(0)),
    makeElement(ID_CODEC_ID, encodeAscii(options.codecId)),
  ];
  if (defaultDurationNs !== null) {
    trackEntryParts.push(makeElement(ID_DEFAULT_DURATION, encodeUint(defaultDurationNs)));
  }
  trackEntryParts.push(video);
  const tracks = makeElement(ID_TRACKS, elementFromParts(ID_TRACK_ENTRY, trackEntryParts));

  const info = elementFromParts(ID_INFO, [
    makeElement(ID_TIMECODE_SCALE, encodeUint(TIMECODE_SCALE_MS)),
    makeElement(ID_DURATION, encodeFloat64(options.durationMs)),
    makeElement(ID_MUXING_APP, encodeAscii(MUXING_APP)),
    makeElement(ID_WRITING_APP, encodeAscii(WRITING_APP)),
  ]);

  const segment = elementFromParts(ID_SEGMENT, [info, tracks, ...clusters]);

  const ebmlHeader = elementFromParts(ID_EBML, [
    makeElement(ID_EBML_VERSION, encodeUint(1)),
    makeElement(ID_EBML_READ_VERSION, encodeUint(1)),
    makeElement(ID_EBML_MAX_ID_LENGTH, encodeUint(4)),
    makeElement(ID_EBML_MAX_SIZE_LENGTH, encodeUint(8)),
    makeElement(ID_DOC_TYPE, encodeAscii('webm')),
    makeElement(ID_DOC_TYPE_VERSION, encodeUint(4)),
    makeElement(ID_DOC_TYPE_READ_VERSION, encodeUint(2)),
  ]);

  return concatBytes([ebmlHeader, segment]);
}

/* ------------------------------------------------------------------ */
/* 运行环境检测 / 时长估算                                               */
/* ------------------------------------------------------------------ */

const DEFAULT_FALLBACK_FPS = 12;
const MAX_EXPORT_DIMENSION = 16384;
const MAX_EXPORT_PIXELS = MAX_EXPORT_DIMENSION * MAX_EXPORT_DIMENSION;
const ENCODER_QUEUE_LIMIT = 8;

interface CodecCandidate {
  codec: 'vp8' | 'vp9';
  codecId: 'V_VP8' | 'V_VP9';
  encoderCodec: string;
}

/** VP8 优先（兼容性最好），不可用时回退 VP9 Profile 0 8-bit。 */
const CODEC_CANDIDATES: readonly CodecCandidate[] = [
  { codec: 'vp8', codecId: 'V_VP8', encoderCodec: 'vp8' },
  { codec: 'vp9', codecId: 'V_VP9', encoderCodec: 'vp09.00.10.08' },
];

/** 当前运行环境是否具备 WebCodecs 视频编码基础能力（VideoEncoder + VideoFrame）。 */
export function isWebCodecsAvailable(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoEncoder.isConfigSupported === 'function' &&
    typeof VideoFrame !== 'undefined'
  );
}

function resolveFallbackFps(fps?: number): number {
  return typeof fps === 'number' && Number.isFinite(fps) && fps > 0
    ? fps
    : DEFAULT_FALLBACK_FPS;
}

function effectiveFrameDelayMs(delayMs: number, defaultDelayMs: number): number {
  return typeof delayMs === 'number' && Number.isFinite(delayMs) && delayMs > 0
    ? delayMs
    : defaultDelayMs;
}

/**
 * 估算导出总时长（毫秒）：按每帧 delayMs 累加；
 * delayMs 无效或 <= 0 时使用 1000 / fallbackFps（fallbackFps 缺省为 12）。
 */
export function estimateExportDurationMs(frames: RGBAFrame[], fallbackFps = 12): number {
  if (!Array.isArray(frames) || frames.length === 0) {
    return 0;
  }
  const defaultDelayMs = 1000 / resolveFallbackFps(fallbackFps);
  let total = 0;
  for (const frame of frames) {
    total += effectiveFrameDelayMs(frame.delayMs, defaultDelayMs);
  }
  return total;
}

/* ------------------------------------------------------------------ */
/* 浏览器导出管线                                                        */
/* ------------------------------------------------------------------ */

interface TimelineItem {
  frame: RGBAFrame;
  timestampMs: number;
  durationMs: number;
}

interface ExportTimeline {
  width: number;
  height: number;
  background: RGB;
  items: TimelineItem[];
  durationMs: number;
  fallbackFps: number;
  framerateHint: number;
}

interface EncodedChunkRecord {
  data: Uint8Array;
  timestampUs: number;
  durationMs: number | null;
  keyframe: boolean;
}

interface WebMCodecChoice {
  codec: 'vp8' | 'vp9';
  codecId: 'V_VP8' | 'V_VP9';
  config: VideoEncoderConfig;
}

interface ExportCanvas {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
}

function createAbortError(): Error {
  if (typeof DOMException === 'function') {
    return new DOMException('WebM 导出已取消', 'AbortError');
  }
  const error = new Error('WebM 导出已取消');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) {
      return message;
    }
  }
  if (typeof error === 'string' && error) {
    return error;
  }
  return fallback;
}

function toError(error: unknown, fallback: string): Error {
  if (error instanceof Error) {
    return error;
  }
  const result = new Error(errorMessage(error, fallback));
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const name = (error as { name?: unknown }).name;
    if (typeof name === 'string' && name) {
      result.name = name;
    }
  }
  return result;
}

function clampByte(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(255, Math.max(0, Math.round(value)))
    : 0;
}

function resolveBackground(background?: RGB): RGB {
  if (!background) {
    return [0, 0, 0];
  }
  return [clampByte(background[0]), clampByte(background[1]), clampByte(background[2])];
}

function assertSourceFrame(frame: RGBAFrame, index: number): void {
  const label = `第 ${index + 1} 帧`;
  if (!frame || typeof frame !== 'object') {
    throw new Error(`${label}无效`);
  }
  if (!(frame.data instanceof Uint8ClampedArray)) {
    throw new Error(`${label}的 RGBA 数据无效`);
  }
  if (
    !Number.isInteger(frame.width) ||
    !Number.isInteger(frame.height) ||
    frame.width <= 0 ||
    frame.height <= 0
  ) {
    throw new Error(`${label}尺寸无效：${String(frame.width)}×${String(frame.height)}`);
  }
  if (frame.width > MAX_EXPORT_DIMENSION || frame.height > MAX_EXPORT_DIMENSION) {
    throw new Error(
      `${label}尺寸 ${frame.width}×${frame.height} 超出上限 ${MAX_EXPORT_DIMENSION}×${MAX_EXPORT_DIMENSION}`,
    );
  }
  const expectedLength = frame.width * frame.height * 4;
  if (frame.data.length !== expectedLength) {
    throw new Error(
      `${label} RGBA 数据长度不匹配：期望 ${expectedLength}，实际 ${frame.data.length}`,
    );
  }
}

function resolveExportDimension(
  value: number | undefined,
  fallback: number,
  label: string,
): number {
  const dimension = value ?? fallback;
  if (!Number.isInteger(dimension) || dimension <= 0) {
    throw new Error(`WebM 导出${label}必须为正整数：${String(dimension)}`);
  }
  if (dimension > MAX_EXPORT_DIMENSION) {
    throw new Error(`WebM 导出${label} ${dimension} 超出上限 ${MAX_EXPORT_DIMENSION}`);
  }
  return dimension;
}

function prepareExportTimeline(options: WebMExportOptions): ExportTimeline {
  if (!options || typeof options !== 'object') {
    throw new Error('WebM 导出参数无效');
  }
  const frames = options.frames;
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error('WebM 导出至少需要一帧图像');
  }
  let maxWidth = 0;
  let maxHeight = 0;
  frames.forEach((frame, index) => {
    assertSourceFrame(frame, index);
    maxWidth = Math.max(maxWidth, frame.width);
    maxHeight = Math.max(maxHeight, frame.height);
  });

  const width = resolveExportDimension(options.width, maxWidth, '宽度');
  const height = resolveExportDimension(options.height, maxHeight, '高度');
  if (width * height > MAX_EXPORT_PIXELS) {
    throw new Error(
      `WebM 导出分辨率 ${width}×${height} 超出像素上限 ${MAX_EXPORT_PIXELS}`,
    );
  }

  const fallbackFps = resolveFallbackFps(options.fps);
  const defaultDelayMs = 1000 / fallbackFps;
  const items: TimelineItem[] = [];
  let cursorMs = 0;
  for (const frame of frames) {
    const durationMs = effectiveFrameDelayMs(frame.delayMs, defaultDelayMs);
    items.push({ frame, timestampMs: cursorMs, durationMs });
    cursorMs += durationMs;
  }
  const durationMs = cursorMs;
  const averageFps = durationMs > 0 ? frames.length / (durationMs / 1000) : fallbackFps;
  const framerateHint =
    Number.isFinite(averageFps) && averageFps > 0
      ? Math.round(Math.min(240, Math.max(1, averageFps)) * 100) / 100
      : fallbackFps;
  return {
    width,
    height,
    background: resolveBackground(options.background),
    items,
    durationMs,
    fallbackFps,
    framerateHint,
  };
}

function resolveBitrate(
  bitrate: number | undefined,
  width: number,
  height: number,
  framerate: number,
): number {
  if (typeof bitrate === 'number' && Number.isFinite(bitrate) && bitrate > 0) {
    return Math.max(1, Math.round(bitrate));
  }
  const estimate = width * height * framerate * 0.2;
  return Math.round(Math.min(50_000_000, Math.max(1_000_000, estimate)));
}

async function selectCodecConfig(input: {
  width: number;
  height: number;
  bitrate: number;
  framerate: number;
}): Promise<WebMCodecChoice | null> {
  for (const candidate of CODEC_CANDIDATES) {
    // 仅检测并请求 alpha: 'discard'：Chromium 的 VP8/VP9 编码不支持 alpha: 'keep'。
    const config: VideoEncoderConfig = {
      codec: candidate.encoderCodec,
      width: input.width,
      height: input.height,
      bitrate: input.bitrate,
      framerate: input.framerate,
      alpha: 'discard',
    };
    try {
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported === true) {
        return { codec: candidate.codec, codecId: candidate.codecId, config };
      }
    } catch {
      // 部分实现对不支持的 codec 字符串直接抛错，继续尝试下一个候选。
    }
  }
  return null;
}

function createExportCanvas(width: number, height: number): ExportCanvas {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (context) {
      return { canvas, context };
    }
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (context) {
      return { canvas, context };
    }
  }
  throw new Error('当前环境无法创建 2D 画布，无法执行 WebM 导出');
}

async function waitForEncoderCapacity(
  encoder: VideoEncoder,
  signal: AbortSignal | undefined,
  readFailure: () => Error | null,
): Promise<void> {
  while (encoder.encodeQueueSize > ENCODER_QUEUE_LIMIT) {
    throwIfAborted(signal);
    const failure = readFailure();
    if (failure) {
      throw failure;
    }
    if (encoder.state === 'closed') {
      throw new Error('WebCodecs 编码器已意外关闭');
    }
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  }
}

async function flushEncoderWithAbort(
  encoder: VideoEncoder,
  signal?: AbortSignal,
): Promise<void> {
  if (!signal) {
    await encoder.flush();
    return;
  }
  throwIfAborted(signal);
  let onAbort: () => void = () => undefined;
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => reject(createAbortError());
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    await Promise.race([encoder.flush(), abortPromise]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

/**
 * 将 RGBA 序列帧编码导出为不透明 WebM（视频容器）。
 *
 * - 帧时序由每帧 delayMs 精确驱动；delayMs <= 0 时回退为 1000 / fps（缺省 12fps）；
 * - 当前帧按目标画布居中合成，再叠加到 background（默认黑色）上，alpha 被烘焙为不透明；
 * - 浏览器需支持 WebCodecs VideoEncoder；不支持时抛出明确的错误，不做实时录屏降级。
 */
export async function exportWebM(options: WebMExportOptions): Promise<WebMExportResult> {
  const timeline = prepareExportTimeline(options);
  throwIfAborted(options.signal);

  if (!isWebCodecsAvailable()) {
    throw new Error(
      '当前环境不支持 WebCodecs（VideoEncoder / VideoFrame），无法导出 WebM 视频；请使用新版 Chromium 内核浏览器或 Electron',
    );
  }

  const target = createExportCanvas(timeline.width, timeline.height);
  const imageData = target.context.createImageData(timeline.width, timeline.height);
  const bitrate = resolveBitrate(
    options.bitrate,
    timeline.width,
    timeline.height,
    timeline.framerateHint,
  );
  const codecChoice = await selectCodecConfig({
    width: timeline.width,
    height: timeline.height,
    bitrate,
    framerate: timeline.framerateHint,
  });
  if (!codecChoice) {
    throw new Error('当前运行环境的 WebCodecs 不支持 VP8 或 VP9 编码，无法导出 WebM 视频');
  }
  throwIfAborted(options.signal);

  const encodedChunks: EncodedChunkRecord[] = [];
  let encoderFailure: Error | null = null;
  const recordEncoderFailure = (error: unknown): void => {
    encoderFailure = toError(error, 'WebCodecs 编码器发生错误');
  };
  const readEncoderFailure = (): Error | null => encoderFailure;

  let encoder: VideoEncoder | null = null;
  try {
    const activeEncoder = new VideoEncoder({
      output: (chunk: EncodedVideoChunk) => {
        try {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          encodedChunks.push({
            data,
            timestampUs: chunk.timestamp,
            durationMs:
              typeof chunk.duration === 'number' && chunk.duration > 0
                ? chunk.duration / 1000
                : null,
            keyframe: chunk.type === 'key',
          });
        } catch (error) {
          recordEncoderFailure(error);
        }
      },
      error: (error: DOMException) => {
        recordEncoderFailure(error);
      },
    });
    encoder = activeEncoder;
    activeEncoder.configure(codecChoice.config);

    const totalFrames = timeline.items.length;
    options.onProgress?.(0);
    for (let index = 0; index < totalFrames; index += 1) {
      throwIfAborted(options.signal);
      const pendingFailure = readEncoderFailure();
      if (pendingFailure) {
        throw pendingFailure;
      }
      const item = timeline.items[index]!;
      const composed = composeFrameOnCanvas(item.frame, timeline.width, timeline.height, {
        anchor: 'center',
      });
      const opaque = flattenFrameOnColor(composed, timeline.background);
      imageData.data.set(opaque.data);
      target.context.putImageData(imageData, 0, 0);

      const timestampUs = Math.round(item.timestampMs * 1000);
      const durationUs = Math.max(1, Math.round(item.durationMs * 1000));
      const videoFrame = new VideoFrame(target.canvas, {
        timestamp: timestampUs,
        duration: durationUs,
      });
      try {
        activeEncoder.encode(videoFrame, { keyFrame: true });
      } finally {
        videoFrame.close();
      }
      await waitForEncoderCapacity(activeEncoder, options.signal, readEncoderFailure);
      throwIfAborted(options.signal);
      const postFailure = readEncoderFailure();
      if (postFailure) {
        throw postFailure;
      }
      options.onProgress?.((index + 1) / totalFrames);
    }
    await flushEncoderWithAbort(activeEncoder, options.signal);
    throwIfAborted(options.signal);
    const flushFailure = readEncoderFailure();
    if (flushFailure) {
      throw flushFailure;
    }
  } catch (error) {
    if (isAbortError(error) || options.signal?.aborted) {
      throw createAbortError();
    }
    throw new Error(`WebM 编码失败：${errorMessage(error, '未知错误')}`);
  } finally {
    if (encoder && encoder.state !== 'closed') {
      try {
        encoder.close();
      } catch {
        // 释放编码器资源时的异常不影响主流程错误上报。
      }
    }
  }

  if (encodedChunks.length === 0) {
    throw new Error('WebM 编码器未输出任何视频帧数据');
  }

  const plannedDurationByTimestamp = new Map<number, number>();
  for (const item of timeline.items) {
    const timestampUs = Math.round(item.timestampMs * 1000);
    if (!plannedDurationByTimestamp.has(timestampUs)) {
      plannedDurationByTimestamp.set(timestampUs, item.durationMs);
    }
  }
  const fallbackFrameDurationMs = 1000 / timeline.fallbackFps;
  // 所有帧均为关键帧（帧内编码），按时间戳排序可保证输出时序单调。
  const sortedChunks = [...encodedChunks].sort((a, b) => a.timestampUs - b.timestampUs);
  const muxFrames: WebMFrameInput[] = sortedChunks.map((chunk) => ({
    data: chunk.data,
    timestampMs: chunk.timestampUs / 1000,
    durationMs:
      plannedDurationByTimestamp.get(chunk.timestampUs) ??
      chunk.durationMs ??
      fallbackFrameDurationMs,
    keyframe: chunk.keyframe,
  }));

  const muxed = muxWebM({
    width: timeline.width,
    height: timeline.height,
    codecId: codecChoice.codecId,
    durationMs: timeline.durationMs,
    frames: muxFrames,
  });
  const blob = new Blob([new Uint8Array(muxed)], { type: 'video/webm' });

  return {
    blob,
    width: timeline.width,
    height: timeline.height,
    durationMs: timeline.durationMs,
    codec: codecChoice.codec,
    // 当前实现仅编码不透明帧（SimpleBlock 无 alpha 附加数据），不能宣称支持透明 WebM。
    alphaSupported: false,
  };
}
