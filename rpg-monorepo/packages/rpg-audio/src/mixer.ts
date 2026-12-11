import type { AudioGroup, AudioSettings } from './types';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  masterVolume: 0.7,
  bgmVolume: 0.35,
  sfxVolume: 0.55,
  voiceVolume: 0.7,
};

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

export function effectiveGain(settings: AudioSettings, group: AudioGroup): number {
  if (settings.muted) {
    return 0;
  }
  const groupVolume =
    group === 'master'
      ? 1
      : group === 'bgm'
        ? settings.bgmVolume
        : group === 'sfx'
          ? settings.sfxVolume
          : settings.voiceVolume;
  return clampVolume(settings.masterVolume) * clampVolume(groupVolume);
}

export function normalizeAudioSettings(input: unknown): AudioSettings {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
  const value = input as Partial<AudioSettings>;
  return {
    muted: Boolean(value.muted),
    masterVolume:
      typeof value.masterVolume === 'number'
        ? clampVolume(value.masterVolume)
        : DEFAULT_AUDIO_SETTINGS.masterVolume,
    bgmVolume:
      typeof value.bgmVolume === 'number'
        ? clampVolume(value.bgmVolume)
        : DEFAULT_AUDIO_SETTINGS.bgmVolume,
    sfxVolume:
      typeof value.sfxVolume === 'number'
        ? clampVolume(value.sfxVolume)
        : DEFAULT_AUDIO_SETTINGS.sfxVolume,
    voiceVolume:
      typeof value.voiceVolume === 'number'
        ? clampVolume(value.voiceVolume)
        : DEFAULT_AUDIO_SETTINGS.voiceVolume,
  };
}
