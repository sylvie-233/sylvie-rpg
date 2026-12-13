import Phaser from 'phaser';

import type { DayPhase } from '@sylvie/types';
import { dayPhaseLighting } from '@sylvie/rpg-world';

export interface AmbientLightLayerOptions {
  width?: number;
  height?: number;
  /** 默认 7900，低于天气 Shader 的 8000 */
  depth?: number;
}

/**
 * 昼夜环境光叠加层。
 * 使用全屏矩形与 MULTIPLY 混合给世界着色，不影响 React 覆盖层。
 */
export class AmbientLightLayer {
  private readonly overlay: Phaser.GameObjects.Rectangle;
  private phase: DayPhase = 'day';

  constructor(scene: Phaser.Scene, options: AmbientLightLayerOptions = {}) {
    const width = options.width ?? scene.scale.width;
    const height = options.height ?? scene.scale.height;
    this.overlay = scene.add
      .rectangle(width / 2, height / 2, width, height, 0xffffff, 0)
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(options.depth ?? 7900)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);
    this.setPhase('day');
  }

  setPhase(phase: DayPhase): void {
    this.phase = phase;
    const lighting = dayPhaseLighting(phase);
    this.overlay.setFillStyle(lighting.color, lighting.alpha);
    this.overlay.setVisible(lighting.alpha > 0);
  }

  get currentPhase(): DayPhase {
    return this.phase;
  }

  destroy(): void {
    this.overlay.destroy();
  }
}
