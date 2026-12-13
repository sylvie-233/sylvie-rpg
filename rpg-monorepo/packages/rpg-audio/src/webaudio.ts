import { AudioBufferStore, BufferedMusicPlayer, collectBgmPreloadAssets } from './file';
import { BGM_DEFS, SynthMusicPlayer } from './music';
import { DEFAULT_AUDIO_SETTINGS, normalizeAudioSettings } from './mixer';
import { SFX_DEFS } from './sfx';
import type {
  AudioAssetManifest,
  AudioDebugState,
  AudioFileAsset,
  AudioService,
  AudioSettings,
} from './types';

export interface WebAudioManagerOptions {
  settings?: AudioSettings;
  /** 可选的外部音频文件；未提供的曲目/音效继续使用程序化合成 */
  assets?: AudioAssetManifest;
  contextFactory?: () => AudioContext;
  fetchImpl?: typeof fetch;
}

/** WebAudio 后端：优先播放音频文件，缺失时回退到程序化音效与循环 BGM */
export class WebAudioManager implements AudioService {
  private readonly context: AudioContext;
  private readonly masterGain: GainNode;
  private readonly bgmGain: GainNode;
  private readonly sfxGain: GainNode;
  private readonly voiceGain: GainNode;
  private readonly music: SynthMusicPlayer;
  private readonly fileMusic: BufferedMusicPlayer;
  private readonly buffers: AudioBufferStore;
  private readonly assets: AudioAssetManifest;
  private settings: AudioSettings;
  private currentBgm: string | null = null;
  private pendingBgm: string | null = null;
  private loadingBgm: string | null = null;
  private preloadedSfx = false;
  private disposed = false;

  constructor(options: WebAudioManagerOptions = {}) {
    this.context = options.contextFactory
      ? options.contextFactory()
      : new AudioContext();
    this.settings = normalizeAudioSettings(
      options.settings ?? DEFAULT_AUDIO_SETTINGS,
    );
    this.assets = options.assets ?? {};
    this.masterGain = this.context.createGain();
    this.bgmGain = this.context.createGain();
    this.sfxGain = this.context.createGain();
    this.voiceGain = this.context.createGain();
    this.masterGain.connect(this.context.destination);
    this.bgmGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.voiceGain.connect(this.masterGain);
    this.music = new SynthMusicPlayer(this.context, this.bgmGain);
    this.fileMusic = new BufferedMusicPlayer(this.context, this.bgmGain);
    this.buffers = new AudioBufferStore(this.context, options.fetchImpl);
    this.applySettings(0);
  }

  unlock(): void {
    if (this.disposed) {
      return;
    }
    if (this.context.state === 'running') {
      this.preloadSfx();
      this.playPendingBgm();
      return;
    }
    void this.context
      .resume()
      .then(() => {
        this.preloadSfx();
        this.playPendingBgm();
      })
      .catch(() => undefined);
  }

  setSettings(settings: AudioSettings): void {
    if (this.disposed) {
      return;
    }
    this.settings = normalizeAudioSettings(settings);
    this.applySettings(0.05);
  }

  playSfx(name: string): void {
    if (this.disposed) {
      return;
    }
    const fileAsset = this.assets.sfx?.[name];
    if (fileAsset?.url) {
      if (this.context.state !== 'running') {
        void this.context
          .resume()
          .then(() => this.playFileSfx(name, fileAsset))
          .catch(() => undefined);
        return;
      }
      void this.playFileSfx(name, fileAsset);
      return;
    }
    const definition = SFX_DEFS[name];
    if (!definition) {
      return;
    }
    if (this.context.state !== 'running') {
      void this.context
        .resume()
        .then(() => {
          definition(this.context, this.sfxGain, this.context.currentTime + 0.01);
        })
        .catch(() => undefined);
      return;
    }
    definition(this.context, this.sfxGain, this.context.currentTime + 0.01);
  }

  playBgm(name: string): void {
    if (this.disposed) {
      return;
    }
    const fileAsset = this.assets.bgm?.[name];
    const hasFile = Boolean(fileAsset?.url);
    const def = BGM_DEFS[name];
    if (!hasFile && !def) {
      return;
    }
    if (
      this.currentBgm === name &&
      (this.music.playing ||
        this.fileMusic.playing ||
        this.pendingBgm === name ||
        this.loadingBgm === name)
    ) {
      return;
    }
    this.music.stop(300);
    this.fileMusic.stop(300);
    this.currentBgm = name;
    this.pendingBgm = null;
    this.loadingBgm = null;
    if (this.context.state !== 'running') {
      this.pendingBgm = name;
      return;
    }
    this.preloadSfx();
    if (hasFile && fileAsset) {
      void this.startFileBgm(name, fileAsset);
      return;
    }
    if (def) {
      this.music.start(def);
    }
  }

  stopBgm(fadeMs = 300): void {
    this.currentBgm = null;
    this.pendingBgm = null;
    this.loadingBgm = null;
    this.music.stop(fadeMs);
    this.fileMusic.stop(fadeMs);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.music.stop(0);
    this.fileMusic.stop(0);
    void this.context.close().catch(() => undefined);
  }

  getDebugState(): AudioDebugState {
    return {
      backend: 'webaudio',
      contextState: this.context.state,
      currentBgm: this.currentBgm,
      pendingBgm: this.pendingBgm,
      loadingBgm: this.loadingBgm,
      fileBgm: this.fileMusic.playing,
      synthBgm: this.music.playing,
    };
  }

  private async startFileBgm(name: string, asset: AudioFileAsset): Promise<void> {
    this.loadingBgm = name;
    const buffer = await this.buffers.load(asset);
    if (this.disposed || this.currentBgm !== name) {
      if (this.loadingBgm === name) {
        this.loadingBgm = null;
      }
      return;
    }
    this.loadingBgm = null;
    if (buffer) {
      this.fileMusic.start(name, buffer, asset.volume ?? 1);
      return;
    }
    // 文件不可用时回退到程序化 BGM，避免切图后突然静音
    const fallback = BGM_DEFS[name] ?? BGM_DEFS.field;
    if (fallback) {
      this.music.start(fallback);
    }
  }

  private async playFileSfx(name: string, asset: AudioFileAsset): Promise<void> {
    const buffer = await this.buffers.load(asset);
    if (this.disposed) {
      return;
    }
    if (buffer) {
      const source = this.context.createBufferSource();
      const gain = this.context.createGain();
      source.buffer = buffer;
      const volume = Math.max(0.0001, Math.min(4, asset.volume ?? 1));
      gain.gain.value = volume;
      source.connect(gain);
      gain.connect(this.sfxGain);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };
      source.start();
      return;
    }
    const definition = SFX_DEFS[name];
    if (definition) {
      definition(this.context, this.sfxGain, this.context.currentTime + 0.01);
    }
  }

  preloadBgm(names: string[]): void {
    if (this.disposed) {
      return;
    }
    for (const asset of collectBgmPreloadAssets(this.assets, names)) {
      void this.buffers.load(asset);
    }
  }

  private preloadSfx(): void {
    if (this.preloadedSfx) {
      return;
    }
    this.preloadedSfx = true;
    for (const asset of Object.values(this.assets.sfx ?? {})) {
      if (asset.url) {
        void this.buffers.load(asset);
      }
    }
  }

  private applySettings(timeConstant: number): void {
    const now = this.context.currentTime;
    const set = (node: GainNode, value: number): void => {
      if (timeConstant <= 0) {
        node.gain.value = value;
      } else {
        node.gain.setTargetAtTime(value, now, timeConstant);
      }
    };
    set(this.masterGain, this.settings.muted ? 0 : this.settings.masterVolume);
    set(this.bgmGain, this.settings.bgmVolume);
    set(this.sfxGain, this.settings.sfxVolume);
    set(this.voiceGain, this.settings.voiceVolume);
  }

  private playPendingBgm(): void {
    const name = this.pendingBgm;
    this.pendingBgm = null;
    if (!name) {
      return;
    }
    const fileAsset = this.assets.bgm?.[name];
    if (fileAsset?.url) {
      void this.startFileBgm(name, fileAsset);
      return;
    }
    const def = BGM_DEFS[name];
    if (def) {
      this.music.start(def);
    }
  }
}
