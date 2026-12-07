import Phaser from 'phaser';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';

import type { RpgBridge } from './bridge';
import { FlowDirector } from './flow-director';
import { BattleScene } from './scenes/battle-scene';
import { BootScene } from './scenes/boot-scene';
import { TitleScene } from './scenes/title-scene';
import { WorldScene } from './scenes/world-scene';

export interface RpgGameOptions {
  /** 是否透明画布（默认 false） */
  transparent?: boolean;
}

/**
 * 在指定容器内创建 Phaser 游戏实例。
 * 调用方（React）负责生命周期：卸载时执行 game.destroy(true)。
 */
export function createRpgGame(
  parent: HTMLElement,
  bridge: RpgBridge,
  options: RpgGameOptions = {},
): Phaser.Game {
  const display = MOONLIT_CONTENT.rules.display;
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: display.width,
    height: display.height,
    backgroundColor: '#0b0f1e',
    transparent: options.transparent ?? false,
    pixelArt: true,
    roundPixels: true,
    audio: { noAudio: true },
    disableContextMenu: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [BootScene, TitleScene, WorldScene, BattleScene],
  });

  game.registry.set('bridge', bridge);
  new FlowDirector(game, bridge);

  (globalThis as { __sylvieGame?: Phaser.Game }).__sylvieGame = game;
  (globalThis as { __sylvieBridge?: RpgBridge }).__sylvieBridge = bridge;
  return game;
}
