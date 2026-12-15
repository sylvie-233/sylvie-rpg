import Phaser from 'phaser';

import { CONTENT } from '@sylvie/content-moonlit';
import { loadAssetManifest, registerManifestAnimations } from '@sylvie/rpg-phaser';

import { ASSET_MANIFEST } from '../assets';

/**
 * 启动场景：把纯数据资源清单交给通用加载器，注册动画后进入标题。
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    const loadingText = `正在载入${CONTENT.name}…`;
    const label = this.add
      .text(this.scale.width / 2, this.scale.height / 2, loadingText, {
        fontFamily: '"Microsoft YaHei", "PingFang SC", sans-serif',
        fontSize: '22px',
        color: '#f5e6a8',
      })
      .setOrigin(0.5);
    this.load.on('progress', (value: number) => {
      label.setText(`${loadingText} ${Math.round(value * 100)}%`);
    });
    this.load.on('complete', () => {
      label.destroy();
    });
    loadAssetManifest(this, ASSET_MANIFEST);
  }

  create(): void {
    registerManifestAnimations(this, ASSET_MANIFEST.animations);
    this.scene.start('title');
  }
}
