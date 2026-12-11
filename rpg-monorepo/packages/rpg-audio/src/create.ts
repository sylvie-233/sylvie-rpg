import { SilentAudioManager } from './silent';
import type { AudioAssetManifest, AudioService, AudioSettings } from './types';
import { WebAudioManager } from './webaudio';

type AudioContextConstructor = new () => AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
  const scope = globalThis as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/** 自动选择 WebAudio 或静默后端；测试/无浏览器环境返回静默后端 */
export function createAudioManager(
  settings?: AudioSettings,
  assets?: AudioAssetManifest,
): AudioService {
  const ContextConstructor = getAudioContextConstructor();
  if (!ContextConstructor) {
    return new SilentAudioManager();
  }
  try {
    return new WebAudioManager({
      settings,
      assets,
      contextFactory: () => new ContextConstructor(),
    });
  } catch {
    return new SilentAudioManager();
  }
}
