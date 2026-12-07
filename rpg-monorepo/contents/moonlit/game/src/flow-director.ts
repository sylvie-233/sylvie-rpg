import Phaser from 'phaser';

import { SceneRouter } from '@sylvie/rpg-phaser';
import type { GameEvent } from '@sylvie/types';

import type { RpgBridge } from './bridge';

/**
 * 本作的场景路由表：把通用 GameEvent 映射到 title / world / battle。
 * 场景切换本身由可复用的 SceneRouter 完成。
 */
export class FlowDirector {
  private readonly unsubscribe: () => void;
  private readonly router: SceneRouter;

  constructor(
    private readonly game: Phaser.Game,
    bridge: RpgBridge,
  ) {
    this.router = new SceneRouter(game);
    this.unsubscribe = bridge.onGameEvent((event) => this.handle(event));
    this.game.events.once(Phaser.Core.Events.DESTROY, () => this.unsubscribe());
  }

  private handle(event: GameEvent): void {
    switch (event.type) {
      case 'enter-world':
        this.router.switchTo('world', { mapId: event.mapId, spawn: event.spawn });
        return;
      case 'battle-start':
        this.router.switchTo('battle', {
          encounterId: event.encounterId,
          background: event.background,
          boss: event.boss,
        });
        return;
      case 'battle-end':
        this.router.switchTo('world', {});
        return;
      case 'title':
        this.router.switchTo('title', {});
        return;
    }
  }
}
