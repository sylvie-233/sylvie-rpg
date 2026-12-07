export type AudioGroup = 'master' | 'bgm' | 'sfx' | 'voice';

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  voiceVolume: number;
}

export interface AudioService {
  unlock(): void;
  setSettings(settings: AudioSettings): void;
  playSfx(name: string): void;
  playBgm(name: string): void;
  stopBgm(fadeMs?: number): void;
  dispose(): void;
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
