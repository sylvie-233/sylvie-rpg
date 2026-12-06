import Phaser from 'phaser';

import type { GameEvent } from '@sylvie/types';

import type { RpgBridge } from './bridge';

/**
 * 场景流程导演：订阅桥接层的流程事件，统一切换 title / world / battle 场景。
 * 战斗胜利或逃跑后回到世界；败北停留在战斗场景，由 React 的 Game Over 覆盖层接管。
 */
export class FlowDirector {
  private readonly unsubscribe: () => void;

  constructor(
    private readonly game: Phaser.Game,
    bridge: RpgBridge,
  ) {
    this.unsubscribe = bridge.onGameEvent((event) => this.handle(event));
    // 游戏销毁时解除订阅
    this.game.events.once(Phaser.Core.Events.DESTROY, () => this.unsubscribe());
  }

  private handle(event: GameEvent): void {
    switch (event.type) {
      case 'enter-world':
        this.switchTo('world', { mapId: event.mapId, spawn: event.spawn });
        return;
      case 'battle-start':
        this.switchTo('battle', {
          encounterId: event.encounterId,
          background: event.background,
          boss: event.boss,
        });
        return;
      case 'battle-end':
        this.switchTo('world', {});
        return;
      case 'title':
        this.switchTo('title', {});
        return;
    }
  }

  private switchTo(key: string, data: Record<string, unknown>): void {
    for (const scene of this.game.scene.getScenes(true)) {
      this.game.scene.stop(scene.scene.key);
    }
    this.game.scene.start(key, data);
  }
}
