import type Phaser from 'phaser';

/** 通用场景切换器：停止当前活动场景并启动目标场景 */
export class SceneRouter {
  constructor(private readonly game: Phaser.Game) {}

  switchTo(key: string, data: Record<string, unknown> = {}): void {
    for (const scene of this.game.scene.getScenes(true)) {
      this.game.scene.stop(scene.scene.key);
    }
    this.game.scene.start(key, data);
  }

  isActive(key: string): boolean {
    return this.game.scene.isActive(key);
  }
}
