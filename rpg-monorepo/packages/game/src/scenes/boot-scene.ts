import Phaser from 'phaser';

import {
  BACKGROUND_ASSETS,
  BATTLE_CHARACTER_ASSETS,
  CHARACTER_ASSETS,
  ENEMY_ASSETS,
  MAP_ASSETS,
  PROMPT_URL,
  TILESET_URL,
} from '../assets';

const DIRECTION_ROWS = ['down', 'right', 'up', 'left'] as const;

/**
 * 启动场景：加载全部 PNG 素材、地图 JSON，并注册角色行走动画。
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload(): void {
    const label = this.add
      .text(this.scale.width / 2, this.scale.height / 2, '正在载入月影物语…', {
        fontFamily: '"Microsoft YaHei", "PingFang SC", sans-serif',
        fontSize: '22px',
        color: '#f5e6a8',
      })
      .setOrigin(0.5);
    this.load.on('progress', (value: number) => {
      label.setText(`正在载入月影物语… ${Math.round(value * 100)}%`);
    });
    this.load.on('complete', () => {
      label.destroy();
    });

    this.load.image('tileset', TILESET_URL);
    this.load.image('prompt', PROMPT_URL);
    for (const [key, url] of Object.entries(BACKGROUND_ASSETS)) {
      this.load.image(`bg-${key}`, url);
    }
    for (const [key, url] of Object.entries(CHARACTER_ASSETS)) {
      this.load.spritesheet(key, url, { frameWidth: 32, frameHeight: 32 });
    }
    for (const [key, url] of Object.entries(BATTLE_CHARACTER_ASSETS)) {
      this.load.image(`battle-${key}`, url);
    }
    for (const [key, url] of Object.entries(ENEMY_ASSETS)) {
      this.load.image(key, url);
    }
    for (const [key, url] of Object.entries(MAP_ASSETS)) {
      this.load.tilemapTiledJSON(key, url);
    }
  }

  create(): void {
    for (const characterId of Object.keys(CHARACTER_ASSETS)) {
      DIRECTION_ROWS.forEach((direction, row) => {
        const key = `${characterId}-walk-${direction}`;
        if (this.anims.exists(key)) {
          return;
        }
        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers(characterId, {
            start: row * 4,
            end: row * 4 + 3,
          }),
          frameRate: 8,
          repeat: -1,
        });
      });
    }
    this.scene.start('title');
  }
}
