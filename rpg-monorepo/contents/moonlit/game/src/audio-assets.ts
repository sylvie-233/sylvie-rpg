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
    start: file(SFX_URLS['start'], 0.5),
    cursor: file(SFX_URLS['cursor'], 0.32),
    confirm: file(SFX_URLS['confirm'], 0.4),
    menu: file(SFX_URLS['menu'], 0.34),
    cancel: file(SFX_URLS['cancel'], 0.34),
    item: file(SFX_URLS['item'], 0.42),
    heal: file(SFX_URLS['heal'], 0.48),
    victory: file(SFX_URLS['victory'], 0.52),
    flee: file(SFX_URLS['flee'], 0.4),
    defeat: file(SFX_URLS['defeat'], 0.48),
    coin: file(SFX_URLS['coin'], 0.4),
    door: file(SFX_URLS['door'], 0.4),
    hit: file(SFX_URLS['hit'], 0.46),
    miss: file(SFX_URLS['miss'], 0.3),
    poison: file(SFX_URLS['poison'], 0.4),
    guard: file(SFX_URLS['guard'], 0.4),
    levelup: file(SFX_URLS['levelup'], 0.52),
    save: file(SFX_URLS['save'], 0.4),
  },
};

/** 地图 → 场景 BGM；未列出的地图沿用程序化 field 曲目 */
export const MAP_BGM: Record<string, string> = {
  village: 'town',
  elder_house: 'town',
  selene_house: 'town',
  shop: 'town',
  inn: 'town',
  tavern: 'town',
  library: 'town',
  game_hall: 'town',
  arena: 'battle',
  plains: 'plains',
  starlit_lake: 'title',
  star_sanctum: 'title',
  forest: 'forest',
  cave: 'dungeon',
  eclipse_ruins: 'ruins',
};

export function createGameAudio(): AudioService {
  return createAudioManager(undefined, AUDIO_ASSETS);
}
