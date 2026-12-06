import Phaser from 'phaser';

import type { BattleEvent, BattleView } from '@sylvie/types';

import type { RpgBridge } from '../bridge';

interface FormationSlot {
  x: number;
  y: number;
  scale: number;
}

const ENEMY_FORMATIONS: Record<number, FormationSlot[]> = {
  1: [{ x: 360, y: 260, scale: 1.55 }],
  2: [
    { x: 300, y: 225, scale: 1.3 },
    { x: 400, y: 335, scale: 1.3 },
  ],
  3: [
    { x: 260, y: 225, scale: 1.15 },
    { x: 380, y: 195, scale: 1.15 },
    { x: 370, y: 345, scale: 1.15 },
  ],
  4: [
    { x: 240, y: 205, scale: 1.05 },
    { x: 360, y: 185, scale: 1.05 },
    { x: 300, y: 330, scale: 1.05 },
    { x: 420, y: 315, scale: 1.05 },
  ],
};

const PARTY_SLOTS: FormationSlot[] = [
  { x: 680, y: 300, scale: 1.05 },
  { x: 745, y: 350, scale: 1.05 },
  { x: 815, y: 398, scale: 1.05 },
];

const FONT = '"Microsoft YaHei", "PingFang SC", sans-serif';

/**
 * 战斗场景：只负责背景、角色站位与事件动画；指令与信息面板由 React 覆盖层渲染。
 */
export class BattleScene extends Phaser.Scene {
  private bridge!: RpgBridge;
  private readonly partySprites = new Map<string, Phaser.GameObjects.Image>();
  private readonly enemySprites = new Map<string, Phaser.GameObjects.Image>();
  private readonly enemyLabels = new Map<string, Phaser.GameObjects.Text>();
  private unsubscribe: (() => void) | null = null;
  private queue: BattleEvent[] = [];
  private busy = false;

  constructor() {
    super('battle');
  }

  create(): void {
    const bridge = this.game.registry.get('bridge') as RpgBridge | undefined;
    if (!bridge) {
      throw new Error('RpgBridge 未注入 Phaser registry');
    }
    this.bridge = bridge;
    this.queue = [];
    this.busy = false;
    this.partySprites.clear();
    this.enemySprites.clear();
    this.enemyLabels.clear();

    const view = this.bridge.getBattleView();
    if (!view) {
      this.bridge.returnToTitle();
      return;
    }

    this.add
      .image(480, 270, `bg-${view.background}`)
      .setDisplaySize(960, 540)
      .setDepth(0);
    this.add
      .rectangle(0, 0, 960, 540, 0x080a14, 0.12)
      .setOrigin(0, 0)
      .setDepth(1);

    this.spawnEnemies(view);
    this.spawnParty(view);

    this.unsubscribe = this.bridge.onBattleEvent((event) => this.enqueue(event));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.queue = [];
    });

    this.cameras.main.fadeIn(260, 0, 0, 0);
  }

  private spawnEnemies(view: BattleView): void {
    const count = view.enemies.length;
    const formation = ENEMY_FORMATIONS[count] ?? ENEMY_FORMATIONS[4] ?? [];
    view.enemies.forEach((enemy, index) => {
      const slot = formation[index] ?? { x: 300 + index * 70, y: 260, scale: 1.1 };
      const sprite = this.add
        .image(slot.x, slot.y, enemy.sprite)
        .setScale(slot.scale)
        .setDepth(20)
        .setAlpha(0);
      this.enemySprites.set(enemy.instanceId, sprite);
      this.tweens.add({
        targets: sprite,
        alpha: 1,
        x: slot.x + 10,
        duration: 320,
        delay: 80 + index * 80,
        ease: 'Sine.easeOut',
        onComplete: () => {
          this.tweens.add({
            targets: sprite,
            y: slot.y - 4,
            duration: 1400 + index * 120,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          });
        },
      });
      const label = this.add
        .text(slot.x, slot.y + 62 * slot.scale, enemy.name, {
          fontFamily: FONT,
          fontSize: '15px',
          color: '#e8dcc0',
          stroke: '#0b0f1e',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(30);
      this.enemyLabels.set(enemy.instanceId, label);
    });
  }

  private spawnParty(view: BattleView): void {
    view.party.forEach((member, index) => {
      const slot = PARTY_SLOTS[index] ?? { x: 700, y: 330, scale: 1 };
      const sprite = this.add
        .image(slot.x, slot.y, `battle-${member.id}`)
        .setScale(slot.scale)
        .setDepth(25)
        .setAlpha(0);
      if (!member.alive) {
        sprite.setAlpha(0.25);
      } else {
        this.tweens.add({
          targets: sprite,
          alpha: 1,
          duration: 300,
          delay: 160 + index * 90,
          ease: 'Sine.easeOut',
        });
      }
      this.partySprites.set(member.id, sprite);
      this.add
        .text(slot.x, slot.y + 58, member.name, {
          fontFamily: FONT,
          fontSize: '14px',
          color: '#d8e4ef',
          stroke: '#0b0f1e',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(30);
    });
  }

  // ------------------------------------------------------------------
  // 事件队列与动画
  // ------------------------------------------------------------------

  private enqueue(event: BattleEvent): void {
    this.queue.push(event);
    this.processQueue();
  }

  private processQueue(): void {
    if (this.busy) {
      return;
    }
    const event = this.queue.shift();
    if (!event) {
      return;
    }
    this.busy = true;
    this.playEvent(event);
    this.time.delayedCall(this.eventDelay(), () => {
      this.busy = false;
      this.processQueue();
    });
  }

  private eventDelay(): number {
    const speed = this.bridge.getState().settings.battleSpeed;
    return speed === 'slow' ? 430 : speed === 'fast' ? 130 : 260;
  }

  private playEvent(event: BattleEvent): void {
    switch (event.type) {
      case 'attack': {
        const actor = this.partySprites.get(event.actorId) ?? this.enemySprites.get(event.actorId);
        const target = this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (event.missed) {
          if (target) {
            this.floatText(target.x, target.y - 64, 'MISS', '#c9cdd5', 22);
          }
          return;
        }
        if (actor) {
          const direction = this.partySprites.has(event.actorId) ? -1 : 1;
          this.tweens.add({
            targets: actor,
            x: actor.x + direction * 28,
            duration: 110,
            yoyo: true,
            ease: 'Sine.easeOut',
          });
        }
        if (target) {
          this.flash(target, 0xffb0b0);
          this.floatText(
            target.x,
            target.y - 64,
            String(event.amount),
            event.crit ? '#ffd76a' : '#ff8a8a',
            event.crit ? 34 : 26,
          );
          if (event.crit) {
            this.cameras.main.shake(120, 0.004);
          }
        }
        return;
      }
      case 'heal': {
        const target = this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (target) {
          target.setAlpha(1);
          this.flash(target, 0xb8f0b0);
          this.floatText(target.x, target.y - 64, `+${event.amount}`, event.revived ? '#f5e6a8' : '#9be89b', 26);
        }
        return;
      }
      case 'status': {
        const target = this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (target) {
          this.flash(target, event.status === 'poison' ? 0xc4a7ff : 0xa8cae8);
        }
        return;
      }
      case 'status-damage': {
        const target = this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (target) {
          this.flash(target, 0xc4a7ff);
          this.floatText(target.x, target.y - 64, String(event.amount), '#c4a7ff', 24);
        }
        return;
      }
      case 'defeat': {
        const target = this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (target) {
          this.tweens.add({
            targets: target,
            alpha: 0,
            y: target.y + 18,
            scaleX: target.scaleX * 0.9,
            scaleY: target.scaleY * 0.9,
            duration: 360,
            ease: 'Sine.easeIn',
          });
          const label = this.enemyLabels.get(event.targetId);
          if (label) {
            this.tweens.add({ targets: label, alpha: 0, duration: 300 });
          }
        }
        return;
      }
      case 'escape': {
        if (event.success) {
          this.cameras.main.flash(240, 255, 255, 255);
        }
        return;
      }
      case 'levelup': {
        const sprite = this.partySprites.get(event.memberId);
        if (sprite) {
          this.flash(sprite, 0xf5e6a8);
          this.floatText(sprite.x, sprite.y - 70, `Lv.${event.level}`, '#f5e6a8', 26);
        }
        return;
      }
      case 'message':
        return;
    }
  }

  private flash(target: Phaser.GameObjects.Image, color: number): void {
    target.setTint(color).setTintMode(Phaser.TintModes.FILL);
    this.time.delayedCall(110, () => {
      target.clearTint();
    });
  }

  private floatText(x: number, y: number, text: string, color: string, size: number): void {
    const label = this.add
      .text(x, y, text, {
        fontFamily: FONT,
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
        stroke: '#0b0f1e',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(1000);
    this.tweens.add({
      targets: label,
      y: y - 46,
      alpha: 0,
      duration: 640,
      ease: 'Sine.easeOut',
      onComplete: () => {
        label.destroy();
      },
    });
  }
}
