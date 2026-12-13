export type AudioGroup = 'master' | 'bgm' | 'sfx' | 'voice';

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  voiceVolume: number;
}

export interface AudioDebugState {
  backend: 'webaudio' | 'silent' | 'unknown';
  contextState?: AudioContextState;
  currentBgm?: string | null;
  pendingBgm?: string | null;
  loadingBgm?: string | null;
  fileBgm?: boolean;
  synthBgm?: boolean;
}

export interface AudioService {
  unlock(): void;
  setSettings(settings: AudioSettings): void;
  playSfx(name: string): void;
  playBgm(name: string): void;
  stopBgm(fadeMs?: number): void;
  /** 预加载 BGM 文件缓冲；缺省后端可忽略 */
  preloadBgm?(names: string[]): void;
  dispose(): void;
  /** 仅用于调试与冒烟测试，不参与游戏逻辑 */
  getDebugState?(): AudioDebugState;
}

export type SfxDefinition = (
  context: AudioContext,
  destination: AudioNode,
  time: number,
) => void;

export interface BgmTrack {
  wave: OscillatorType;
  volume: number;
  /** MIDI 音符；null 表示休止 */
  notes: (number | null)[];
}

export interface BgmDefinition {
  id: string;
  bpm: number;
  tracks: BgmTrack[];
}

/** 外部音频文件；volume 是相对分组音量的增益，可大于 1 补偿偏小的素材 */
export interface AudioFileAsset {
  url: string;
  volume?: number;
}

export interface AudioAssetManifest {
  bgm?: Record<string, AudioFileAsset>;
  sfx?: Record<string, AudioFileAsset>;
}
