import type { AudioDebugState, AudioService, AudioSettings } from './types';

/** 无音频环境 / 测试环境 / 禁用音频时使用 */
export class SilentAudioManager implements AudioService {
  private settings: AudioSettings | null = null;

  unlock(): void {
    // 无音频
  }

  setSettings(settings: AudioSettings): void {
    this.settings = settings;
    void this.settings;
  }

  playSfx(_name: string): void {
    // 无音频
  }

  playBgm(_name: string): void {
    // 无音频
  }

  stopBgm(_fadeMs?: number): void {
    // 无音频
  }

  dispose(): void {
    // 无需释放
  }

  getDebugState(): AudioDebugState {
    return { backend: 'silent' };
  }
}
