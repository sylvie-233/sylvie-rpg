/**
 * 浏览器端媒体读取与编码辅助：视频抽帧、GIF 解码、图片/SVG 栅格化、PNG 输出。
 * 仅在客户端组件中调用；纯逻辑位于 sequence-model.ts / gif-codec.ts。
 */

import { decodeGif } from './gif-codec';
import {
  createFrameFromData,
  fitDimensions,
  resizeFrame,
  type RGBAFrame,
  type RGB,
} from './sequence-model';

export interface VideoInfo {
  width: number;
  height: number;
  durationMs: number;
}

export interface VideoExtractOptions {
  /** 起始时间（毫秒），默认 0 */
  startMs?: number;
  /** 结束时间（毫秒），默认视频时长 */
  endMs?: number;
  /** 目标帧率 */
  fps: number;
  /** 最大帧数保护，默认 600 */
  maxFrames?: number;
  /** 输出尺寸；缺省使用视频原始分辨率 */
  width?: number;
  height?: number;
  fit?: 'stretch' | 'contain' | 'cover';
  resample?: 'nearest' | 'bilinear' | 'area';
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export interface VideoExtractResult extends VideoInfo {
  frames: RGBAFrame[];
}

export interface LoadedGifResult {
  width: number;
  height: number;
  durationMs: number;
  loopCount: number;
  frames: RGBAFrame[];
}

export interface RasterizeImageOptions {
  width?: number;
  height?: number;
  fit?: 'stretch' | 'contain' | 'cover';
  resample?: 'nearest' | 'bilinear' | 'area';
  name?: string;
  id?: string;
  delayMs?: number;
}

export interface FrameSizeValue {
  width: number;
  height: number;
}

const MAX_TARGET_DIMENSION = 8192;
const MAX_EXTRACT_FRAMES = 2000;
const VIDEO_LOAD_TIMEOUT_MS = 20000;
const VIDEO_SEEK_TIMEOUT_MS = 10000;

function abortError(): Error {
  const error = new Error('操作已取消');
  error.name = 'AbortError';
  return error;
}

function ensureNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw abortError();
  }
}

function assertTargetSize(width: number, height: number): FrameSizeValue {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_TARGET_DIMENSION ||
    height > MAX_TARGET_DIMENSION
  ) {
    throw new Error(`输出尺寸必须在 1-${MAX_TARGET_DIMENSION} 像素之间`);
  }
  return { width: Math.round(width), height: Math.round(height) };
}

export function resolveOutputSize(
  sourceWidth: number,
  sourceHeight: number,
  requestedWidth?: number,
  requestedHeight?: number,
): FrameSizeValue {
  const sw = Math.max(1, sourceWidth);
  const sh = Math.max(1, sourceHeight);
  const hasW = typeof requestedWidth === 'number' && requestedWidth > 0;
  const hasH = typeof requestedHeight === 'number' && requestedHeight > 0;
  let width = hasW ? Math.round(requestedWidth!) : sw;
  let height = hasH ? Math.round(requestedHeight!) : sh;
  if (hasW && !hasH) {
    height = Math.max(1, Math.round((width * sh) / sw));
  } else if (!hasW && hasH) {
    width = Math.max(1, Math.round((height * sw) / sh));
  }
  return assertTargetSize(width, height);
}

function getCanvasContext(
  width: number,
  height: number,
  canvas?: HTMLCanvasElement,
): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const target = canvas ?? document.createElement('canvas');
  target.width = width;
  target.height = height;
  const context = target.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('无法创建 2D 画布上下文');
  }
  return { canvas: target, context };
}

function drawSourceToCanvas(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  fit: 'stretch' | 'contain' | 'cover',
  resample: 'nearest' | 'bilinear' | 'area',
): void {
  context.clearRect(0, 0, targetWidth, targetHeight);
  if (resample === 'area') {
    const temp = document.createElement('canvas');
    temp.width = Math.max(1, Math.round(sourceWidth));
    temp.height = Math.max(1, Math.round(sourceHeight));
    const tempContext = temp.getContext('2d', { willReadFrequently: true });
    if (!tempContext) {
      throw new Error('无法创建源画布上下文');
    }
    tempContext.drawImage(source, 0, 0, temp.width, temp.height);
    const imageData = tempContext.getImageData(0, 0, temp.width, temp.height);
    const frame = createFrameFromData(
      new Uint8ClampedArray(imageData.data),
      temp.width,
      temp.height,
    );
    const resized = resizeFrame(frame, {
      width: targetWidth,
      height: targetHeight,
      fit,
      resample: 'area',
    });
    context.putImageData(
      new ImageData(new Uint8ClampedArray(resized.data), targetWidth, targetHeight),
      0,
      0,
    );
    return;
  }
  const { drawWidth, drawHeight, offsetX, offsetY, sourceRect } = fitDimensions(
    sourceWidth,
    sourceHeight,
    targetWidth,
    targetHeight,
    fit,
  );
  context.imageSmoothingEnabled = resample === 'bilinear';
  if (fit === 'cover') {
    context.drawImage(
      source,
      sourceRect.x,
      sourceRect.y,
      sourceRect.w,
      sourceRect.h,
      0,
      0,
      drawWidth,
      drawHeight,
    );
    return;
  }
  context.drawImage(
    source,
    0,
    0,
    sourceWidth,
    sourceHeight,
    offsetX,
    offsetY,
    drawWidth,
    drawHeight,
  );
}

/* ------------------------------------------------------------------ */
/* 视频抽帧                                                            */
/* ------------------------------------------------------------------ */

function waitForVideoEvent(
  video: HTMLVideoElement,
  eventName: 'loadeddata' | 'loadedmetadata',
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<void> {
  if (eventName === 'loadeddata' && video.readyState >= 2) {
    return Promise.resolve();
  }
  if (eventName === 'loadedmetadata' && video.readyState >= 1) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener(eventName, onReady);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve();
    };
    const onReady = (): void => finish();
    const onError = (): void =>
      finish(
        new Error(
          '浏览器无法解码该视频文件，请尝试转换为 MP4（H.264）或 WebM（VP8/VP9）',
        ),
      );
    const onAbort = (): void => finish(abortError());
    const timer = window.setTimeout(
      () => finish(new Error('读取视频元数据超时')),
      timeoutMs,
    );
    video.addEventListener(eventName, onReady, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) finish(abortError());
  });
}

function seekVideo(
  video: HTMLVideoElement,
  timeSeconds: number,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const target = Math.max(0, timeSeconds);
    if (
      video.readyState >= 2 &&
      Math.abs(video.currentTime - target) < 0.0005
    ) {
      resolve();
      return;
    }
    let settled = false;
    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve();
    };
    const onSeeked = (): void => finish();
    const onError = (): void => finish(new Error('视频跳转解码失败'));
    const onAbort = (): void => finish(abortError());
    const timer = window.setTimeout(
      () => finish(new Error(`视频跳转到 ${target.toFixed(2)}s 超时`)),
      timeoutMs,
    );
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) {
      finish(abortError());
      return;
    }
    try {
      video.currentTime = target;
    } catch (error) {
      finish(error instanceof Error ? error : new Error('视频跳转失败'));
    }
  });
}

interface OpenVideoResult {
  video: HTMLVideoElement;
  url: string;
  info: VideoInfo;
}

async function openVideo(file: File): Promise<OpenVideoResult> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.src = url;
  try {
    await waitForVideoEvent(video, 'loadedmetadata', VIDEO_LOAD_TIMEOUT_MS);
    const width = video.videoWidth;
    const height = video.videoHeight;
    const duration = video.duration;
    if (!width || !height) {
      throw new Error('无法读取视频分辨率（不支持该视频编码）');
    }
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('无法读取视频时长');
    }
    video.currentTime = 0;
    await waitForVideoEvent(video, 'loadeddata', VIDEO_LOAD_TIMEOUT_MS).catch(
      () => undefined,
    );
    return {
      video,
      url,
      info: { width, height, durationMs: Math.round(duration * 1000) },
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    video.removeAttribute('src');
    video.load();
    throw error;
  }
}

export async function probeVideo(file: File): Promise<VideoInfo> {
  const opened = await openVideo(file);
  try {
    return opened.info;
  } finally {
    opened.video.removeAttribute('src');
    opened.video.load();
    URL.revokeObjectURL(opened.url);
  }
}

export async function extractVideoFrames(
  file: File,
  options: VideoExtractOptions,
): Promise<VideoExtractResult> {
  ensureNotAborted(options.signal);
  const fps = Number(options.fps);
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new Error('提取帧率必须大于 0');
  }
  const opened = await openVideo(file);
  const { video, url, info } = opened;
  try {
    const startMs = Math.max(0, Math.min(options.startMs ?? 0, info.durationMs));
    const endMs = Math.max(
      startMs,
      Math.min(options.endMs ?? info.durationMs, info.durationMs),
    );
    const rangeMs = endMs - startMs;
    if (rangeMs <= 0) {
      throw new Error('选择的时间范围为空');
    }
    const totalFrames = Math.min(
      options.maxFrames ?? 600,
      MAX_EXTRACT_FRAMES,
      Math.max(1, Math.floor((rangeMs / 1000) * fps + 1e-6)),
    );
    const target = resolveOutputSize(
      info.width,
      info.height,
      options.width,
      options.height,
    );
    const fit = options.fit ?? 'contain';
    const resample = options.resample ?? 'bilinear';
    const { canvas, context } = getCanvasContext(target.width, target.height);
    const stepMs = 1000 / fps;
    const frames: RGBAFrame[] = [];
    const stamp = Date.now();

    for (let index = 0; index < totalFrames; index += 1) {
      ensureNotAborted(options.signal);
      const timeMs = Math.min(
        Math.max(0, startMs + index * stepMs),
        Math.max(0, info.durationMs - 0.001),
      );
      await seekVideo(video, timeMs / 1000, VIDEO_SEEK_TIMEOUT_MS, options.signal);
      drawSourceToCanvas(
        context,
        video,
        info.width,
        info.height,
        target.width,
        target.height,
        fit,
        resample,
      );
      const imageData = context.getImageData(0, 0, target.width, target.height);
      frames.push(
        createFrameFromData(imageData.data, target.width, target.height, {
          id: `video-${stamp}-${index}`,
          name: `frame_${String(index).padStart(3, '0')}`,
          delayMs: stepMs,
        }),
      );
      options.onProgress?.(index + 1, totalFrames);
      if (index % 4 === 3) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 0);
        });
      }
    }
    canvas.width = 1;
    canvas.height = 1;
    return {
      ...info,
      width: target.width,
      height: target.height,
      frames,
    };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/* ------------------------------------------------------------------ */
/* GIF / 图片 / SVG 读取                                               */
/* ------------------------------------------------------------------ */

export async function loadGifFile(
  file: File,
  limits: { maxFrames?: number; maxBytes?: number } = {},
): Promise<LoadedGifResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const decoded = decodeGif(bytes, limits);
  return {
    width: decoded.width,
    height: decoded.height,
    durationMs: decoded.durationMs,
    loopCount: decoded.loopCount,
    frames: decoded.frames,
  };
}

function loadImageElement(file: File): Promise<{ image: HTMLImageElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve({ image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`无法载入图片：${file.name}`));
    };
    image.src = url;
  });
}

export async function rasterizeImageFile(
  file: File,
  options: RasterizeImageOptions = {},
): Promise<RGBAFrame> {
  const { image, url } = await loadImageElement(file);
  try {
    await image.decode?.().catch(() => undefined);
    const naturalWidth = image.naturalWidth || image.width || 512;
    const naturalHeight = image.naturalHeight || image.height || 512;
    const target = resolveOutputSize(
      naturalWidth,
      naturalHeight,
      options.width,
      options.height,
    );
    const { context } = getCanvasContext(target.width, target.height);
    const fit = options.fit ?? 'contain';
    const resample = options.resample ?? 'nearest';
    drawSourceToCanvas(
      context,
      image,
      naturalWidth,
      naturalHeight,
      target.width,
      target.height,
      fit,
      resample,
    );
    const data = context.getImageData(0, 0, target.width, target.height).data;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return createFrameFromData(data, target.width, target.height, {
      id: options.id ?? `image-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: options.name ?? baseName,
      delayMs: options.delayMs ?? 100,
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ------------------------------------------------------------------ */
/* 帧 ↔ PNG / 缩略图 / 下载                                             */
/* ------------------------------------------------------------------ */

export function frameToCanvas(frame: RGBAFrame): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = frame.width;
  canvas.height = frame.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('无法创建画布');
  }
  const imageData = new ImageData(
    new Uint8ClampedArray(frame.data),
    frame.width,
    frame.height,
  );
  context.putImageData(imageData, 0, 0);
  return canvas;
}

export function frameToPngDataUrl(frame: RGBAFrame): string {
  return frameToCanvas(frame).toDataURL('image/png');
}

export async function frameToPngBlob(frame: RGBAFrame): Promise<Blob> {
  const canvas = frameToCanvas(frame);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG 编码失败'));
    }, 'image/png');
  });
}

export async function frameToPngBytes(frame: RGBAFrame): Promise<Uint8Array> {
  const blob = await frameToPngBlob(frame);
  return new Uint8Array(await blob.arrayBuffer());
}

export function frameThumbnailUrl(
  frame: RGBAFrame,
  maxWidth = 96,
  maxHeight = 96,
): string {
  const scale = Math.min(maxWidth / frame.width, maxHeight / frame.height, 1);
  const width = Math.max(1, Math.round(frame.width * scale));
  const height = Math.max(1, Math.round(frame.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    return frameToCanvas(frame).toDataURL('image/png');
  }
  context.imageSmoothingEnabled = false;
  context.drawImage(frameToCanvas(frame), 0, 0, width, height);
  return canvas.toDataURL('image/png');
}

export function previewFrameOnCanvas(
  canvas: HTMLCanvasElement,
  frame: RGBAFrame | null,
  options: {
    zoom?: number;
    maxWidth?: number;
    maxHeight?: number;
    checkerboard?: boolean;
    onionPrevious?: RGBAFrame | null;
    onionNext?: RGBAFrame | null;
    showOnion?: boolean;
  } = {},
): { scale: number; width: number; height: number } {
  if (!frame) {
    const context = canvas.getContext('2d');
    context?.clearRect(0, 0, canvas.width, canvas.height);
    return { scale: 1, width: 0, height: 0 };
  }
  let displayW = frame.width;
  let displayH = frame.height;
  let scale = options.zoom ?? 1;
  if (options.maxWidth || options.maxHeight) {
    const maxW = options.maxWidth ?? Number.POSITIVE_INFINITY;
    const maxH = options.maxHeight ?? Number.POSITIVE_INFINITY;
    const fitScale = Math.min(maxW / frame.width, maxH / frame.height);
    if (fitScale < 1) {
      scale = fitScale;
      displayW = Math.max(1, Math.round(frame.width * scale));
      displayH = Math.max(1, Math.round(frame.height * scale));
    } else {
      scale = Math.min(fitScale, options.zoom ?? Math.floor(fitScale));
      displayW = Math.max(1, Math.round(frame.width * scale));
      displayH = Math.max(1, Math.round(frame.height * scale));
    }
  }
  canvas.width = displayW;
  canvas.height = displayH;
  const context = canvas.getContext('2d');
  if (!context) {
    return { scale, width: displayW, height: displayH };
  }
  context.clearRect(0, 0, displayW, displayH);
  context.imageSmoothingEnabled = false;
  const drawOnion = (onion: RGBAFrame, alpha: number): void => {
    const fit = fitDimensions(onion.width, onion.height, displayW, displayH, 'contain');
    context.globalAlpha = alpha;
    context.drawImage(
      frameToCanvas(onion),
      fit.offsetX,
      fit.offsetY,
      fit.drawWidth,
      fit.drawHeight,
    );
  };
  if (options.showOnion && options.onionPrevious) {
    drawOnion(options.onionPrevious, 0.35);
  }
  if (options.showOnion && options.onionNext) {
    drawOnion(options.onionNext, 0.25);
  }
  context.globalAlpha = 1;
  context.drawImage(frameToCanvas(frame), 0, 0, displayW, displayH);
  return { scale, width: displayW, height: displayH };
}

export function downloadBlobFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** 解析 #rgb / #rrggbb / #rrggbbaa（忽略 alpha）或 rgb(r,g,b) */
export function parseColorInput(value: string): RGB | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(trimmed);
  if (hex?.[1]) {
    const raw = hex[1];
    if (raw.length === 3 || raw.length === 4) {
      return [
        parseInt(raw[0]! + raw[0]!, 16),
        parseInt(raw[1]! + raw[1]!, 16),
        parseInt(raw[2]! + raw[2]!, 16),
      ];
    }
    return [
      parseInt(raw.slice(0, 2), 16),
      parseInt(raw.slice(2, 4), 16),
      parseInt(raw.slice(4, 6), 16),
    ];
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})/i.exec(trimmed);
  if (rgb?.[1] && rgb[2] && rgb[3]) {
    return [
      Math.min(255, Number(rgb[1])),
      Math.min(255, Number(rgb[2])),
      Math.min(255, Number(rgb[3])),
    ];
  }
  return null;
}

export function rgbToHex(color: RGB): string {
  return `#${color
    .map((channel) => Math.min(255, Math.max(0, Math.round(channel))).toString(16).padStart(2, '0'))
    .join('')}`;
}

export function isVideoFile(file: File): boolean {
  return (
    file.type.startsWith('video/') ||
    /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(file.name)
  );
}

export function isGifFile(file: File): boolean {
  return file.type === 'image/gif' || /\.gif$/i.test(file.name);
}

export function isSupportedImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|svg|gif|bmp|avif)$/i.test(file.name)
  );
}
