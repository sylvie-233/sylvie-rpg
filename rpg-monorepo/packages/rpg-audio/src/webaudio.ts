import { BGM_DEFS, SynthMusicPlayer } from './music';
import { DEFAULT_AUDIO_SETTINGS, normalizeAudioSettings } from './mixer';
import { SFX_DEFS } from './sfx';
import type { AudioService, AudioSettings } from './types';

export interface WebAudioManagerOptions {
  settings?: AudioSettings;
  contextFactory?: () => AudioContext;
}

/** WebAudio 后端：现场合成音效与循环 BGM */
export class WebAudioManager implements AudioService {
  private readonly context: AudioContext;
  private readonly masterGain: GainNode;
  private readonly bgmGain: GainNode;
  private readonly sfxGain: GainNode;
  private readonly voiceGain: GainNode;
  private readonly music: SynthMusicPlayer;
  private settings: AudioSettings;
  private currentBgm: string | null = null;
  private pendingBgm: string | null = null;
  private disposed = false;

  constructor(options: WebAudioManagerOptions = {}) {
    this.context = options.contextFactory
      ? options.contextFactory()
      : new AudioContext();
    this.settings = normalizeAudioSettings(
      options.settings ?? DEFAULT_AUDIO_SETTINGS,
    );
    this.masterGain = this.context.createGain();
    this.bgmGain = this.context.createGain();
    this.sfxGain = this.context.createGain();
    this.voiceGain = this.context.createGain();
    this.masterGain.connect(this.context.destination);
    this.bgmGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.voiceGain.connect(this.masterGain);
    this.music = new SynthMusicPlayer(this.context, this.bgmGain);
    this.applySettings(0);
  }

  unlock(): void {
    if (this.disposed) {
      return;
    }
    if (this.context.state === 'running') {
      this.playPendingBgm();
      return;
    }
    void this.context
      .resume()
      .then(() => {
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
    const def = BGM_DEFS[name];
    if (!def) {
      return;
    }
    if (this.currentBgm === name && (this.music.playing || this.pendingBgm === name)) {
      return;
    }
    this.music.stop(300);
    this.currentBgm = name;
    this.pendingBgm = null;
    if (this.context.state !== 'running') {
      this.pendingBgm = name;
      return;
    }
    this.music.start(def);
  }

  stopBgm(fadeMs = 300): void {
    this.currentBgm = null;
    this.pendingBgm = null;
    this.music.stop(fadeMs);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.music.stop(0);
    void this.context.close().catch(() => undefined);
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
    if (!this.pendingBgm) {
      return;
    }
    const def = BGM_DEFS[this.pendingBgm];
    this.pendingBgm = null;
    if (def) {
      this.music.start(def);
    }
  }
}
