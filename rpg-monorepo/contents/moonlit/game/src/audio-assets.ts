import { createAudioManager } from '@sylvie/rpg-audio';
import type { AudioAssetManifest, AudioService } from '@sylvie/rpg-audio';

/**
 * 音频文件由 Vite glob 自动收集，新增/替换 assets/audio 下的文件即可生效。
 * volume 是相对 BGM/SFX 分组的增益，用于拉平不同素材的响度。
 */

function byBasename(modules: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [path, url] of Object.entries(modules)) {
    const name = path.split('/').pop()?.replace(/\.[^.]+$/, '') ?? path;
    result[name] = url;
  }
  return result;
}

const bgmModules = import.meta.glob('../assets/audio/bgm/*.{mp3,m4a,ogg,wav}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const sfxModules = import.meta.glob('../assets/audio/sfx/*.{mp3,m4a,ogg,wav}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const BGM_URLS = byBasename(bgmModules);
const SFX_URLS = byBasename(sfxModules);

function file(url: string | undefined, volume: number) {
  return { url: url ?? '', volume };
}

export const AUDIO_ASSETS: AudioAssetManifest = {
  bgm: {
    // 音源响度差异较大，按实测平均响度拉平后再略压低，避免压过音效
    title: file(BGM_URLS['title'], 0.72),
    town: file(BGM_URLS['town'], 0.8),
    plains: file(BGM_URLS['plains'], 0.72),
    forest: file(BGM_URLS['forest'], 0.72),
    dungeon: file(BGM_URLS['dungeon'], 0.66),
    ruins: file(BGM_URLS['ruins'], 0.46),
    battle: file(BGM_URLS['battle'], 0.58),
    // BOSS 与结局复用现成曲目，仅调整增益
    boss: file(BGM_URLS['battle'], 0.6),
    ending: file(BGM_URLS['title'], 0.65),
  },
  sfx: {
    encounter: file(SFX_URLS['encounter'], 0.5),
    crit: file(SFX_URLS['crit'], 1.2),
  },
};

/** 地图 → 场景 BGM；未列出的地图沿用程序化 field 曲目 */
export const MAP_BGM: Record<string, string> = {
  village: 'town',
  elder_house: 'town',
  selene_house: 'town',
  shop: 'town',
  inn: 'town',
  plains: 'plains',
  starlit_lake: 'title',
  forest: 'forest',
  cave: 'dungeon',
  eclipse_ruins: 'ruins',
};

export function createGameAudio(): AudioService {
  return createAudioManager(undefined, AUDIO_ASSETS);
}
