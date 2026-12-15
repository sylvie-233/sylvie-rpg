import { describe, expect, it } from 'vitest';

import type { RGBAFrame } from '../src/lib/sequence-model';
import {
  estimateExportDurationMs,
  exportWebM,
  isWebCodecsAvailable,
  muxWebM,
} from '../src/lib/webm-export';
import type { WebMFrameInput, WebMMuxOptions } from '../src/lib/webm-export';

/* ------------------------------------------------------------------ */
/* 测试内 EBML 解析器                                                    */
/* ------------------------------------------------------------------ */

const EBML_ID = 0x1a45dfa3;
const SEGMENT_ID = 0x18538067;
const INFO_ID = 0x1549a966;
const TRACKS_ID = 0x1654ae6b;
const TRACK_ENTRY_ID = 0xae;
const VIDEO_ID = 0xe0;
const CLUSTER_ID = 0x1f43b675;
const TIMECODE_ID = 0xe7;
const SIMPLE_BLOCK_ID = 0xa3;
const CODEC_ID = 0x86;
const DOC_TYPE_ID = 0x4282;
const EBML_VERSION_ID = 0x4286;
const TIMECODE_SCALE_ID = 0x2ad7b1;
const DURATION_ID = 0x4489;
const PIXEL_WIDTH_ID = 0xb0;
const PIXEL_HEIGHT_ID = 0xba;
const DEFAULT_DURATION_ID = 0x23e383;
const TRACK_NUMBER_ID = 0xd7;
const TRACK_TYPE_ID = 0x83;

interface ParsedElement {
  id: number;
  size: number;
  sizeLength: number;
  data: Uint8Array;
  start: number;
  end: number;
}

interface ParsedCluster {
  element: ParsedElement;
  children: ParsedElement[];
}

interface ParsedWebM {
  headerChildren: ParsedElement[];
  segment: ParsedElement;
  infoChildren: ParsedElement[];
  trackChildren: ParsedElement[];
  videoChildren: ParsedElement[];
  clusters: ParsedCluster[];
}

interface DecodedBlock {
  track: number;
  relativeTimecode: number;
  flags: number;
  keyframe: boolean;
  payload: Uint8Array;
  sizeLength: number;
}

function byteAt(bytes: Uint8Array, offset: number): number {
  const value = bytes[offset];
  if (value === undefined) {
    throw new Error(`字节越界：${offset}/${bytes.length}`);
  }
  return value;
}

function readIdLength(first: number): number {
  if ((first & 0x80) !== 0) return 1;
  if ((first & 0x40) !== 0) return 2;
  if ((first & 0x20) !== 0) return 3;
  if ((first & 0x10) !== 0) return 4;
  throw new Error(`无效的 EBML ID 首字节：0x${first.toString(16)}`);
}

function readVint(bytes: Uint8Array, offset: number): { value: number; length: number } {
  const first = byteAt(bytes, offset);
  let length = 1;
  let mask = 0x80;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length += 1;
  }
  if (length > 8) {
    throw new Error(`无效的 VINT 首字节：0x${first.toString(16)}`);
  }
  let value = first & (mask - 1);
  for (let index = 1; index < length; index += 1) {
    value = value * 256 + byteAt(bytes, offset + index);
  }
  return { value, length };
}

function parseElement(bytes: Uint8Array, start: number): ParsedElement {
  const first = byteAt(bytes, start);
  const idLength = readIdLength(first);
  let id = 0;
  for (let index = 0; index < idLength; index += 1) {
    id = id * 256 + byteAt(bytes, start + index);
  }
  const sizeInfo = readVint(bytes, start + idLength);
  const contentStart = start + idLength + sizeInfo.length;
  const end = contentStart + sizeInfo.value;
  if (end > bytes.length) {
    throw new Error(`EBML 元素越界：结束于 ${end}，实际长度 ${bytes.length}`);
  }
  return {
    id,
    size: sizeInfo.value,
    sizeLength: sizeInfo.length,
    data: bytes.subarray(contentStart, end),
    start,
    end,
  };
}

function parseChildren(
  bytes: Uint8Array,
  start = 0,
  end = bytes.length,
): ParsedElement[] {
  const elements: ParsedElement[] = [];
  let offset = start;
  while (offset < end) {
    const element = parseElement(bytes, offset);
    if (element.end > end) {
      throw new Error(`EBML 子元素越界：结束于 ${element.end}，父边界 ${end}`);
    }
    elements.push(element);
    offset = element.end;
  }
  if (offset !== end) {
    throw new Error(`EBML 负载未被完整消费：${offset}/${end}`);
  }
  return elements;
}

function child(elements: ParsedElement[], id: number): ParsedElement {
  const found = elements.find((element) => element.id === id);
  if (!found) {
    throw new Error(`缺少 EBML 元素 0x${id.toString(16)}`);
  }
  return found;
}

function uintField(elements: ParsedElement[], id: number): number {
  const element = child(elements, id);
  let value = 0;
  for (const byte of element.data) {
    value = value * 256 + byte;
  }
  return value;
}

function ascii(data: Uint8Array): string {
  let text = '';
  for (const byte of data) {
    text += String.fromCharCode(byte);
  }
  return text;
}

function float64Field(elements: ParsedElement[], id: number): number {
  const element = child(elements, id);
  const view = new DataView(element.data.buffer, element.data.byteOffset, element.data.byteLength);
  return view.getFloat64(0, false);
}

function decodeSimpleBlock(element: ParsedElement): DecodedBlock {
  const track = readVint(element.data, 0);
  const headerOffset = track.length;
  const view = new DataView(
    element.data.buffer,
    element.data.byteOffset + headerOffset,
    2,
  );
  const relativeTimecode = view.getInt16(0, false);
  const flags = byteAt(element.data, headerOffset + 2);
  return {
    track: track.value,
    relativeTimecode,
    flags,
    keyframe: (flags & 0x80) !== 0,
    payload: element.data.subarray(headerOffset + 3),
    sizeLength: element.sizeLength,
  };
}

function inspectWebM(bytes: Uint8Array): ParsedWebM {
  const top = parseChildren(bytes);
  expect(top.map((element) => element.id)).toEqual([EBML_ID, SEGMENT_ID]);
  const header = top[0]!;
  const segment = top[1]!;
  const headerChildren = parseChildren(header.data);
  const segmentChildren = parseChildren(segment.data);

  const info = child(segmentChildren, INFO_ID);
  const tracks = child(segmentChildren, TRACKS_ID);
  const trackEntry = child(parseChildren(tracks.data), TRACK_ENTRY_ID);
  const trackChildren = parseChildren(trackEntry.data);
  const video = child(trackChildren, VIDEO_ID);
  const videoChildren = parseChildren(video.data);
  const clusters = segmentChildren
    .filter((element) => element.id === CLUSTER_ID)
    .map((element) => ({ element, children: parseChildren(element.data) }));

  return {
    headerChildren,
    segment,
    infoChildren: parseChildren(info.data),
    trackChildren,
    videoChildren,
    clusters,
  };
}

/* ------------------------------------------------------------------ */
/* 测试数据构造                                                         */
/* ------------------------------------------------------------------ */

function makeMuxFrame(
  index: number,
  options: {
    timestampMs?: number;
    durationMs?: number;
    keyframe?: boolean;
    size?: number;
  } = {},
): WebMFrameInput {
  const size = options.size ?? 12;
  const data = new Uint8Array(size);
  for (let offset = 0; offset < size; offset += 1) {
    data[offset] = (index * 37 + offset * 11 + 5) & 0xff;
  }
  return {
    data,
    timestampMs: options.timestampMs ?? index * 100,
    durationMs: options.durationMs ?? 100,
    keyframe: options.keyframe ?? true,
  };
}

function makeRgbaFrame(
  width: number,
  height: number,
  options: { delayMs?: number; id?: string } = {},
): RGBAFrame {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < data.length; index += 4) {
    data[index] = 200;
    data[index + 1] = 100;
    data[index + 2] = 50;
    data[index + 3] = 255;
  }
  const id = options.id ?? `${width}x${height}`;
  return {
    id,
    name: id,
    width,
    height,
    data,
    delayMs: options.delayMs ?? 100,
  };
}

/* ------------------------------------------------------------------ */
/* muxWebM 纯封装器测试                                                 */
/* ------------------------------------------------------------------ */

describe('muxWebM', () => {
  it('写出有效的 EBML 头部、Info、Tracks 与 Cluster/SimpleBlock', () => {
    const frames = [makeMuxFrame(0), makeMuxFrame(1), makeMuxFrame(2)];
    const bytes = muxWebM({
      width: 320,
      height: 180,
      codecId: 'V_VP8',
      durationMs: 300,
      frames,
    });

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(Array.from(bytes.subarray(0, 4))).toEqual([0x1a, 0x45, 0xdf, 0xa3]);

    const parsed = inspectWebM(bytes);
    expect(parsed.segment.size).toBe(parsed.segment.data.length);
    expect(parsed.segment.end).toBe(bytes.length);

    // EBML Header
    expect(uintField(parsed.headerChildren, EBML_VERSION_ID)).toBe(1);
    expect(ascii(child(parsed.headerChildren, DOC_TYPE_ID).data)).toBe('webm');

    // Info
    expect(uintField(parsed.infoChildren, TIMECODE_SCALE_ID)).toBe(1_000_000);
    expect(float64Field(parsed.infoChildren, DURATION_ID)).toBeCloseTo(300, 6);

    // Tracks
    expect(uintField(parsed.trackChildren, TRACK_NUMBER_ID)).toBe(1);
    expect(uintField(parsed.trackChildren, TRACK_TYPE_ID)).toBe(1);
    expect(ascii(child(parsed.trackChildren, CODEC_ID).data)).toBe('V_VP8');
    expect(uintField(parsed.trackChildren, DEFAULT_DURATION_ID)).toBe(100_000_000);
    expect(uintField(parsed.videoChildren, PIXEL_WIDTH_ID)).toBe(320);
    expect(uintField(parsed.videoChildren, PIXEL_HEIGHT_ID)).toBe(180);

    // Cluster + SimpleBlock
    expect(parsed.clusters).toHaveLength(1);
    const cluster = parsed.clusters[0]!;
    expect(uintField(cluster.children, TIMECODE_ID)).toBe(0);
    const blocks = cluster.children
      .filter((element) => element.id === SIMPLE_BLOCK_ID)
      .map(decodeSimpleBlock);
    expect(blocks).toHaveLength(3);
    expect(blocks.map((block) => Array.from(block.payload))).toEqual(
      frames.map((frame) => Array.from(frame.data)),
    );
    expect(blocks.map((block) => block.track)).toEqual([1, 1, 1]);
    expect(blocks.map((block) => block.relativeTimecode)).toEqual([0, 100, 200]);
    expect(blocks.map((block) => block.keyframe)).toEqual([true, true, true]);
    expect(blocks.every((block) => block.flags === 0x80)).toBe(true);
    expect(blocks.every((block) => block.sizeLength === 1)).toBe(true);
  });

  it('支持 VP9，帧时长不一致时省略 DefaultDuration，并正确写入非关键帧标志', () => {
    const frames = [
      makeMuxFrame(0, { durationMs: 50, keyframe: true }),
      makeMuxFrame(1, { timestampMs: 50, durationMs: 120, keyframe: false }),
    ];
    const bytes = muxWebM({
      width: 64,
      height: 64,
      codecId: 'V_VP9',
      durationMs: 170,
      frames,
    });
    const parsed = inspectWebM(bytes);
    expect(ascii(child(parsed.trackChildren, CODEC_ID).data)).toBe('V_VP9');
    expect(parsed.trackChildren.some((element) => element.id === DEFAULT_DURATION_ID)).toBe(false);
    expect(float64Field(parsed.infoChildren, DURATION_ID)).toBeCloseTo(170, 6);

    const blocks = parsed.clusters[0]!.children
      .filter((element) => element.id === SIMPLE_BLOCK_ID)
      .map(decodeSimpleBlock);
    expect(blocks.map((block) => block.relativeTimecode)).toEqual([0, 50]);
    expect(blocks.map((block) => block.keyframe)).toEqual([true, false]);
    expect(blocks.map((block) => block.flags)).toEqual([0x80, 0x00]);
  });

  it('相同输入产生确定性的字节且不修改输入帧', () => {
    const frames = [makeMuxFrame(0), makeMuxFrame(1)];
    const original = frames.map((frame) => Array.from(frame.data));
    const options: WebMMuxOptions = {
      width: 32,
      height: 32,
      codecId: 'V_VP8',
      durationMs: 200,
      frames,
    };
    const first = muxWebM(options);
    const second = muxWebM(options);
    expect(Array.from(first)).toEqual(Array.from(second));
    expect(frames.map((frame) => Array.from(frame.data))).toEqual(original);
  });

  it('时间戳跨越 int16 相对时间码范围时自动切分多个 Cluster', () => {
    const timestamps = [0, 10_000, 32_767, 32_768, 40_000, 70_000, 100_000];
    const frames = timestamps.map((timestampMs, index) =>
      makeMuxFrame(index, { timestampMs, durationMs: 100 }),
    );
    const bytes = muxWebM({
      width: 16,
      height: 16,
      codecId: 'V_VP8',
      durationMs: 100_100,
      frames,
    });
    const parsed = inspectWebM(bytes);
    expect(parsed.clusters).toHaveLength(3);

    const clusterBases = parsed.clusters.map((cluster) =>
      uintField(cluster.children, TIMECODE_ID),
    );
    expect(clusterBases).toEqual([0, 32_768, 70_000]);

    const decoded = parsed.clusters.map((cluster) =>
      cluster.children
        .filter((element) => element.id === SIMPLE_BLOCK_ID)
        .map(decodeSimpleBlock),
    );
    expect(decoded.map((blocks) => blocks.map((block) => block.relativeTimecode))).toEqual([
      [0, 10_000, 32_767],
      [0, 7_232],
      [0, 30_000],
    ]);
    const absoluteTimestamps = decoded.flatMap((blocks, clusterIndex) =>
      blocks.map((block) => clusterBases[clusterIndex]! + block.relativeTimecode),
    );
    expect(absoluteTimestamps).toEqual(timestamps);
  });

  it('单帧时间戳非零时以该时间戳作为簇起点且相对时间码为 0', () => {
    const bytes = muxWebM({
      width: 8,
      height: 8,
      codecId: 'V_VP8',
      durationMs: 40,
      frames: [makeMuxFrame(0, { timestampMs: 123_456, durationMs: 40 })],
    });
    const parsed = inspectWebM(bytes);
    expect(parsed.clusters).toHaveLength(1);
    const cluster = parsed.clusters[0]!;
    expect(uintField(cluster.children, TIMECODE_ID)).toBe(123_456);
    const blocks = cluster.children
      .filter((element) => element.id === SIMPLE_BLOCK_ID)
      .map(decodeSimpleBlock);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.relativeTimecode).toBe(0);
  });

  it('EBML 尺寸在 1/2/3 字节 VINT 边界处正确编码', () => {
    // SimpleBlock 负载 = 1 字节轨道号 + 2 字节相对时间码 + 1 字节标志 + 帧数据。
    const sizeFor = (dataSize: number): { size: number; sizeLength: number } => {
      const bytes = muxWebM({
        width: 8,
        height: 8,
        codecId: 'V_VP8',
        durationMs: 100,
        frames: [makeMuxFrame(0, { size: dataSize })],
      });
      const parsed = inspectWebM(bytes);
      const block = child(parsed.clusters[0]!.children, SIMPLE_BLOCK_ID);
      return { size: block.size, sizeLength: block.sizeLength };
    };

    expect(sizeFor(122)).toEqual({ size: 126, sizeLength: 1 });
    expect(sizeFor(123)).toEqual({ size: 127, sizeLength: 2 });
    expect(sizeFor(16_378)).toEqual({ size: 16_382, sizeLength: 2 });
    expect(sizeFor(16_379)).toEqual({ size: 16_383, sizeLength: 3 });
  });

  it('支持超过 16MB 的负载并使用 4 字节 VINT 尺寸编码', () => {
    const dataSize = 17 * 1024 * 1024;
    const data = new Uint8Array(dataSize);
    data[0] = 0xaa;
    data[dataSize - 1] = 0x55;
    const bytes = muxWebM({
      width: 1920,
      height: 1080,
      codecId: 'V_VP8',
      durationMs: 100,
      frames: [{ data, timestampMs: 0, durationMs: 100, keyframe: true }],
    });

    const parsed = inspectWebM(bytes);
    expect(parsed.segment.size).toBeGreaterThan(16 * 1024 * 1024);
    expect(parsed.segment.sizeLength).toBe(4);
    expect(parsed.segment.end).toBe(bytes.length);
    const cluster = parsed.clusters[0]!;
    expect(cluster.element.sizeLength).toBe(4);
    const block = child(cluster.children, SIMPLE_BLOCK_ID);
    expect(block.size).toBe(dataSize + 4);
    expect(block.sizeLength).toBe(4);
    const decoded = decodeSimpleBlock(block);
    expect(decoded.payload.length).toBe(dataSize);
    expect(decoded.payload[0]).toBe(0xaa);
    expect(decoded.payload[dataSize - 1]).toBe(0x55);
  });

  it('拒绝空帧列表、非法尺寸、非法 codecId 与非法时长', () => {
    const validFrame = makeMuxFrame(0);
    const base: WebMMuxOptions = {
      width: 16,
      height: 16,
      codecId: 'V_VP8',
      durationMs: 100,
      frames: [validFrame],
    };

    expect(() => muxWebM({ ...base, frames: [] })).toThrow(/至少需要一帧/);
    expect(() => muxWebM({ ...base, width: 0 })).toThrow(/宽度/);
    expect(() => muxWebM({ ...base, width: 12.5 })).toThrow(/宽度/);
    expect(() => muxWebM({ ...base, height: -1 })).toThrow(/高度/);
    expect(() =>
      muxWebM({ ...base, codecId: 'V_AV1' as WebMMuxOptions['codecId'] }),
    ).toThrow(/编解码器/);
    expect(() => muxWebM({ ...base, durationMs: 0 })).toThrow(/总时长/);
    expect(() => muxWebM({ ...base, durationMs: Number.NaN })).toThrow(/总时长/);
  });

  it('拒绝非法帧数据、时间戳与时长', () => {
    const validFrame = makeMuxFrame(0);
    const base: WebMMuxOptions = {
      width: 16,
      height: 16,
      codecId: 'V_VP8',
      durationMs: 100,
      frames: [validFrame],
    };

    expect(() =>
      muxWebM({ ...base, frames: [{ ...validFrame, data: new Uint8Array(0) }] }),
    ).toThrow(/数据为空/);
    expect(() =>
      muxWebM({
        ...base,
        frames: [{ ...validFrame, data: 'not-bytes' as unknown as Uint8Array }],
      }),
    ).toThrow(/Uint8Array/);
    expect(() =>
      muxWebM({ ...base, frames: [{ ...validFrame, timestampMs: -1 }] }),
    ).toThrow(/时间戳/);
    expect(() =>
      muxWebM({ ...base, frames: [{ ...validFrame, timestampMs: Number.NaN }] }),
    ).toThrow(/时间戳/);
    expect(() =>
      muxWebM({ ...base, frames: [{ ...validFrame, durationMs: -5 }] }),
    ).toThrow(/时长/);
  });
});

/* ------------------------------------------------------------------ */
/* 时长估算                                                             */
/* ------------------------------------------------------------------ */

describe('estimateExportDurationMs', () => {
  it('累加有效的帧延迟', () => {
    const frames = [
      makeRgbaFrame(2, 2, { delayMs: 100, id: 'a' }),
      makeRgbaFrame(2, 2, { delayMs: 250, id: 'b' }),
      makeRgbaFrame(2, 2, { delayMs: 50, id: 'c' }),
    ];
    expect(estimateExportDurationMs(frames)).toBe(400);
  });

  it('空序列时长为 0', () => {
    expect(estimateExportDurationMs([])).toBe(0);
  });

  it('delayMs 无效时回退到 fps 间隔，缺省 12fps', () => {
    const frames = [
      makeRgbaFrame(2, 2, { delayMs: 0, id: 'a' }),
      makeRgbaFrame(2, 2, { delayMs: -10, id: 'b' }),
      makeRgbaFrame(2, 2, { delayMs: Number.NaN, id: 'c' }),
      makeRgbaFrame(2, 2, { delayMs: 200, id: 'd' }),
    ];
    expect(estimateExportDurationMs(frames, 10)).toBeCloseTo(500, 6);
    expect(estimateExportDurationMs([makeRgbaFrame(2, 2, { delayMs: 0 })])).toBeCloseTo(
      1000 / 12,
      6,
    );
    expect(estimateExportDurationMs([makeRgbaFrame(2, 2, { delayMs: 0 })], 0)).toBeCloseTo(
      1000 / 12,
      6,
    );
    expect(estimateExportDurationMs([makeRgbaFrame(2, 2, { delayMs: 0 })], -5)).toBeCloseTo(
      1000 / 12,
      6,
    );
  });
});

/* ------------------------------------------------------------------ */
/* 浏览器导出的输入校验与 Node 环境行为                                   */
/* ------------------------------------------------------------------ */

describe('exportWebM 校验与环境回退', () => {
  it('isWebCodecsAvailable 在 Node 环境中安全返回 false', () => {
    expect(isWebCodecsAvailable()).toBe(false);
  });

  it('拒绝空序列与 RGBA 数据长度不匹配的帧', async () => {
    await expect(exportWebM({ frames: [] })).rejects.toThrow(/至少需要一帧/);
    const mismatched: RGBAFrame = {
      id: 'bad',
      name: 'bad',
      width: 2,
      height: 2,
      data: new Uint8ClampedArray(3),
      delayMs: 100,
    };
    await expect(exportWebM({ frames: [mismatched] })).rejects.toThrow(/数据长度不匹配/);
  });

  it('拒绝非法尺寸与超大尺寸', async () => {
    const frame = makeRgbaFrame(4, 4);
    await expect(exportWebM({ frames: [frame], width: 0 })).rejects.toThrow(/宽度/);
    await expect(exportWebM({ frames: [frame], height: -2 })).rejects.toThrow(/高度/);
    await expect(exportWebM({ frames: [frame], width: 20_000 })).rejects.toThrow(/超出上限/);

    const emptyFrame: RGBAFrame = {
      id: 'empty',
      name: 'empty',
      width: 0,
      height: 0,
      data: new Uint8ClampedArray(0),
      delayMs: 100,
    };
    await expect(exportWebM({ frames: [emptyFrame] })).rejects.toThrow(/尺寸无效/);
  });

  it('已中止的 AbortSignal 立即以 AbortError 拒绝', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      exportWebM({
        frames: [makeRgbaFrame(4, 4)],
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('缺少 WebCodecs 时抛出明确错误（不伪造透明或静默降级）', async () => {
    if (isWebCodecsAvailable()) {
      return;
    }
    await expect(exportWebM({ frames: [makeRgbaFrame(4, 4)] })).rejects.toThrow(/WebCodecs/);
  });
});
