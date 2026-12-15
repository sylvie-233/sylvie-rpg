'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, DragEvent, MouseEvent as ReactMouseEvent, SetStateAction } from 'react';
import { strToU8, zipSync } from 'fflate';

import { encodeGif } from '@/lib/gif-codec';
import {
  downloadBlobFile,
  extractVideoFrames,
  frameThumbnailUrl,
  frameToCanvas,
  frameToPngBytes,
  frameToPngDataUrl,
  isGifFile,
  isSupportedImageFile,
  isVideoFile,
  loadGifFile,
  parseColorInput,
  previewFrameOnCanvas,
  probeVideo,
  rasterizeImageFile,
  rgbToHex,
  type VideoInfo,
} from '@/lib/media-extract';
import {
  adjustFrameColor,
  analyzeSequence,
  applyAlphaCleanup,
  cloneFrame,
  computeAlphaBounds,
  dedupeFrames,
  detectBackgroundColor,
  flattenFrameOnColor,
  flipFrame,
  getFramePixel,
  inferSequenceFps,
  keyOutBackground,
  locateFlaggedFrame,
  offsetFrame,
  renameFramesSequential,
  resampleSequenceAtFps,
  resizeFrame,
  rotateFrameQuarterTurns,
  sequenceDurationMs,
  trimFrames,
  type AlphaCleanupOptions,
  type RGBAFrame,
  type RGB,
} from '@/lib/sequence-model';
import {
  buildAtlasJson,
  packFrames,
  packFramesCompact,
  sanitizeFrameName,
  uniqueFrameNames,
} from '@/lib/sprite-model';
import { buildAnimatedSvg } from '@/lib/svg-export';
import { estimateExportDurationMs, exportWebM } from '@/lib/webm-export';

export interface StudioMakerPayload {
  frames: RGBAFrame[];
  fps: number;
  loop: boolean;
  name: string;
}

interface SequenceStudioProps {
  onSendToMaker: (payload: StudioMakerPayload) => Promise<void> | void;
  showNotice: (message: string) => void;
}

type SourceKind = 'none' | 'video' | 'gif' | 'images';
type ApplyScope = 'all' | 'current';
type FitMode = 'contain' | 'stretch' | 'cover';
type ResampleMode = 'nearest' | 'bilinear';

const MAX_MEMORY_BYTES = 384 * 1024 * 1024;
const MAX_FRAMES_HARD_LIMIT = 1200;
const HISTORY_LIMIT = 10;

function safeNumber(value: string, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatSeconds(ms: number): string {
  return (ms / 1000).toFixed(2);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('画布 PNG 编码失败'));
        return;
      }
      void blob
        .arrayBuffer()
        .then((buffer) => resolve(new Uint8Array(buffer)))
        .catch(reject);
    }, 'image/png');
  });
}

function composeExportFrames(
  frames: RGBAFrame[],
  width: number,
  height: number,
  fit: FitMode,
  resample: ResampleMode,
  flatten?: RGB,
): RGBAFrame[] {
  return frames.map((frame) => {
    const resized =
      frame.width === width && frame.height === height
        ? cloneFrame(frame)
        : resizeFrame(frame, { width, height, fit, resample });
    return flatten ? flattenFrameOnColor(resized, flatten) : resized;
  });
}

function memoryFrameLimit(width: number, height: number): number {
  const bytesPerFrame = Math.max(1, width * height * 4);
  return Math.max(1, Math.min(MAX_FRAMES_HARD_LIMIT, Math.floor(MAX_MEMORY_BYTES / bytesPerFrame)));
}

export function SequenceStudio({ onSendToMaker, showNotice }: SequenceStudioProps) {
  const [frames, setFrames] = useState<RGBAFrame[]>([]);
  const [selected, setSelected] = useState(0);
  const [name, setName] = useState('sequence');
  const [sourceKind, setSourceKind] = useState<SourceKind>('none');
  const [sourceLabel, setSourceLabel] = useState('');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const gifSourceRef = useRef<RGBAFrame[] | null>(null);
  const originalFramesRef = useRef<RGBAFrame[] | null>(null);
  const historyRef = useRef<{ past: RGBAFrame[][]; future: RGBAFrame[][] }>({
    past: [],
    future: [],
  });

  // 提取与输出设置
  const [extractStart, setExtractStart] = useState('0');
  const [extractEnd, setExtractEnd] = useState('');
  const [extractFps, setExtractFps] = useState('12');
  const [extractMaxFrames, setExtractMaxFrames] = useState('120');
  const [outWidth, setOutWidth] = useState('');
  const [outHeight, setOutHeight] = useState('');
  const [fitMode, setFitMode] = useState<FitMode>('contain');
  const [resampleMode, setResampleMode] = useState<ResampleMode>('bilinear');

  // 批量处理设置
  const [scope, setScope] = useState<ApplyScope>('all');
  const [keyColor, setKeyColor] = useState('#00ff00');
  const [keyTolerance, setKeyTolerance] = useState('64');
  const [keySoftness, setKeySoftness] = useState('48');
  const [keySpill, setKeySpill] = useState('0.6');
  const [eyedropper, setEyedropper] = useState(false);
  const [alphaMode, setAlphaMode] = useState<AlphaCleanupOptions['mode']>('preserve');
  const [alphaLowCutoff, setAlphaLowCutoff] = useState('0');
  const [alphaThreshold, setAlphaThreshold] = useState('128');
  const [alphaGain, setAlphaGain] = useState('1');
  const [brightness, setBrightness] = useState('0');
  const [contrast, setContrast] = useState('0');
  const [saturation, setSaturation] = useState('0');
  const [trimThreshold, setTrimThreshold] = useState('1');
  const [trimPadding, setTrimPadding] = useState('0');
  const [nudgeX, setNudgeX] = useState('0');
  const [nudgeY, setNudgeY] = useState('0');
  const [nudgeWrap, setNudgeWrap] = useState(false);

  // 分析与预览
  const [dupThresholdPercent, setDupThresholdPercent] = useState('0.2');
  const [jumpThresholdPercent, setJumpThresholdPercent] = useState('35');
  const [dedupeMode, setDedupeMode] = useState<'adjacent' | 'all'>('adjacent');
  const [dedupeMerge, setDedupeMerge] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [playIndex, setPlayIndex] = useState(0);
  const [loop, setLoop] = useState(true);
  const [previewZoom, setPreviewZoom] = useState('auto');
  const [showOnion, setShowOnion] = useState(false);
  const [cursorPixel, setCursorPixel] = useState<string>('');

  // 导出设置
  const [includeAtlas, setIncludeAtlas] = useState(true);
  const [atlasColumns, setAtlasColumns] = useState('4');
  const [gifTransparent, setGifTransparent] = useState(true);
  const [gifMatte, setGifMatte] = useState('#000000');
  const [gifAlphaThreshold, setGifAlphaThreshold] = useState('128');
  const [gifColors, setGifColors] = useState('256');
  const [gifDither, setGifDither] = useState(false);
  const [webmBackground, setWebmBackground] = useState('#000000');
  const [webmBitrate, setWebmBitrate] = useState('2000000');
  const [svgPixelated, setSvgPixelated] = useState(true);

  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const previewFrameRef = useRef<RGBAFrame | null>(null);

  const clearHistory = useCallback(() => {
    historyRef.current = { past: [], future: [] };
  }, []);

  const commitFrames = useCallback(
    (next: RGBAFrame[], options: { history?: boolean } = {}) => {
      if (options.history !== false) {
        const history = historyRef.current;
        history.past.push(frames);
        if (history.past.length > HISTORY_LIMIT) {
          history.past.shift();
        }
        history.future = [];
      }
      setFrames(next);
      setSelected((value) =>
        next.length === 0 ? 0 : Math.min(value, next.length - 1),
      );
      setPlayIndex(0);
      setPlaying(false);
    },
    [frames],
  );

  const undo = useCallback(() => {
    const history = historyRef.current;
    const previous = history.past.pop();
    if (!previous) return;
    history.future.push(frames);
    setFrames(previous);
    setSelected((value) =>
      previous.length === 0 ? 0 : Math.min(value, previous.length - 1),
    );
    setPlaying(false);
    showNotice(`已撤销（剩余 ${history.past.length} 步）`);
  }, [frames, showNotice]);

  const redo = useCallback(() => {
    const history = historyRef.current;
    const next = history.future.pop();
    if (!next) return;
    history.past.push(frames);
    setFrames(next);
    setSelected((value) =>
      next.length === 0 ? 0 : Math.min(value, next.length - 1),
    );
    setPlaying(false);
    showNotice('已重做');
  }, [frames, showNotice]);

  const setLoadedFrames = useCallback(
    (next: RGBAFrame[], kind: SourceKind, label: string) => {
      setFrames(next);
      setSelected(0);
      setPlayIndex(0);
      setPlaying(false);
      setSourceKind(kind);
      setSourceLabel(label);
      originalFramesRef.current = next;
      clearHistory();
      if (next[0]) {
        setOutWidth(String(next[0].width));
        setOutHeight(String(next[0].height));
      }
    },
    [clearHistory],
  );

  const selectedFrame = frames[selected] ?? null;
  const displayedFrame = playing
    ? frames[playIndex % Math.max(1, frames.length)] ?? null
    : selectedFrame;

  const durationMs = useMemo(() => sequenceDurationMs(frames), [frames]);
  const inferredFps = useMemo(() => inferSequenceFps(frames), [frames]);

  const dupThreshold = clampNumber(safeNumber(dupThresholdPercent, 0.2), 0, 100) / 100;
  const jumpThreshold = clampNumber(safeNumber(jumpThresholdPercent, 35), 0, 100) / 100;

  const analysis = useMemo(
    () =>
      analyzeSequence(frames, {
        duplicateThreshold: dupThreshold,
        jumpThreshold,
      }),
    [dupThreshold, frames, jumpThreshold],
  );

  const thumbnails = useMemo(
    () => frames.map((frame) => frameThumbnailUrl(frame, 92, 72)),
    [frames],
  );

  const historyState = {
    canUndo: historyRef.current.past.length > 0,
    canRedo: historyRef.current.future.length > 0,
  };

  const targetWidth = Math.max(1, Math.round(safeNumber(outWidth, frames[0]?.width ?? 0)));
  const targetHeight = Math.max(1, Math.round(safeNumber(outHeight, frames[0]?.height ?? 0)));
  const memoryLimit = useMemo(
    () => memoryFrameLimit(targetWidth, targetHeight),
    [targetHeight, targetWidth],
  );

  const exportFrames = useMemo(() => {
    if (frames.length === 0) return [];
    return composeExportFrames(
      frames,
      targetWidth,
      targetHeight,
      fitMode,
      resampleMode,
    );
  }, [fitMode, frames, resampleMode, targetHeight, targetWidth]);

  const exportDurationMs = useMemo(
    () => estimateExportDurationMs(exportFrames, inferredFps),
    [exportFrames, inferredFps],
  );

  // 动画播放计时
  useEffect(() => {
    if (!playing || frames.length === 0) {
      return undefined;
    }
    const current = frames[playIndex % frames.length];
    const delay = Math.max(16, current?.delayMs ?? 100);
    const timer = window.setTimeout(() => {
      setPlayIndex((index) => {
        const next = index + 1;
        if (next >= frames.length) {
          if (!loop) {
            setPlaying(false);
            return frames.length - 1;
          }
          return 0;
        }
        return next;
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [frames, loop, playIndex, playing]);

  // 选中帧变化时滚动时间线
  useEffect(() => {
    const element = timelineRefs.current.get(selected);
    element?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [selected]);

  // 预览画布绘制
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const frame = displayedFrame;
    if (!frame) {
      const context = canvas.getContext('2d');
      context?.clearRect(0, 0, canvas.width, canvas.height);
      previewFrameRef.current = null;
      return;
    }
    previewFrameRef.current = frame;
    const zoom =
      previewZoom === 'auto' ? 'auto' : Math.max(1, Math.round(safeNumber(previewZoom, 1)));
    if (zoom === 'auto') {
      previewFrameOnCanvas(canvas, frame, {
        maxWidth: 640,
        maxHeight: 360,
        onionPrevious: showOnion && !playing ? frames[selected - 1] ?? null : null,
        onionNext: showOnion && !playing ? frames[selected + 1] ?? null : null,
        showOnion: showOnion && !playing,
      });
    } else {
      previewFrameOnCanvas(canvas, frame, {
        zoom,
        onionPrevious: showOnion && !playing ? frames[selected - 1] ?? null : null,
        onionNext: showOnion && !playing ? frames[selected + 1] ?? null : null,
        showOnion: showOnion && !playing,
      });
    }
  }, [displayedFrame, frames, playing, previewZoom, selected, showOnion]);

  const stopPlaying = useCallback(() => {
    setPlaying(false);
    setPlayIndex(selected);
  }, [selected]);

  const selectFrame = useCallback((index: number) => {
    setPlaying(false);
    setSelected(index);
    setPlayIndex(index);
  }, []);

  /* ------------------------------------------------------------------ */
  /* 来源载入与提取                                                      */
  /* ------------------------------------------------------------------ */

  const handleVideoSource = useCallback(
    async (file: File) => {
      setBusy('probe');
      setProgress(0);
      try {
        const info = await probeVideo(file);
        setSourceFile(file);
        setVideoInfo(info);
        setSourceKind('video');
        setSourceLabel(file.name);
        gifSourceRef.current = null;
        setExtractStart('0');
        setExtractEnd((info.durationMs / 1000).toFixed(2));
        setExtractFps('12');
        setExtractMaxFrames('120');
        setOutWidth(String(info.width));
        setOutHeight(String(info.height));
        setName(sanitizeFrameName(file.name.replace(/\.[^.]+$/, '')) || 'sequence');
        setFrames([]);
        originalFramesRef.current = null;
        clearHistory();
        showNotice(
          `视频已载入：${info.width}×${info.height} · ${formatSeconds(info.durationMs)}s，设置帧率后一键提取`,
        );
      } catch (error) {
        showNotice(error instanceof Error ? error.message : '读取视频失败');
      } finally {
        setBusy('');
      }
    },
    [clearHistory, showNotice],
  );

  const handleGifSource = useCallback(
    async (file: File) => {
      setBusy('decode-gif');
      setProgress(0);
      try {
        const decoded = await loadGifFile(file);
        if (decoded.frames.length === 0) {
          throw new Error('GIF 中没有可解码的帧');
        }
        const renamed = decoded.frames.map((frame, index) => ({
          ...frame,
          id: `gif-${Date.now()}-${index}`,
          name: `frame_${String(index).padStart(3, '0')}`,
        }));
        gifSourceRef.current = renamed;
        setSourceFile(file);
        setVideoInfo(null);
        setSourceLabel(file.name);
        setExtractStart('0');
        setExtractEnd((decoded.durationMs / 1000).toFixed(2));
        const fps = inferSequenceFps(renamed);
        setExtractFps(String(fps));
        setExtractMaxFrames(String(Math.max(renamed.length, 12)));
        setLoop(decoded.loopCount !== 1);
        setLoadedFrames(renamed, 'gif', file.name);
        setName(sanitizeFrameName(file.name.replace(/\.[^.]+$/, '')) || 'sequence');
        showNotice(
          `GIF 已载入：${decoded.width}×${decoded.height} · ${renamed.length} 帧 · ${formatSeconds(decoded.durationMs)}s，可直接逐帧编辑或按帧率重采样`,
        );
      } catch (error) {
        showNotice(error instanceof Error ? error.message : 'GIF 解码失败');
      } finally {
        setBusy('');
      }
    },
    [setLoadedFrames, showNotice],
  );

  const addImageFiles = useCallback(
    async (files: File[]) => {
      const images = files.filter(isSupportedImageFile);
      if (images.length === 0) return;
      setBusy('load-images');
      setProgress(0);
      try {
        const width = outWidth.trim() ? targetWidth : undefined;
        const height = outHeight.trim() ? targetHeight : undefined;
        const delayMs = 1000 / Math.max(1, safeNumber(extractFps, 8));
        const existing = frames;
        const added: RGBAFrame[] = [];
        for (let index = 0; index < images.length; index += 1) {
          const file = images[index]!;
          const frame = await rasterizeImageFile(file, {
            width,
            height,
            fit: fitMode,
            resample: resampleMode,
            delayMs,
            id: `image-${Date.now()}-${index}`,
            name: sanitizeFrameName(file.name.replace(/\.[^.]+$/, '')) || 'image',
          });
          added.push(frame);
          setProgress((index + 1) / images.length);
        }
        const next = [...existing, ...added];
        commitFrames(next, { history: existing.length > 0 });
        if (existing.length === 0) {
          originalFramesRef.current = next;
          setSourceKind('images');
          setSourceLabel(
            images.length === 1 ? images[0]!.name : `${images.length} 张图片`,
          );
          setOutWidth(String(added[0]?.width ?? targetWidth));
          setOutHeight(String(added[0]?.height ?? targetHeight));
          setName(
            sanitizeFrameName(images[0]!.name.replace(/\.[^.]+$/, '')) || 'sequence',
          );
          clearHistory();
        }
        showNotice(`已载入 ${added.length} 张图片`);
      } catch (error) {
        showNotice(error instanceof Error ? error.message : '载入图片失败');
      } finally {
        setBusy('');
      }
    },
    [
      clearHistory,
      commitFrames,
      extractFps,
      fitMode,
      frames,
      outHeight,
      outWidth,
      resampleMode,
      showNotice,
      targetHeight,
      targetWidth,
    ],
  );

  const handleSourceFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      const video = files.find(isVideoFile);
      if (video) {
        void handleVideoSource(video);
        return;
      }
      const gif = files.find(isGifFile);
      if (gif) {
        void handleGifSource(gif);
        return;
      }
      void addImageFiles(files);
    },
    [addImageFiles, handleGifSource, handleVideoSource],
  );

  const extractVideo = useCallback(async () => {
    if (!sourceFile || sourceKind !== 'video' || !videoInfo) {
      showNotice('请先选择 MP4 / WebM 视频文件。');
      return;
    }
    const fps = safeNumber(extractFps, 0);
    if (fps <= 0) {
      showNotice('帧率必须大于 0。');
      return;
    }
    const startMs = Math.max(0, safeNumber(extractStart, 0) * 1000);
    const endMs = Math.min(
      videoInfo.durationMs,
      extractEnd.trim() ? safeNumber(extractEnd, 0) * 1000 : videoInfo.durationMs,
    );
    if (endMs <= startMs) {
      showNotice('结束时间必须大于起始时间。');
      return;
    }
    const maxFrames = Math.max(1, Math.floor(safeNumber(extractMaxFrames, 120)));
    const limit = Math.min(maxFrames, memoryLimit);
    const expected = Math.floor(((endMs - startMs) / 1000) * fps + 1e-6);
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy('extract');
    setProgress(0);
    try {
      const result = await extractVideoFrames(sourceFile, {
        startMs,
        endMs,
        fps,
        maxFrames: limit,
        width: targetWidth,
        height: targetHeight,
        fit: fitMode,
        resample: resampleMode,
        onProgress: (done, total) => setProgress(done / Math.max(1, total)),
        signal: controller.signal,
      });
      const renamed = result.frames.map((frame, index) => ({
        ...frame,
        name: `frame_${String(index).padStart(3, '0')}`,
      }));
      setLoadedFrames(renamed, 'video', sourceLabel || sourceFile.name);
      setExtractStart(formatSeconds(startMs));
      setExtractEnd(formatSeconds(endMs));
      showNotice(
        `已提取 ${renamed.length} 帧（${targetWidth}×${targetHeight}，${fps} FPS，${formatSeconds(sequenceDurationMs(renamed))}s）${
          expected > limit ? '，已按帧数/内存上限限制' : ''
        }`,
      );
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        showNotice('已取消视频提取');
      } else {
        showNotice(error instanceof Error ? error.message : '视频提取失败');
      }
    } finally {
      abortRef.current = null;
      setBusy('');
      setProgress(0);
    }
  }, [
    extractEnd,
    extractFps,
    extractMaxFrames,
    extractStart,
    fitMode,
    memoryLimit,
    resampleMode,
    setLoadedFrames,
    showNotice,
    sourceFile,
    sourceKind,
    sourceLabel,
    targetHeight,
    targetWidth,
    videoInfo,
  ]);

  const resampleGif = useCallback(() => {
    const source = gifSourceRef.current;
    if (!source || source.length === 0) {
      showNotice('当前没有可重采样的 GIF 源帧。');
      return;
    }
    const fps = safeNumber(extractFps, 0);
    if (fps <= 0) {
      showNotice('帧率必须大于 0。');
      return;
    }
    const total = sequenceDurationMs(source);
    const startMs = clampNumber(safeNumber(extractStart, 0) * 1000, 0, total);
    const endMs = clampNumber(
      extractEnd.trim() ? safeNumber(extractEnd, 0) * 1000 : total,
      startMs,
      total,
    );
    if (endMs <= startMs) {
      showNotice('结束时间必须大于起始时间。');
      return;
    }
    const maxFrames = Math.max(1, Math.floor(safeNumber(extractMaxFrames, 120)));
    const limit = Math.min(maxFrames, memoryLimit, MAX_FRAMES_HARD_LIMIT);
    const sampled = resampleSequenceAtFps(source, {
      fps,
      startMs,
      endMs,
    }).slice(0, limit);
    if (sampled.length === 0) {
      showNotice('时间范围与帧率无法生成帧。');
      return;
    }
    const renamed = renameFramesSequential(
      sampled.map((frame, index) => ({
        ...frame,
        id: `gif-resample-${Date.now()}-${index}`,
      })),
      { prefix: 'frame' },
    );
    commitFrames(renamed);
    showNotice(`已按 ${fps} FPS 重采样为 ${renamed.length} 帧`);
  }, [
    commitFrames,
    extractEnd,
    extractFps,
    extractMaxFrames,
    extractStart,
    memoryLimit,
    showNotice,
  ]);

  const unifyFrameDelay = useCallback(() => {
    if (frames.length === 0) return;
    const fps = safeNumber(extractFps, 0);
    if (fps <= 0) {
      showNotice('帧率必须大于 0。');
      return;
    }
    const delay = 1000 / fps;
    commitFrames(frames.map((frame) => ({ ...frame, delayMs: delay })));
    showNotice(`已将全部帧时长统一为 ${delay.toFixed(2)}ms（${fps} FPS）`);
  }, [commitFrames, extractFps, frames, showNotice]);

  const restoreGifSource = useCallback(() => {
    const source = gifSourceRef.current;
    if (!source) {
      showNotice('当前没有 GIF 原始帧可恢复。');
      return;
    }
    commitFrames(source.map((frame) => cloneFrame(frame, { id: `${frame.id}-restore` })));
    showNotice(`已恢复 GIF 原始 ${source.length} 帧与时长`);
  }, [commitFrames, showNotice]);

  /* ------------------------------------------------------------------ */
  /* 批量处理                                                            */
  /* ------------------------------------------------------------------ */

  const applyToScope = useCallback(
    (mapper: (frame: RGBAFrame) => RGBAFrame, message: string) => {
      if (frames.length === 0) {
        showNotice('请先载入序列帧。');
        return;
      }
      if (scope === 'current' && !selectedFrame) {
        showNotice('请先选择一帧。');
        return;
      }
      const next = frames.map((frame, index) =>
        scope === 'all' || index === selected ? mapper(frame) : frame,
      );
      commitFrames(next);
      showNotice(`${message}（${scope === 'all' ? '全部帧' : `第 ${selected + 1} 帧`}）`);
    },
    [commitFrames, frames, scope, selected, selectedFrame, showNotice],
  );

  const applyKeyMatte = useCallback(() => {
    const color = parseColorInput(keyColor) ?? [0, 255, 0];
    const tolerance = clampNumber(safeNumber(keyTolerance, 64), 0, 255);
    const softness = clampNumber(safeNumber(keySoftness, 48), 0, 255);
    const spill = clampNumber(safeNumber(keySpill, 0.6), 0, 1);
    applyToScope(
      (frame) =>
        keyOutBackground(frame, {
          color,
          tolerance,
          softness,
          spillSuppression: spill,
        }),
      '已应用色键抠图（保留半透明）',
    );
  }, [
    applyToScope,
    keyColor,
    keySoftness,
    keySpill,
    keyTolerance,
  ]);

  const autoDetectBackground = useCallback(() => {
    const frame = selectedFrame ?? frames[0];
    if (!frame) {
      showNotice('请先载入帧。');
      return;
    }
    const color = detectBackgroundColor(frame);
    if (!color) {
      showNotice('未检测到不透明背景色。');
      return;
    }
    setKeyColor(rgbToHex(color));
    showNotice(`自动检测背景色：${rgbToHex(color)}`);
  }, [frames, selectedFrame, showNotice]);

  const applyAlphaTool = useCallback(() => {
    const options: AlphaCleanupOptions = {
      lowCutoff: clampNumber(safeNumber(alphaLowCutoff, 0), 0, 255),
      mode: alphaMode ?? 'preserve',
      threshold: clampNumber(safeNumber(alphaThreshold, 128), 0, 255),
      gain: clampNumber(safeNumber(alphaGain, 1), 0, 4),
    };
    applyToScope(
      (frame) => applyAlphaCleanup(frame, options),
      alphaMode === 'binary'
        ? '已二值化透明通道'
        : alphaMode === 'boost'
          ? '已增强半透明通道'
          : '已执行透明清理（保留半透明渐变）',
    );
  }, [
    alphaGain,
    alphaLowCutoff,
    alphaMode,
    alphaThreshold,
    applyToScope,
  ]);

  const applyColorTool = useCallback(() => {
    applyToScope(
      (frame) =>
        adjustFrameColor(frame, {
          brightness: clampNumber(safeNumber(brightness, 0), -100, 100),
          contrast: clampNumber(safeNumber(contrast, 0), -100, 100),
          saturation: clampNumber(safeNumber(saturation, 0), -100, 100),
        }),
      '已应用批量调色',
    );
  }, [applyToScope, brightness, contrast, saturation]);

  const applyResizeTool = useCallback(() => {
    if (!outWidth.trim() || !outHeight.trim()) {
      showNotice('请填写输出宽度与高度。');
      return;
    }
    const width = Math.round(safeNumber(outWidth, 0));
    const height = Math.round(safeNumber(outHeight, 0));
    if (width < 1 || height < 1 || width > 8192 || height > 8192) {
      showNotice('输出尺寸必须在 1-8192 像素之间。');
      return;
    }
    if (frames.length === 0) {
      showNotice('请先载入帧。');
      return;
    }
    const next = frames.map((frame, index) =>
      scope === 'all' || index === selected
        ? resizeFrame(frame, {
            width,
            height,
            fit: fitMode,
            resample: resampleMode,
          })
        : frame,
    );
    commitFrames(next);
    showNotice(`已缩放到 ${width}×${height}（${scope === 'all' ? '全部帧' : '当前帧'}）`);
  }, [
    commitFrames,
    fitMode,
    frames,
    outHeight,
    outWidth,
    resampleMode,
    scope,
    selected,
    showNotice,
  ]);

  const applyTrimTool = useCallback(
    (mode: 'common' | 'each') => {
      if (frames.length === 0) {
        showNotice('请先载入帧。');
        return;
      }
      const threshold = clampNumber(safeNumber(trimThreshold, 1), 1, 255);
      const padding = Math.max(0, Math.round(safeNumber(trimPadding, 0)));
      if (scope === 'current' && selectedFrame) {
        const trimmed = trimFrames([selectedFrame], {
          mode,
          threshold,
          padding,
        })[0]!;
        commitFrames(
          frames.map((frame, index) => (index === selected ? trimmed : frame)),
        );
        showNotice(`已裁剪当前帧透明边 → ${trimmed.width}×${trimmed.height}`);
        return;
      }
      const trimmed = trimFrames(frames, { mode, threshold, padding });
      commitFrames(trimmed);
      if (trimmed[0]) {
        setOutWidth(String(trimmed[0].width));
        setOutHeight(String(trimmed[0].height));
      }
      showNotice(
        `已裁剪透明边：${trimmed[0]?.width ?? 0}×${trimmed[0]?.height ?? 0}（${
          mode === 'common' ? '公共边界' : '逐帧边界'
        }）`,
      );
    },
    [
      commitFrames,
      frames,
      scope,
      selected,
      selectedFrame,
      showNotice,
      trimPadding,
      trimThreshold,
    ],
  );

  const applyFlip = useCallback(
    (direction: 'horizontal' | 'vertical') => {
      applyToScope(
        (frame) => flipFrame(frame, direction),
        direction === 'horizontal' ? '已水平翻转' : '已垂直翻转',
      );
    },
    [applyToScope],
  );

  const applyRotate = useCallback(
    (turns: number) => {
      applyToScope(
        (frame) => rotateFrameQuarterTurns(frame, turns),
        turns > 0 ? '已顺时针旋转 90°' : '已逆时针旋转 90°',
      );
      if (scope === 'all' && selectedFrame) {
        const rotated = rotateFrameQuarterTurns(selectedFrame, turns);
        setOutWidth(String(rotated.width));
        setOutHeight(String(rotated.height));
      }
    },
    [applyToScope, scope, selectedFrame],
  );

  const applyNudge = useCallback(() => {
    const dx = Math.round(safeNumber(nudgeX, 0));
    const dy = Math.round(safeNumber(nudgeY, 0));
    if (dx === 0 && dy === 0) {
      showNotice('偏移量为 0，无需移动。');
      return;
    }
    applyToScope(
      (frame) => offsetFrame(frame, dx, dy, { wrap: nudgeWrap }),
      `已偏移 (${dx}, ${dy})`,
    );
  }, [applyToScope, nudgeWrap, nudgeX, nudgeY, showNotice]);

  const resetOriginal = useCallback(() => {
    const original = originalFramesRef.current;
    if (!original) {
      showNotice('没有可恢复的原始帧。');
      return;
    }
    commitFrames(original.map((frame) => cloneFrame(frame)));
    setPlaying(false);
    showNotice(`已恢复原始 ${original.length} 帧`);
  }, [commitFrames, showNotice]);

  const runDedupe = useCallback(() => {
    if (frames.length <= 1) {
      showNotice('帧数不足，无需去重。');
      return;
    }
    const result = dedupeFrames(frames, {
      mode: dedupeMode,
      tolerance: dupThreshold,
      mergeDuration: dedupeMerge,
    });
    if (result.removed === 0) {
      showNotice('没有检测到满足条件的重复帧。');
      return;
    }
    commitFrames(result.frames);
    showNotice(
      `已去除 ${result.removed} 个重复帧（${dedupeMode === 'adjacent' ? '连续重复' : '全局重复'}${
        dedupeMerge ? '，时长已合并' : '，时长未合并'
      }）`,
    );
  }, [
    commitFrames,
    dedupeMerge,
    dedupeMode,
    dupThreshold,
    frames,
    showNotice,
  ]);

  const locateAnomaly = useCallback(
    (direction: 1 | -1, kinds: Array<'duplicate' | 'jump' | 'flicker'>) => {
      if (frames.length === 0) return;
      const index = locateFlaggedFrame(analysis, selected, direction, kinds);
      if (index === null) {
        showNotice('没有找到符合条件的异常帧。');
        return;
      }
      selectFrame(index);
      const item = analysis.items[index];
      const labels: string[] = [];
      if (item?.duplicate) labels.push('重复');
      if (item?.jump) labels.push('跳变');
      if (item?.flicker) labels.push('闪回');
      showNotice(`已定位第 ${index + 1} 帧（${labels.join(' / ') || '异常'}）`);
    },
    [analysis, frames.length, selectFrame, selected, showNotice],
  );

  /* ------------------------------------------------------------------ */
  /* 逐帧精修                                                            */
  /* ------------------------------------------------------------------ */

  const updateSelectedFrame = useCallback(
    (patch: Partial<Pick<RGBAFrame, 'name' | 'delayMs'>>) => {
      if (!selectedFrame) return;
      commitFrames(
        frames.map((frame, index) =>
          index === selected ? { ...frame, ...patch } : frame,
        ),
      );
    },
    [commitFrames, frames, selected, selectedFrame],
  );

  const duplicateSelected = useCallback(() => {
    if (!selectedFrame) return;
    const copy = cloneFrame(selectedFrame, {
      id: `frame-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${selectedFrame.name}_copy`,
    });
    const next = [...frames];
    next.splice(selected + 1, 0, copy);
    commitFrames(next);
    setSelected(selected + 1);
    showNotice(`已复制第 ${selected + 1} 帧`);
  }, [commitFrames, frames, selected, selectedFrame, showNotice]);

  const deleteSelected = useCallback(() => {
    if (frames.length <= 1) {
      showNotice('至少保留一帧；可清空输入重新载入。');
      return;
    }
    const next = frames.filter((_, index) => index !== selected);
    commitFrames(next);
    setSelected(Math.min(selected, next.length - 1));
    showNotice('已删除当前帧');
  }, [commitFrames, frames, selected, showNotice]);

  const moveSelected = useCallback(
    (delta: -1 | 1) => {
      const target = selected + delta;
      if (target < 0 || target >= frames.length) return;
      const next = [...frames];
      const current = next[selected]!;
      next[selected] = next[target]!;
      next[target] = current;
      commitFrames(next);
      setSelected(target);
    },
    [commitFrames, frames, selected],
  );

  const trimSelected = useCallback(() => {
    if (!selectedFrame) return;
    const bounds = computeAlphaBounds(selectedFrame, {
      threshold: clampNumber(safeNumber(trimThreshold, 1), 1, 255),
    });
    if (bounds.empty) {
      showNotice('当前帧完全透明，无需裁剪。');
      return;
    }
    const padding = Math.max(0, Math.round(safeNumber(trimPadding, 0)));
    const trimmed = trimFrames([selectedFrame], {
      mode: 'each',
      threshold: clampNumber(safeNumber(trimThreshold, 1), 1, 255),
      padding,
    })[0]!;
    commitFrames(
      frames.map((frame, index) => (index === selected ? trimmed : frame)),
    );
    showNotice(`已裁剪当前帧透明边 → ${trimmed.width}×${trimmed.height}`);
  }, [commitFrames, frames, selected, selectedFrame, showNotice, trimPadding, trimThreshold]);

  const applyKeyToCurrent = useCallback(() => {
    if (!selectedFrame) return;
    const color = parseColorInput(keyColor) ?? [0, 255, 0];
    const keyed = keyOutBackground(selectedFrame, {
      color,
      tolerance: clampNumber(safeNumber(keyTolerance, 64), 0, 255),
      softness: clampNumber(safeNumber(keySoftness, 48), 0, 255),
      spillSuppression: clampNumber(safeNumber(keySpill, 0.6), 0, 1),
    });
    commitFrames(
      frames.map((frame, index) => (index === selected ? keyed : frame)),
    );
    showNotice('已对当前帧应用色键抠图');
  }, [
    commitFrames,
    frames,
    keyColor,
    keySoftness,
    keySpill,
    keyTolerance,
    selected,
    selectedFrame,
    showNotice,
  ]);

  /* ------------------------------------------------------------------ */
  /* 导出                                                                */
  /* ------------------------------------------------------------------ */

  const ensureExportReady = useCallback((): {
    width: number;
    height: number;
    baseName: string;
    prepared: RGBAFrame[];
  } | null => {
    if (frames.length === 0) {
      showNotice('请先载入或提取序列帧。');
      return null;
    }
    if (targetWidth < 1 || targetHeight < 1 || targetWidth > 8192 || targetHeight > 8192) {
      showNotice('输出尺寸必须在 1-8192 像素之间。');
      return null;
    }
    const baseName = sanitizeFrameName(name) || 'sequence';
    return {
      width: targetWidth,
      height: targetHeight,
      baseName,
      prepared: exportFrames,
    };
  }, [
    exportFrames,
    frames.length,
    name,
    showNotice,
    targetHeight,
    targetWidth,
  ]);

  const exportPngSequence = useCallback(async () => {
    const ready = ensureExportReady();
    if (!ready) return;
    setBusy('export-png');
    setProgress(0);
    try {
      const names = uniqueFrameNames(
        ready.prepared.map((frame, index) =>
          sanitizeFrameName(frame.name) || `frame_${index}`,
        ),
      );
      const files: Record<string, Uint8Array> = {};
      const frameMeta: Array<{
        name: string;
        delayMs: number;
        width: number;
        height: number;
      }> = [];
      for (let index = 0; index < ready.prepared.length; index += 1) {
        const frame = ready.prepared[index]!;
        const frameName = names[index] ?? `frame_${index}`;
        const bytes = await frameToPngBytes(frame);
        files[`frames/${frameName}.png`] = bytes;
        frameMeta.push({
          name: frameName,
          delayMs: frame.delayMs,
          width: frame.width,
          height: frame.height,
        });
        setProgress((index + 1) / (ready.prepared.length + 1));
      }
      files['sequence.json'] = strToU8(
        `${JSON.stringify(
          {
            name: ready.baseName,
            width: ready.width,
            height: ready.height,
            loop,
            fps: inferredFps,
            durationMs: exportDurationMs,
            frames: frameMeta,
          },
          null,
          2,
        )}\n`,
      );
      if (includeAtlas) {
        const inputs = ready.prepared.map((frame, index) => ({
          id: frame.id,
          name: names[index] ?? `frame_${index}`,
          width: frame.width,
          height: frame.height,
        }));
        const compact = inputs.length > 8;
        const packed = compact
          ? packFramesCompact(inputs, { padding: 0 })
          : packFrames(
              inputs,
              Math.max(1, Math.round(safeNumber(atlasColumns, 4))),
              0,
            );
        const animationName = 'sequence';
        const atlasJson = buildAtlasJson(
          packed.frames.map((frame) => ({
            name: frame.name,
            x: frame.x,
            y: frame.y,
            w: frame.width,
            h: frame.height,
          })),
          `${ready.baseName}.png`,
          packed.width,
          packed.height,
          { [animationName]: packed.frames.map((frame) => frame.name) },
          {
            align: true,
            anchor: 'top-left',
            animationSettings: {
              [animationName]: {
                frameRate: Math.max(1, Math.round(inferredFps)),
                repeat: loop ? -1 : 0,
                yoyo: false,
              },
            },
            packing: compact
              ? { mode: 'compact', padding: 0 }
              : { mode: 'grid', padding: 0, columns: packed.columns },
          },
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, packed.width);
        canvas.height = Math.max(1, packed.height);
        const context = canvas.getContext('2d');
        if (context) {
          const sourceById = new Map(ready.prepared.map((frame, index) => [names[index], frame]));
          for (const packedFrame of packed.frames) {
            const source = sourceById.get(packedFrame.name);
            if (source) {
              context.drawImage(frameToCanvas(source), packedFrame.x, packedFrame.y);
            }
          }
          files[`${ready.baseName}.png`] = await canvasToPngBytes(canvas);
          files[`${ready.baseName}.json`] = strToU8(
            `${JSON.stringify(atlasJson, null, 2)}\n`,
          );
        }
      }
      const zipBytes = zipSync(files, { level: 6 });
      downloadBlobFile(
        new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' }),
        `${ready.baseName}-frames.zip`,
      );
      showNotice(
        `已导出透明 PNG 序列 ${ready.prepared.length} 帧（${ready.width}×${ready.height}）${includeAtlas ? ' + 图集' : ''}`,
      );
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'PNG 序列导出失败');
    } finally {
      setBusy('');
      setProgress(0);
    }
  }, [
    atlasColumns,
    ensureExportReady,
    exportDurationMs,
    inferredFps,
    includeAtlas,
    loop,
    showNotice,
  ]);

  const exportGifFile = useCallback(() => {
    const ready = ensureExportReady();
    if (!ready) return;
    setBusy('export-gif');
    try {
      const matte = gifTransparent
        ? null
        : parseColorInput(gifMatte) ?? ([0, 0, 0] as RGB);
      const bytes = encodeGif(ready.prepared, {
        loop,
        transparentThreshold: clampNumber(
          Math.round(safeNumber(gifAlphaThreshold, 128)),
          0,
          255,
        ),
        maxColors: clampNumber(Math.round(safeNumber(gifColors, 256)), 2, 256),
        matte,
        dither: gifDither,
      });
      downloadBlobFile(
        new Blob([new Uint8Array(bytes)], { type: 'image/gif' }),
        `${ready.baseName}.gif`,
      );
      showNotice(
        `已导出 GIF（${ready.prepared.length} 帧，${formatSeconds(exportDurationMs)}s）${
          gifTransparent ? '，1-bit 透明' : '，已合成背景色'
        }`,
      );
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'GIF 导出失败');
    } finally {
      setBusy('');
    }
  }, [
    ensureExportReady,
    exportDurationMs,
    gifAlphaThreshold,
    gifColors,
    gifDither,
    gifMatte,
    gifTransparent,
    loop,
    showNotice,
  ]);

  const exportWebMFile = useCallback(async () => {
    const ready = ensureExportReady();
    if (!ready) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy('export-webm');
    setProgress(0);
    try {
      const background = parseColorInput(webmBackground) ?? ([0, 0, 0] as RGB);
      const bitrate = Math.max(
        100_000,
        Math.round(safeNumber(webmBitrate, 2_000_000)),
      );
      const result = await exportWebM({
        frames: ready.prepared,
        width: ready.width,
        height: ready.height,
        background,
        bitrate,
        fps: inferredFps,
        onProgress: (ratio) => setProgress(ratio),
        signal: controller.signal,
      });
      downloadBlobFile(result.blob, `${ready.baseName}.webm`);
      showNotice(
        `已导出 WebM（${result.width}×${result.height}，${formatSeconds(result.durationMs)}s，${
          result.alphaSupported ? '含 alpha' : `不透明，背景 ${rgbToHex(background)}`
        }）`,
      );
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        showNotice('已取消 WebM 导出');
      } else {
        showNotice(error instanceof Error ? error.message : 'WebM 导出失败');
      }
    } finally {
      abortRef.current = null;
      setBusy('');
      setProgress(0);
    }
  }, [
    ensureExportReady,
    inferredFps,
    showNotice,
    webmBackground,
    webmBitrate,
  ]);

  const exportSvgFile = useCallback(() => {
    const ready = ensureExportReady();
    if (!ready) return;
    setBusy('export-svg');
    try {
      const svgFrames = ready.prepared.map((frame) => ({
        image: frameToPngDataUrl(frame),
        delayMs: frame.delayMs,
        name: frame.name,
      }));
      const svg = buildAnimatedSvg({
        width: ready.width,
        height: ready.height,
        frames: svgFrames,
        loop,
        title: ready.baseName,
        pixelated: svgPixelated,
        background: null,
      });
      downloadBlobFile(
        new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
        `${ready.baseName}.svg`,
      );
      showNotice(
        `已导出透明动画 SVG（${ready.prepared.length} 帧，${ready.width}×${ready.height}，可无损缩放）`,
      );
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'SVG 导出失败');
    } finally {
      setBusy('');
    }
  }, [ensureExportReady, loop, showNotice, svgPixelated]);

  const sendToMaker = useCallback(async () => {
    if (frames.length === 0) {
      showNotice('请先载入或提取序列帧。');
      return;
    }
    setBusy('send-maker');
    try {
      await onSendToMaker({
        frames: frames.map((frame) => cloneFrame(frame)),
        fps: inferredFps,
        loop,
        name: sanitizeFrameName(name) || 'sequence',
      });
      showNotice(`已将 ${frames.length} 帧送入精灵表制作器`);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : '送入制作器失败');
    } finally {
      setBusy('');
    }
  }, [frames, inferredFps, loop, name, onSendToMaker, showNotice]);

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();
    handleSourceFiles(Array.from(event.dataTransfer.files));
  };

  const handlePreviewClick = useCallback(
    (event: ReactMouseEvent<HTMLCanvasElement>) => {
      if (!eyedropper) return;
      const canvas = previewCanvasRef.current;
      const frame = previewFrameRef.current;
      if (!canvas || !frame) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = clampNumber(
        Math.floor(((event.clientX - rect.left) / rect.width) * frame.width),
        0,
        frame.width - 1,
      );
      const py = clampNumber(
        Math.floor(((event.clientY - rect.top) / rect.height) * frame.height),
        0,
        frame.height - 1,
      );
      const pixel = getFramePixel(frame, px, py);
      if (!pixel || pixel[3] === 0) {
        showNotice('该位置完全透明，无法取样背景色。');
        return;
      }
      const hex = rgbToHex([pixel[0], pixel[1], pixel[2]]);
      setKeyColor(hex);
      setEyedropper(false);
      showNotice(`已吸取背景色：${hex}`);
    },
    [eyedropper, showNotice],
  );

  const handlePreviewMove = useCallback(
    (event: ReactMouseEvent<HTMLCanvasElement>) => {
      const canvas = previewCanvasRef.current;
      const frame = previewFrameRef.current;
      if (!canvas || !frame) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = clampNumber(
        Math.floor(((event.clientX - rect.left) / rect.width) * frame.width),
        0,
        frame.width - 1,
      );
      const py = clampNumber(
        Math.floor(((event.clientY - rect.top) / rect.height) * frame.height),
        0,
        frame.height - 1,
      );
      const pixel = getFramePixel(frame, px, py);
      if (pixel) {
        setCursorPixel(
          `${px},${py} · ${rgbToHex([pixel[0], pixel[1], pixel[2]])} · α${pixel[3]}`,
        );
      }
    },
    [],
  );

  const expectedExtractFrames = useMemo(() => {
    const fps = safeNumber(extractFps, 0);
    if (fps <= 0) return 0;
    if (sourceKind === 'video' && videoInfo) {
      const startMs = Math.max(0, safeNumber(extractStart, 0) * 1000);
      const endMs = extractEnd.trim()
        ? safeNumber(extractEnd, videoInfo.durationMs / 1000) * 1000
        : videoInfo.durationMs;
      return Math.max(0, Math.floor(((endMs - startMs) / 1000) * fps + 1e-6));
    }
    const total = sourceKind === 'gif' ? sequenceDurationMs(gifSourceRef.current ?? []) : 0;
    if (total > 0) {
      const startMs = clampNumber(safeNumber(extractStart, 0) * 1000, 0, total);
      const endMs = clampNumber(
        extractEnd.trim() ? safeNumber(extractEnd, 0) * 1000 : total,
        startMs,
        total,
      );
      return Math.max(0, Math.floor(((endMs - startMs) / 1000) * fps + 1e-6));
    }
    return 0;
  }, [extractEnd, extractFps, extractStart, sourceKind, videoInfo]);

  const estimatedExtractBytes = expectedExtractFrames * targetWidth * targetHeight * 4;
  const extractCapped = expectedExtractFrames > Math.min(
    Math.max(1, Math.floor(safeNumber(extractMaxFrames, 120))),
    memoryLimit,
  );
  const currentAnalysisItem = analysis.items[selected];
  const previewBusy = Boolean(busy);
  const selectedDurationLabel =
    selectedFrame !== null ? `${selectedFrame.delayMs.toFixed(1)} ms` : '—';

  return (
    <main
      className="sprite-body studio-body"
      onDrop={handleDrop}
      onDragOver={(event) => event.preventDefault()}
    >
      {busy ? (
        <div className="studio-busy-bar" role="status">
          <span>
            {busy === 'probe'
              ? '读取视频信息…'
              : busy === 'decode-gif'
                ? '解码 GIF…'
                : busy === 'extract'
                  ? `提取视频帧… ${Math.round(progress * 100)}%`
                  : busy === 'load-images'
                    ? `载入图片… ${Math.round(progress * 100)}%`
                    : busy === 'export-png'
                      ? `导出 PNG 序列… ${Math.round(progress * 100)}%`
                      : busy === 'export-gif'
                        ? '编码 GIF…'
                        : busy === 'export-webm'
                          ? `编码 WebM… ${Math.round(progress * 100)}%`
                          : busy === 'export-svg'
                            ? '生成 SVG…'
                            : '处理中…'}
          </span>
          {busy === 'extract' || busy === 'export-webm' ? (
            <button
              type="button"
              className="tiny-button"
              onClick={() => abortRef.current?.abort()}
            >
              取消
            </button>
          ) : null}
          <div className="studio-busy-track">
            <span style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        </div>
      ) : null}

      <aside className="sprite-panel sprite-left">
        <section className="sprite-section">
          <div className="sprite-section-head">
            <h2>视频 / GIF 提取</h2>
            {sourceKind !== 'none' ? (
              <span className="sprite-count">{sourceKind.toUpperCase()}</span>
            ) : null}
          </div>
          <button
            type="button"
            className="sprite-dropzone studio-dropzone"
            onClick={() => videoInputRef.current?.click()}
          >
            <strong>
              {sourceKind === 'video'
                ? `视频：${sourceLabel}`
                : sourceKind === 'gif'
                  ? `GIF：${sourceLabel}`
                  : '选择或拖入视频 / GIF'}
            </strong>
            <span>MP4 / WebM / GIF · 也可拖入 PNG / JPG / WebP / SVG 序列帧</span>
            <em>
              {videoInfo
                ? `${videoInfo.width}×${videoInfo.height} · ${formatSeconds(videoInfo.durationMs)}s`
                : sourceKind === 'gif'
                  ? `原始 ${gifSourceRef.current?.length ?? 0} 帧 · ${formatSeconds(sequenceDurationMs(gifSourceRef.current ?? []))}s`
                  : '点击选择文件'}
            </em>
          </button>
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*,image/gif,.gif,.mp4,.webm,.mov,.m4v"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) handleSourceFiles([file]);
            }}
          />

          <div className="studio-grid-2 studio-mt">
            <StudioField label="起始时间 s" value={extractStart} onChange={setExtractStart} />
            <StudioField
              label="结束时间 s"
              value={extractEnd}
              onChange={setExtractEnd}
              placeholder={videoInfo ? formatSeconds(videoInfo.durationMs) : '视频总时长'}
            />
            <StudioField label="提取帧率 FPS" value={extractFps} onChange={setExtractFps} />
            <StudioField label="最大帧数" value={extractMaxFrames} onChange={setExtractMaxFrames} />
          </div>
          <div className="studio-inline-hint">
            <span>
              预计 <strong>{expectedExtractFrames}</strong> 帧 · 约{' '}
              {formatBytes(estimatedExtractBytes)}（内存上限 {memoryLimit} 帧）
            </span>
            {extractCapped ? <span className="is-warning">将按上限截断</span> : null}
          </div>
          {sourceKind === 'video' ? (
            <button
              type="button"
              className="sprite-button wide primary"
              disabled={previewBusy}
              onClick={() => void extractVideo()}
            >
              一键提取视频帧（{extractFps} FPS）
            </button>
          ) : sourceKind === 'gif' ? (
            <>
              <button
                type="button"
                className="sprite-button wide primary"
                disabled={previewBusy}
                onClick={resampleGif}
              >
                按帧率重采样 GIF（{extractFps} FPS）
              </button>
              <div className="studio-button-row">
                <button
                  type="button"
                  className="sprite-button"
                  disabled={previewBusy}
                  onClick={unifyFrameDelay}
                >
                  统一帧时长
                </button>
                <button
                  type="button"
                  className="sprite-button"
                  disabled={previewBusy || !gifSourceRef.current}
                  onClick={restoreGifSource}
                >
                  恢复原始 GIF
                </button>
              </div>
            </>
          ) : null}

          <div className="studio-divider" />
          <button
            type="button"
            className="sprite-button wide"
            disabled={previewBusy}
            onClick={() => imageInputRef.current?.click()}
          >
            + 添加图片 / SVG 帧（任意分辨率）
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,.png,.jpg,.jpeg,.webp"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              if (files.length > 0) void addImageFiles(files);
            }}
          />
          <p className="sprite-hint">
            视频与 GIF 按时间范围 + 帧率提取；SVG 会按输出分辨率栅格化，图片序列按文件顺序追加。
            GIF 载入后可继续逐帧编辑、裁剪、调色、去重并导出所有格式。
          </p>
        </section>

        <section className="sprite-section">
          <div className="sprite-section-head">
            <h2>作用范围与历史</h2>
            <span className="sprite-count">{frames.length} 帧</span>
          </div>
          <div className="studio-segmented-row">
            <div className="sprite-segmented">
              <button
                type="button"
                className={scope === 'all' ? 'active' : ''}
                onClick={() => setScope('all')}
              >
                全部帧
              </button>
              <button
                type="button"
                className={scope === 'current' ? 'active' : ''}
                onClick={() => setScope('current')}
              >
                当前帧
              </button>
            </div>
            <div className="studio-button-row">
              <button
                type="button"
                className="tiny-button"
                disabled={!historyState.canUndo}
                onClick={undo}
              >
                撤销
              </button>
              <button
                type="button"
                className="tiny-button"
                disabled={!historyState.canRedo}
                onClick={redo}
              >
                重做
              </button>
              <button
                type="button"
                className="tiny-button"
                disabled={!originalFramesRef.current}
                onClick={resetOriginal}
              >
                还原原始帧
              </button>
            </div>
          </div>
        </section>

        <section className="sprite-section">
          <div className="sprite-section-head">
            <h2>抠图 / 色键与半透明</h2>
            <button type="button" className="tiny-button" onClick={autoDetectBackground}>
              自动检测背景
            </button>
          </div>
          <div className="studio-color-row">
            <label className="studio-color-field">
              <span>背景色</span>
              <input
                type="color"
                value={parseColorInput(keyColor) ? rgbToHex(parseColorInput(keyColor)!) : '#00ff00'}
                onChange={(event) => setKeyColor(event.target.value)}
              />
              <input
                className="studio-color-text"
                value={keyColor}
                onChange={(event) => setKeyColor(event.target.value)}
              />
            </label>
            <button
              type="button"
              className={`sprite-button${eyedropper ? ' primary' : ''}`}
              onClick={() => setEyedropper((value) => !value)}
              title="点击后从预览画布吸取背景色"
            >
              {eyedropper ? '点击画面取色…' : '吸管取色'}
            </button>
          </div>
          <div className="studio-grid-2">
            <StudioField label="容差（0-255）" value={keyTolerance} onChange={setKeyTolerance} />
            <StudioField label="羽化（0-255）" value={keySoftness} onChange={setKeySoftness} />
            <StudioField label="溢色抑制（0-1）" value={keySpill} onChange={setKeySpill} />
          </div>
          <div className="studio-button-row">
            <button type="button" className="sprite-button" onClick={applyKeyMatte}>
              应用色键抠图
            </button>
            <button type="button" className="sprite-button" onClick={applyKeyToCurrent}>
              仅抠当前帧
            </button>
          </div>
          <p className="sprite-hint">
            色键按 RGB 距离移除背景，羽化在阈值边缘平滑衰减 alpha；半透明特效（光晕/烟雾/阴影）默认保留渐变，不强制二值化。
          </p>
          <div className="studio-divider" />
          <div className="studio-grid-2">
            <label className="sprite-field">
              <span>透明处理模式</span>
              <select
                value={alphaMode ?? 'preserve'}
                onChange={(event) => {
                  const next =
                    event.target.value === 'binary'
                      ? 'binary'
                      : event.target.value === 'boost'
                        ? 'boost'
                        : 'preserve';
                  setAlphaMode(next);
                  if (next === 'boost' && safeNumber(alphaGain, 1) <= 1.05) {
                    setAlphaGain('1.5');
                  }
                }}
              >
                <option value="preserve">保留半透明渐变</option>
                <option value="boost">增强半透明</option>
                <option value="binary">二值化（GIF 兼容）</option>
              </select>
            </label>
            <StudioField label="低 Alpha 裁切" value={alphaLowCutoff} onChange={setAlphaLowCutoff} />
            {alphaMode === 'binary' ? (
              <StudioField label="二值阈值" value={alphaThreshold} onChange={setAlphaThreshold} />
            ) : (
              <StudioField label="透明增益倍率" value={alphaGain} onChange={setAlphaGain} />
            )}
          </div>
          <button type="button" className="sprite-button wide" onClick={applyAlphaTool}>
            应用透明处理
          </button>
        </section>

        <section className="sprite-section">
          <h2>批量改图</h2>
          <div className="studio-grid-2">
            <StudioField label="目标宽度 px" value={outWidth} onChange={setOutWidth} />
            <StudioField label="目标高度 px" value={outHeight} onChange={setOutHeight} />
            <label className="sprite-field">
              <span>缩放模式</span>
              <select
                value={fitMode}
                onChange={(event) =>
                  setFitMode(
                    event.target.value === 'stretch'
                      ? 'stretch'
                      : event.target.value === 'cover'
                        ? 'cover'
                        : 'contain',
                  )
                }
              >
                <option value="contain">等比完整（透明留边）</option>
                <option value="cover">等比铺满（居中裁切）</option>
                <option value="stretch">拉伸到目标尺寸</option>
              </select>
            </label>
            <label className="sprite-field">
              <span>重采样</span>
              <select
                value={resampleMode}
                onChange={(event) =>
                  setResampleMode(event.target.value === 'nearest' ? 'nearest' : 'bilinear')
                }
              >
                <option value="bilinear">双线性（预乘 alpha，适合视频）</option>
                <option value="nearest">最近邻（像素风）</option>
              </select>
            </label>
          </div>
          <button type="button" className="sprite-button wide" onClick={applyResizeTool}>
            将{frames.length > 0 ? scope === 'all' ? '全部帧' : '当前帧' : '序列'}缩放到 {outWidth || '?'}×{outHeight || '?'}
          </button>

          <div className="studio-divider" />
          <div className="studio-grid-2">
            <StudioField label="透明边阈值" value={trimThreshold} onChange={setTrimThreshold} />
            <StudioField label="裁剪外扩 px" value={trimPadding} onChange={setTrimPadding} />
          </div>
          <div className="studio-button-row">
            <button type="button" className="sprite-button" onClick={() => applyTrimTool('common')}>
              公共边界裁透明边
            </button>
            <button type="button" className="sprite-button" onClick={() => applyTrimTool('each')}>
              逐帧裁透明边
            </button>
          </div>

          <div className="studio-divider" />
          <div className="studio-grid-2">
            <StudioField label="亮度 -100..100" value={brightness} onChange={setBrightness} />
            <StudioField label="对比度 -100..100" value={contrast} onChange={setContrast} />
            <StudioField label="饱和度 -100..100" value={saturation} onChange={setSaturation} />
          </div>
          <button type="button" className="sprite-button wide" onClick={applyColorTool}>
            应用调色
          </button>

          <div className="studio-button-row">
            <button type="button" className="sprite-button" onClick={() => applyFlip('horizontal')}>
              水平翻转
            </button>
            <button type="button" className="sprite-button" onClick={() => applyFlip('vertical')}>
              垂直翻转
            </button>
            <button type="button" className="sprite-button" onClick={() => applyRotate(1)}>
              顺时针 90°
            </button>
            <button type="button" className="sprite-button" onClick={() => applyRotate(-1)}>
              逆时针 90°
            </button>
          </div>

          <div className="studio-grid-2 studio-mt">
            <StudioField label="偏移 X px" value={nudgeX} onChange={setNudgeX} />
            <StudioField label="偏移 Y px" value={nudgeY} onChange={setNudgeY} />
          </div>
          <div className="studio-button-row">
            <label className="sprite-check">
              <input
                type="checkbox"
                checked={nudgeWrap}
                onChange={(event) => setNudgeWrap(event.target.checked)}
              />
              <span>循环环绕</span>
            </label>
            <button type="button" className="sprite-button" onClick={applyNudge}>
              应用偏移
            </button>
          </div>
          {frames.length > 0 ? (
            <p className="sprite-hint">
              当前序列 {frames.length} 帧 · 总时长 {formatSeconds(durationMs)}s · 推断 {inferredFps} FPS
              {selectedDurationLabel !== '—' ? ` · 当前帧 ${selectedDurationLabel}` : ''}
            </p>
          ) : null}
        </section>
      </aside>

      <section className="sprite-stage studio-stage">
        {frames.length === 0 && sourceKind !== 'video' ? (
          <div className="studio-empty">
            <strong>视频 → 透明序列帧工坊</strong>
            <span>拖入 MP4 / WebM / GIF / SVG / PNG，支持任意分辨率透明导出</span>
            <div className="studio-feature-chips">
              <span>视频抽帧</span>
              <span>GIF 二次编辑</span>
              <span>一键去重</span>
              <span>色键抠图 / 半透明保留</span>
              <span>跳变帧定位</span>
              <span>PNG / GIF / WebM / SVG</span>
            </div>
            <button
              type="button"
              className="sprite-button primary"
              onClick={() => videoInputRef.current?.click()}
            >
              选择视频 / GIF 文件
            </button>
          </div>
        ) : frames.length === 0 ? (
          <div className="studio-empty">
            <strong>视频已就绪</strong>
            <span>设置起始/结束时间与帧率，然后点击左侧「一键提取视频帧」</span>
          </div>
        ) : (
          <>
            <div className="studio-stage-head">
              <div>
                <strong>
                  {playing ? `播放中 · 第 ${(playIndex % frames.length) + 1} 帧` : `第 ${selected + 1} / ${frames.length} 帧`}
                </strong>
                <span>
                  {displayedFrame?.width}×{displayedFrame?.height} · {displayedFrame?.delayMs.toFixed(1)}ms
                  {displayedFrame ? ` · ${(1000 / Math.max(1, displayedFrame.delayMs)).toFixed(1)} FPS` : ''}
                  {currentAnalysisItem?.diffFromPrevious !== null &&
                  currentAnalysisItem?.diffFromPrevious !== undefined
                    ? ` · 与上帧差异 ${(currentAnalysisItem.diffFromPrevious * 100).toFixed(1)}%`
                    : ''}
                </span>
              </div>
              <div className="studio-stage-tools">
                <button
                  type="button"
                  className={`tiny-button${playing ? ' active' : ''}`}
                  onClick={() => {
                    if (playing) {
                      stopPlaying();
                    } else {
                      setPlaying(true);
                      setPlayIndex(selected);
                    }
                  }}
                >
                  {playing ? '暂停' : '播放预览'}
                </button>
                <label className="sprite-check">
                  <input
                    type="checkbox"
                    checked={loop}
                    onChange={(event) => setLoop(event.target.checked)}
                  />
                  <span>循环</span>
                </label>
                <label className="sprite-check">
                  <input
                    type="checkbox"
                    checked={showOnion}
                    onChange={(event) => setShowOnion(event.target.checked)}
                  />
                  <span>洋葱皮</span>
                </label>
                <label className="sprite-fps">
                  <span>缩放</span>
                  <select
                    value={previewZoom}
                    onChange={(event) => setPreviewZoom(event.target.value)}
                  >
                    <option value="auto">适应</option>
                    <option value="1">1×</option>
                    <option value="2">2×</option>
                    <option value="3">3×</option>
                    <option value="4">4×</option>
                    <option value="6">6×</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="sprite-preview-wrap studio-preview-wrap">
              <canvas
                ref={previewCanvasRef}
                className={`sprite-preview-canvas${eyedropper ? ' is-eyedropper' : ''}`}
                onClick={handlePreviewClick}
                onMouseMove={handlePreviewMove}
                onMouseLeave={() => setCursorPixel('')}
              />
            </div>
            <div className="studio-stage-meta">
              <span>{cursorPixel || '悬停查看像素颜色 / alpha'}</span>
              {currentAnalysisItem?.duplicate ? (
                <span className="studio-badge duplicate">
                  重复帧{currentAnalysisItem.duplicateOf !== null ? `（同第 ${currentAnalysisItem.duplicateOf + 1} 帧）` : ''}
                </span>
              ) : null}
              {currentAnalysisItem?.jump ? <span className="studio-badge jump">跳变帧</span> : null}
              {currentAnalysisItem?.flicker ? <span className="studio-badge flicker">单帧闪回</span> : null}
            </div>

            <div className="studio-timeline-wrap">
              <div className="studio-timeline-head">
                <span>
                  时间线 · {frames.length} 帧 · {formatSeconds(durationMs)}s · {inferredFps} FPS
                </span>
                <div className="studio-button-row">
                  <button
                    type="button"
                    className="tiny-button"
                    onClick={() => locateAnomaly(-1, ['duplicate', 'jump', 'flicker'])}
                  >
                    ‹ 上一个异常
                  </button>
                  <button
                    type="button"
                    className="tiny-button"
                    onClick={() => locateAnomaly(1, ['duplicate', 'jump', 'flicker'])}
                  >
                    下一个异常 ›
                  </button>
                </div>
              </div>
              <div className="studio-timeline" role="listbox" aria-label="序列帧时间线">
                {frames.map((frame, index) => {
                  const item = analysis.items[index];
                  const flags: string[] = [];
                  if (item?.duplicate) flags.push('重复');
                  if (item?.jump) flags.push('跳变');
                  if (item?.flicker) flags.push('闪回');
                  return (
                    <button
                      type="button"
                      key={frame.id}
                      ref={(element) => {
                        if (element) timelineRefs.current.set(index, element);
                        else timelineRefs.current.delete(index);
                      }}
                      className={`studio-timeline-item${index === selected ? ' active' : ''}${
                        playing && index === playIndex % frames.length ? ' playing' : ''
                      }${flags.length > 0 ? ' flagged' : ''}`}
                      role="option"
                      aria-selected={index === selected}
                      onClick={() => selectFrame(index)}
                      title={`${frame.name} · ${frame.width}×${frame.height} · ${frame.delayMs.toFixed(1)}ms${
                        flags.length ? ` · ${flags.join('/')}` : ''
                      }`}
                    >
                      <img src={thumbnails[index]} alt={frame.name} draggable={false} />
                      <span className="studio-timeline-index">{index + 1}</span>
                      <span className="studio-timeline-delay">{frame.delayMs.toFixed(0)}ms</span>
                      {flags.length > 0 ? (
                        <span className={`studio-timeline-flag ${flags[0] === '重复' ? 'duplicate' : flags[0] === '跳变' ? 'jump' : 'flicker'}`}>
                          {flags[0]}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </section>

      <aside className="sprite-panel sprite-right">
        <section className="sprite-section">
          <div className="sprite-section-head">
            <h2>逐帧精修</h2>
            {selectedFrame ? (
              <span className="sprite-count">第 {selected + 1} 帧</span>
            ) : null}
          </div>
          {selectedFrame ? (
            <>
              <div className="studio-grid-2">
                <label className="sprite-field">
                  <span>帧名称</span>
                  <input
                    value={selectedFrame.name}
                    onChange={(event) => updateSelectedFrame({ name: event.target.value })}
                  />
                </label>
                <label className="sprite-field">
                  <span>帧时长 ms</span>
                  <input
                    type="number"
                    min={1}
                    step={10}
                    value={Math.round(selectedFrame.delayMs * 10) / 10}
                    onChange={(event) =>
                      updateSelectedFrame({
                        delayMs: Math.max(1, safeNumber(event.target.value, selectedFrame.delayMs)),
                      })
                    }
                  />
                </label>
              </div>
              <p className="sprite-hint">
                {selectedFrame.width}×{selectedFrame.height} px · alpha 边界：
                {(() => {
                  const bounds = computeAlphaBounds(selectedFrame);
                  return bounds.empty
                    ? '全透明'
                    : `x${bounds.x} y${bounds.y} ${bounds.w}×${bounds.h}`;
                })()}
              </p>
              <div className="studio-button-row">
                <button
                  type="button"
                  className="sprite-button"
                  disabled={selected <= 0}
                  onClick={() => moveSelected(-1)}
                >
                  ← 前移
                </button>
                <button
                  type="button"
                  className="sprite-button"
                  disabled={selected >= frames.length - 1}
                  onClick={() => moveSelected(1)}
                >
                  后移 →
                </button>
                <button type="button" className="sprite-button" onClick={duplicateSelected}>
                  复制帧
                </button>
                <button type="button" className="sprite-button danger" onClick={deleteSelected}>
                  删除帧
                </button>
                <button type="button" className="sprite-button" onClick={trimSelected}>
                  裁剪透明边
                </button>
              </div>
              <p className="sprite-hint">
                逐帧精修：修改名称/时长、排序、复制删除、裁剪透明边；抠图/透明/调色/翻转可在左侧选择作用范围「当前帧」单独应用。
              </p>
            </>
          ) : (
            <p className="sprite-hint">载入或提取序列帧后，可在此逐帧精修。</p>
          )}
        </section>

        <section className="sprite-section">
          <div className="sprite-section-head">
            <h2>异常帧检测</h2>
            <span className={`sprite-count${analysis.flaggedIndices.length > 0 ? ' is-error' : ''}`}>
              {analysis.flaggedIndices.length} 异常
            </span>
          </div>
          <div className="studio-analysis-grid">
            <div>
              <strong>{analysis.duplicateIndices.length}</strong>
              <span>重复帧</span>
            </div>
            <div>
              <strong>{analysis.jumpIndices.length}</strong>
              <span>跳变帧</span>
            </div>
            <div>
              <strong>{analysis.flickerIndices.length}</strong>
              <span>闪回帧</span>
            </div>
          </div>
          <div className="studio-grid-2">
            <StudioField
              label="相似阈值 %"
              value={dupThresholdPercent}
              onChange={setDupThresholdPercent}
            />
            <StudioField
              label="跳变阈值 %"
              value={jumpThresholdPercent}
              onChange={setJumpThresholdPercent}
            />
          </div>
          <div className="studio-button-row">
            <button
              type="button"
              className="sprite-button"
              onClick={() => locateAnomaly(-1, ['duplicate'])}
            >
              ‹ 重复帧
            </button>
            <button
              type="button"
              className="sprite-button"
              onClick={() => locateAnomaly(1, ['duplicate'])}
            >
              重复帧 ›
            </button>
            <button
              type="button"
              className="sprite-button"
              onClick={() => locateAnomaly(-1, ['jump'])}
            >
              ‹ 跳变帧
            </button>
            <button
              type="button"
              className="sprite-button"
              onClick={() => locateAnomaly(1, ['jump'])}
            >
              跳变帧 ›
            </button>
            <button
              type="button"
              className="sprite-button"
              onClick={() => locateAnomaly(-1, ['flicker'])}
            >
              ‹ 闪回帧
            </button>
            <button
              type="button"
              className="sprite-button"
              onClick={() => locateAnomaly(1, ['flicker'])}
            >
              闪回帧 ›
            </button>
          </div>
          <div className="studio-divider" />
          <div className="studio-segmented-row">
            <div className="sprite-segmented">
              <button
                type="button"
                className={dedupeMode === 'adjacent' ? 'active' : ''}
                onClick={() => setDedupeMode('adjacent')}
              >
                连续重复
              </button>
              <button
                type="button"
                className={dedupeMode === 'all' ? 'active' : ''}
                onClick={() => setDedupeMode('all')}
              >
                全局重复
              </button>
            </div>
            <label className="sprite-check">
              <input
                type="checkbox"
                checked={dedupeMerge}
                onChange={(event) => setDedupeMerge(event.target.checked)}
              />
              <span>合并时长</span>
            </label>
          </div>
          <button
            type="button"
            className="sprite-button wide primary"
            disabled={frames.length <= 1}
            onClick={runDedupe}
          >
            一键去重（按当前相似阈值）
          </button>
          <p className="sprite-hint">
            重复帧：与前一帧差异低于相似阈值，或与更早帧完全一致；跳变帧：与前一帧差异大于跳变阈值；闪回帧：与两帧前相似但与前一帧差异明显。
          </p>
        </section>

        <section className="sprite-section">
          <div className="sprite-section-head">
            <h2>导出</h2>
            <span className="sprite-count">
              {exportFrames.length} 帧 · {exportDurationMs > 0 ? `${formatSeconds(exportDurationMs)}s` : '—'}
            </span>
          </div>
          <div className="studio-grid-2">
            <StudioField label="输出宽度 px" value={outWidth} onChange={setOutWidth} />
            <StudioField label="输出高度 px" value={outHeight} onChange={setOutHeight} />
            <label className="sprite-field">
              <span>导出缩放模式</span>
              <select
                value={fitMode}
                onChange={(event) =>
                  setFitMode(
                    event.target.value === 'stretch'
                      ? 'stretch'
                      : event.target.value === 'cover'
                        ? 'cover'
                        : 'contain',
                  )
                }
              >
                <option value="contain">等比完整（透明留边）</option>
                <option value="cover">等比铺满（居中裁切）</option>
                <option value="stretch">拉伸到目标尺寸</option>
              </select>
            </label>
            <label className="sprite-field">
              <span>导出重采样</span>
              <select
                value={resampleMode}
                onChange={(event) =>
                  setResampleMode(event.target.value === 'nearest' ? 'nearest' : 'bilinear')
                }
              >
                <option value="bilinear">双线性（预乘 alpha）</option>
                <option value="nearest">最近邻（像素风）</option>
              </select>
            </label>
          </div>
          <label className="sprite-field">
            <span>序列 / 导出名称</span>
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <p className="sprite-hint">
            输出 {targetWidth}×{targetHeight} px · 任意分辨率等比缩放；所有帧以输出尺寸导出并保留 RGBA alpha。
          </p>

          <div className="studio-export-group">
            <div className="studio-export-head">
              <strong>PNG 透明序列 + 图集</strong>
              <label className="sprite-check">
                <input
                  type="checkbox"
                  checked={includeAtlas}
                  onChange={(event) => setIncludeAtlas(event.target.checked)}
                />
                <span>附带图集</span>
              </label>
            </div>
            {includeAtlas ? (
              <div className="studio-inline-row">
                <span>图集列数（≤8 帧）</span>
                <input
                  className="studio-small-input"
                  value={atlasColumns}
                  onChange={(event) => setAtlasColumns(event.target.value)}
                />
              </div>
            ) : null}
            <button
              type="button"
              className="sprite-button wide primary"
              disabled={previewBusy || frames.length === 0}
              onClick={() => void exportPngSequence()}
            >
              导出透明 PNG 序列 ZIP
            </button>
          </div>

          <div className="studio-export-group">
            <div className="studio-export-head">
              <strong>GIF</strong>
              <label className="sprite-check">
                <input
                  type="checkbox"
                  checked={gifTransparent}
                  onChange={(event) => setGifTransparent(event.target.checked)}
                />
                <span>透明（1-bit）</span>
              </label>
            </div>
            <div className="studio-grid-2">
              {!gifTransparent ? (
                <label className="sprite-field">
                  <span>背景色</span>
                  <input
                    type="color"
                    value={
                      parseColorInput(gifMatte)
                        ? rgbToHex(parseColorInput(gifMatte)!)
                        : '#000000'
                    }
                    onChange={(event) => setGifMatte(event.target.value)}
                  />
                </label>
              ) : (
                <StudioField
                  label="Alpha 阈值"
                  value={gifAlphaThreshold}
                  onChange={setGifAlphaThreshold}
                />
              )}
              <StudioField label="最大颜色数" value={gifColors} onChange={setGifColors} />
            </div>
            <div className="studio-button-row">
              <label className="sprite-check">
                <input
                  type="checkbox"
                  checked={gifDither}
                  onChange={(event) => setGifDither(event.target.checked)}
                />
                <span>Floyd-Steinberg 抖动</span>
              </label>
            </div>
            <button
              type="button"
              className="sprite-button wide"
              disabled={previewBusy || frames.length === 0}
              onClick={exportGifFile}
            >
              导出 GIF
            </button>
            <p className="sprite-hint">
              GIF 仅支持 1-bit 透明（无半透明 alpha）；需要保留半透明特效请导出 PNG / SVG，或合成到背景色。
            </p>
          </div>

          <div className="studio-export-group">
            <div className="studio-export-head">
              <strong>WebM 视频</strong>
              <span className="sprite-count">VP8/VP9</span>
            </div>
            <div className="studio-grid-2">
              <label className="sprite-field">
                <span>视频背景色（不透明）</span>
                <input
                  type="color"
                  value={
                    parseColorInput(webmBackground)
                      ? rgbToHex(parseColorInput(webmBackground)!)
                      : '#000000'
                  }
                  onChange={(event) => setWebmBackground(event.target.value)}
                />
              </label>
              <StudioField label="码率 bit/s" value={webmBitrate} onChange={setWebmBitrate} />
            </div>
            <button
              type="button"
              className="sprite-button wide"
              disabled={previewBusy || frames.length === 0}
              onClick={() => void exportWebMFile()}
            >
              导出 WebM
            </button>
            <p className="sprite-hint">
              浏览器 WebCodecs 的 VP8/VP9 编码不输出 alpha 通道，WebM 会铺底所选背景色；半透明素材请用 PNG 序列或 SVG。
            </p>
          </div>

          <div className="studio-export-group">
            <div className="studio-export-head">
              <strong>SVG 透明动画</strong>
              <label className="sprite-check">
                <input
                  type="checkbox"
                  checked={svgPixelated}
                  onChange={(event) => setSvgPixelated(event.target.checked)}
                />
                <span>像素清晰</span>
              </label>
            </div>
            <button
              type="button"
              className="sprite-button wide"
              disabled={previewBusy || frames.length === 0}
              onClick={exportSvgFile}
            >
              导出透明动画 SVG
            </button>
            <p className="sprite-hint">
              内嵌透明 PNG 帧并通过 SMIL 动画按每帧时长播放；矢量 viewBox 支持任意缩放，完整保留半透明通道。
            </p>
          </div>

          <button
            type="button"
            className="sprite-button wide primary"
            disabled={previewBusy || frames.length === 0}
            onClick={() => void sendToMaker()}
          >
            送入精灵表制作器（打包 / 保存到项目）
          </button>
        </section>
      </aside>
    </main>
  );
}

function StudioField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: Dispatch<SetStateAction<string>>;
  placeholder?: string;
}) {
  return (
    <label className="sprite-field">
      <span>{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
