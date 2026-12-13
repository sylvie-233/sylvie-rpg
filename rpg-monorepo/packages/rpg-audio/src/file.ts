import type { AudioAssetManifest, AudioFileAsset } from './types';

const MIN_GAIN = 0.0001;
const MAX_GAIN = 4;

function safeGain(value: number | undefined): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.max(MIN_GAIN, Math.min(MAX_GAIN, value ?? 1));
}

export function collectBgmPreloadAssets(
  manifest: AudioAssetManifest,
  names: string[],
): AudioFileAsset[] {
  const seen = new Set<string>();
  const result: AudioFileAsset[] = [];
  for (const name of names) {
    const asset = manifest.bgm?.[name];
    if (!asset?.url || seen.has(asset.url)) {
      continue;
    }
    seen.add(asset.url);
    result.push(asset);
  }
  return result;
}

/** 按 URL 缓存解码后的 AudioBuffer，重复播放不重复下载 */
export class AudioBufferStore {
  private readonly cache = new Map<string, Promise<AudioBuffer | null>>();
  private readonly fetchImpl: typeof fetch | null;

  constructor(
    private readonly context: AudioContext,
    fetchImpl?: typeof fetch,
  ) {
    this.fetchImpl =
      fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  }

  load(asset: AudioFileAsset): Promise<AudioBuffer | null> {
    if (!asset.url) {
      return Promise.resolve(null);
    }
    const cached = this.cache.get(asset.url);
    if (cached) {
      return cached;
    }
    const promise = this.fetchBuffer(asset.url);
    this.cache.set(asset.url, promise);
    return promise;
  }

  private async fetchBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.fetchImpl) {
      return null;
    }
    try {
      const response = await this.fetchImpl(url);
      if (!response.ok) {
        console.warn(`[audio] 音频加载失败：${url}（${response.status}）`);
        return null;
      }
      const data = await response.arrayBuffer();
      return await this.context.decodeAudioData(data);
    } catch (error) {
      console.warn(`[audio] 音频解码失败：${url}`, error);
      return null;
    }
  }
}

/** 循环播放文件 BGM，支持淡入淡出；与程序化 BGM 共用 bgm 分组 */
export class BufferedMusicPlayer {
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private trackId: string | null = null;

  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
  ) {}

  get playing(): boolean {
    return this.source !== null;
  }

  get currentId(): string | null {
    return this.trackId;
  }

  start(trackId: string, buffer: AudioBuffer, volume: number, fadeMs = 600): void {
    this.stop(0);
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    gain.connect(this.destination);
    const now = this.context.currentTime;
    const target = safeGain(volume);
    gain.gain.setValueAtTime(MIN_GAIN, now);
    gain.gain.exponentialRampToValueAtTime(target, now + Math.max(0.02, fadeMs / 1000));
    source.start(now);
    this.source = source;
    this.gain = gain;
    this.trackId = trackId;
  }

  stop(fadeMs = 300): void {
    const source = this.source;
    const gain = this.gain;
    this.source = null;
    this.gain = null;
    this.trackId = null;
    if (!source || !gain) {
      return;
    }
    if (fadeMs <= 0) {
      try {
        source.stop();
      } catch {
        // 已停止的 source 再次 stop 会抛错，忽略即可
      }
      source.disconnect();
      gain.disconnect();
      return;
    }
    const now = this.context.currentTime;
    const end = now + fadeMs / 1000;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(MIN_GAIN, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(MIN_GAIN, end);
      source.stop(end + 0.05);
    } catch {
      // 快速切换时 source 可能已经停止
    }
    setTimeout(() => {
      source.disconnect();
      gain.disconnect();
    }, fadeMs + 150);
  }
}
