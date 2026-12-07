import Phaser from 'phaser';

/**
 * 标题场景：仅负责背景表现，标题菜单由 React 覆盖层渲染。
 */
export class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  create(): void {
    this.add.image(0, 0, 'bg-title').setOrigin(0, 0).setDisplaySize(960, 540);
    this.cameras.main.fadeIn(400, 8, 10, 24);
  }
}
