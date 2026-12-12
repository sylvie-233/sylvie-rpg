import Phaser from 'phaser';

import { BattleStage } from '@sylvie/rpg-phaser-battle';
import { ShaderEffectLayer } from '@sylvie/rpg-phaser-fx';

import type { RpgBridge } from '../bridge';

/**
 * 本作战斗场景：读取 BattleView，创建通用 BattleStage 并转发战斗事件。
 * 站位、伤害飘字、受击/倒下/升级演出都在 @sylvie/rpg-phaser 中。
 */
export class BattleScene extends Phaser.Scene {
  private unsubscribe: (() => void) | null = null;
  private unsubscribeWeather: (() => void) | null = null;
  private stage: BattleStage | null = null;
  private weatherShader: ShaderEffectLayer | null = null;

  constructor() {
    super('battle');
  }

  create(): void {
    const bridge = this.game.registry.get('bridge') as RpgBridge | undefined;
    if (!bridge) {
      throw new Error('RpgBridge 未注入 Phaser registry');
    }
    const view = bridge.getBattleView();
    if (!view) {
      bridge.returnToTitle();
      return;
    }

    this.stage = new BattleStage({
      scene: this,
      view,
      backgroundTexture: `bg-${view.background}`,
      partyTexture: (memberId) => `battle-${memberId}`,
      eventDelay: () => {
        const speed = bridge.getState().settings.battleSpeed;
        return speed === 'slow' ? 430 : speed === 'fast' ? 130 : 260;
      },
    });
    this.unsubscribe = bridge.onBattleEvent((event) => {
      this.stage?.enqueue(event);
    });

    this.weatherShader = new ShaderEffectLayer(this);
    const applyWeather = (): void => {
      this.weatherShader?.setEffect(bridge.getState().weather?.effect ?? 'none');
    };
    applyWeather();
    this.unsubscribeWeather = bridge.subscribe(applyWeather);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.unsubscribeWeather?.();
      this.unsubscribeWeather = null;
      this.weatherShader?.destroy();
      this.weatherShader = null;
      this.stage?.destroy();
      this.stage = null;
    });
  }
}
