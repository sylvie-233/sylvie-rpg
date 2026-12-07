/**
 * 音频服务占位。
 * 本期不接入 BGM / 音效，保留统一入口，后续可直接替换为 WebAudio 或 Phaser 音频实现。
 */
export interface AudioService {
  playSfx(name: string): void;
  setMuted(muted: boolean): void;
  dispose(): void;
}

export class SilentAudioService implements AudioService {
  private muted = false;

  playSfx(_name: string): void {
    // 本期无音频
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    void this.muted;
  }

  dispose(): void {
    // 无需释放资源
  }
}
