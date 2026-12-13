import type { Settings } from '@sylvie/types';

export const AUTO_SAVE_SLOT = 0;
export const MANUAL_SAVE_SLOTS = [1, 2, 3];
export const SAVE_SLOTS = [0, 1, 2, 3];

export const DEFAULT_SETTINGS: Settings = {
  textSpeed: 'normal',
  battleSpeed: 'normal',
  muted: false,
  masterVolume: 0.7,
  bgmVolume: 0.35,
  sfxVolume: 0.55,
  voiceVolume: 0.7,
  uiScale: 'normal',
  reducedMotion: false,
  highContrast: false,
  difficultyId: '',
  localeId: '',
};
