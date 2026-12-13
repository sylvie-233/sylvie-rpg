import { describe, expect, it, vi } from 'vitest';

import {
  AudioBufferStore,
  BGM_DEFS,
  collectBgmPreloadAssets,
  DEFAULT_AUDIO_SETTINGS,
  SFX_DEFS,
  SilentAudioManager,
  clampVolume,
  createAudioManager,
  effectiveGain,
  midiToFrequency,
  normalizeAudioSettings,
} from '../src';

describe('音频混音设置', () => {
  it('音量 clamp 与分组增益', () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    const settings = { ...DEFAULT_AUDIO_SETTINGS, masterVolume: 0.5, bgmVolume: 0.4 };
    expect(effectiveGain(settings, 'bgm')).toBeCloseTo(0.2);
    expect(effectiveGain(settings, 'master')).toBeCloseTo(0.5);
    expect(effectiveGain({ ...settings, muted: true }, 'sfx')).toBe(0);
  });

  it('宽松解析外部设置并补默认值', () => {
    const normalized = normalizeAudioSettings({ masterVolume: 2, muted: true });
    expect(normalized.masterVolume).toBe(1);
    expect(normalized.muted).toBe(true);
    expect(normalized.bgmVolume).toBe(DEFAULT_AUDIO_SETTINGS.bgmVolume);
  });
});

describe('程序化音频资源', () => {
  it('MIDI 频率换算', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440);
    expect(midiToFrequency(81)).toBeCloseTo(880);
  });

  it('BGM 定义合法', () => {
    expect(Object.keys(BGM_DEFS)).toEqual([
      'title',
      'field',
      'battle',
      'boss',
      'gameover',
      'ending',
    ]);
    for (const def of Object.values(BGM_DEFS)) {
      expect(def.bpm).toBeGreaterThan(0);
      expect(def.tracks.length).toBeGreaterThan(0);
      for (const track of def.tracks) {
        expect(track.notes.length).toBeGreaterThan(0);
        for (const note of track.notes) {
          if (note !== null) {
            expect(note).toBeGreaterThanOrEqual(0);
            expect(note).toBeLessThanOrEqual(127);
          }
        }
      }
    }
  });

  it('SFX 定义完整', () => {
    for (const name of [
      'cursor',
      'confirm',
      'cancel',
      'menu',
      'item',
      'coin',
      'hit',
      'crit',
      'miss',
      'heal',
      'poison',
      'guard',
      'defeat',
      'levelup',
      'save',
      'door',
      'victory',
      'flee',
      'start',
    ]) {
      expect(typeof SFX_DEFS[name]).toBe('function');
    }
  });
});

describe('文件音频', () => {
  it('同一 URL 只下载并解码一次', async () => {
    const decodeAudioData = vi.fn(async () => ({ duration: 1 }) as AudioBuffer);
    const context = { decodeAudioData } as unknown as AudioContext;
    const response = {
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(8),
    } as unknown as Response;
    const fetchImpl = vi.fn(async () => response);
    const store = new AudioBufferStore(context, fetchImpl as unknown as typeof fetch);
    const asset = { url: '/audio/title.mp3', volume: 1 };

    const [first, second] = await Promise.all([store.load(asset), store.load(asset)]);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(decodeAudioData).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
  });

  it('文件加载失败时返回 null 并允许调用方回退', async () => {
    const context = { decodeAudioData: vi.fn() } as unknown as AudioContext;
    const response = {
      ok: false,
      status: 404,
      arrayBuffer: async () => new ArrayBuffer(0),
    } as unknown as Response;
    const fetchImpl = vi.fn(async () => response);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = new AudioBufferStore(context, fetchImpl as unknown as typeof fetch);

    expect(await store.load({ url: '/audio/missing.mp3' })).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('后端选择', () => {
  it('无 AudioContext 环境自动回退静默后端', () => {
    const audio = createAudioManager(undefined, {
      bgm: { title: { url: '/audio/title.mp3', volume: 1 } },
      sfx: { encounter: { url: '/audio/encounter.wav', volume: 1 } },
    });
    expect(audio).toBeInstanceOf(SilentAudioManager);
    expect(() => audio.playSfx('encounter')).not.toThrow();
    expect(() => audio.playBgm('title')).not.toThrow();
    audio.dispose();
  });

describe('BGM 预加载', () => {
  it('按名称收集文件资源并去重 URL', () => {
    const assets = {
      bgm: {
        town: { url: '/town.mp3' },
        battle: { url: '/battle.mp3' },
        boss: { url: '/battle.mp3' },
        synthOnly: { url: '' },
      },
    };
    expect(collectBgmPreloadAssets(assets, ['town', 'battle', 'boss', 'synthOnly', 'missing'])).toEqual([
      { url: '/town.mp3' },
      { url: '/battle.mp3' },
    ]);
    expect(collectBgmPreloadAssets({}, ['town'])).toEqual([]);
  });
});
});
