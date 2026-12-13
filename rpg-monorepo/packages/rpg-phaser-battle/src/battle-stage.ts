import Phaser from 'phaser';

import type { BattleEvent, BattleView } from '@sylvie/types';

import { createObjectPool } from './object-pool';
import type { ObjectPool } from './object-pool';

interface FormationSlot {
  x: number;
  y: number;
  scale: number;
}

export interface BattleStageOptions {
  scene: Phaser.Scene;
  view: BattleView;
  /** 已解析好的背景贴图 key */
  backgroundTexture: string;
  /** 根据队伍成员解析战斗立绘 key */
  partyTexture: (memberId: string) => string;
  fontFamily?: string;
  /** 每个战斗事件的演出间隔（毫秒） */
  eventDelay?: () => number;
}

function enemyFormation(count: number, width: number, height: number): FormationSlot[] {
  if (count <= 1) {
    return [{ x: width * 0.36, y: height * 0.48, scale: 1.55 }];
  }
  if (count === 2) {
    return [
      { x: width * 0.3, y: height * 0.42, scale: 1.3 },
      { x: width * 0.42, y: height * 0.62, scale: 1.3 },
    ];
  }
  if (count === 3) {
    return [
      { x: width * 0.26, y: height * 0.42, scale: 1.15 },
      { x: width * 0.38, y: height * 0.36, scale: 1.15 },
      { x: width * 0.37, y: height * 0.64, scale: 1.15 },
    ];
  }
  return [
    { x: width * 0.23, y: height * 0.38, scale: 1.05 },
    { x: width * 0.35, y: height * 0.34, scale: 1.05 },
    { x: width * 0.3, y: height * 0.61, scale: 1.05 },
    { x: width * 0.42, y: height * 0.59, scale: 1.05 },
  ];
}

function partyFormation(count: number, width: number, height: number): FormationSlot[] {
  const slots: FormationSlot[] = [];
  for (let index = 0; index < count; index += 1) {
    slots.push({
      x: width * 0.7 + index * width * 0.07,
      y: height * 0.56 + index * height * 0.08,
      scale: 1.05,
    });
  }
  return slots;
}

/**
 * 通用战斗舞台：背景、敌我站位、伤害飘字与受击/倒下演出。
 * 只消费 BattleView 与 BattleEvent，不依赖具体游戏状态或 UI。
 */
export class BattleStage {
  private readonly scene: Phaser.Scene;
  private readonly view: BattleView;
  private readonly fontFamily: string;
  private readonly partySprites = new Map<string, Phaser.GameObjects.Image>();
  private readonly enemySprites = new Map<string, Phaser.GameObjects.Image>();
  private readonly enemyLabels = new Map<string, Phaser.GameObjects.Text>();
  private queue: BattleEvent[] = [];
  private busy = false;
  private destroyed = false;
  private readonly eventDelay: () => number;
  private readonly textPool: ObjectPool<Phaser.GameObjects.Text>;

  constructor(private readonly options: BattleStageOptions) {
    this.scene = options.scene;
    this.view = options.view;
    this.fontFamily = options.fontFamily ?? '"Microsoft YaHei", "PingFang SC", sans-serif';
    this.eventDelay = options.eventDelay ?? (() => 260);
    this.textPool = createObjectPool(
      () => this.scene.add.text(0, 0, '', { fontFamily: this.fontFamily }),
      (text) => text.destroy(),
      24,
    );
    this.createBackground();
    this.spawnEnemies();
    this.spawnParty();
    this.scene.cameras.main.fadeIn(260, 0, 0, 0);
  }

  enqueue(event: BattleEvent): void {
    if (this.destroyed) {
      return;
    }
    this.queue.push(event);
    this.processQueue();
  }

  destroy(): void {
    this.destroyed = true;
    this.queue = [];
    this.partySprites.clear();
    this.enemySprites.clear();
    this.enemyLabels.clear();
    this.textPool.clear();
  }

  private createBackground(): void {
    const width = this.scene.scale.width;
    const height = this.scene.scale.height;
    this.scene.add
      .image(width / 2, height / 2, this.options.backgroundTexture)
      .setDisplaySize(width, height)
      .setDepth(0);
    this.scene.add
      .rectangle(0, 0, width, height, 0x080a14, 0.12)
      .setOrigin(0, 0)
      .setDepth(1);
  }

  private spawnEnemies(): void {
    const width = this.scene.scale.width;
    const height = this.scene.scale.height;
    const formation = enemyFormation(this.view.enemies.length, width, height);
    this.view.enemies.forEach((enemy, index) => {
      const slot = formation[index] ?? {
        x: width * 0.32 + index * 60,
        y: height * 0.48,
        scale: 1.1,
      };
      const sprite = this.scene.add
        .image(slot.x, slot.y, enemy.sprite)
        .setScale(slot.scale)
        .setDepth(20)
        .setAlpha(0);
      this.enemySprites.set(enemy.instanceId, sprite);
      this.scene.tweens.add({
        targets: sprite,
        alpha: 1,
        x: slot.x + 10,
        duration: 320,
        delay: 80 + index * 80,
        ease: 'Sine.easeOut',
        onComplete: () => {
          this.scene.tweens.add({
            targets: sprite,
            y: slot.y - 4,
            duration: 1400 + index * 120,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          });
        },
      });
      const label = this.scene.add
        .text(slot.x, slot.y + 62 * slot.scale, enemy.name, {
          fontFamily: this.fontFamily,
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

  private spawnParty(): void {
    const width = this.scene.scale.width;
    const height = this.scene.scale.height;
    const visibleParty = this.view.party.filter((member) => !member.guest);
    const formation = partyFormation(visibleParty.length, width, height);
    visibleParty.forEach((member, index) => {
      const slot = formation[index] ?? {
        x: width * 0.72,
        y: height * 0.6,
        scale: 1,
      };
      const sprite = this.scene.add
        .image(slot.x, slot.y, this.options.partyTexture(member.id))
        .setScale(slot.scale)
        .setDepth(25)
        .setAlpha(0);
      if (!member.alive) {
        sprite.setAlpha(0.25);
      } else {
        this.scene.tweens.add({
          targets: sprite,
          alpha: 1,
          duration: 300,
          delay: 160 + index * 90,
          ease: 'Sine.easeOut',
        });
      }
      this.partySprites.set(member.id, sprite);
      this.scene.add
        .text(slot.x, slot.y + 58, member.name, {
          fontFamily: this.fontFamily,
          fontSize: '14px',
          color: '#d8e4ef',
          stroke: '#0b0f1e',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(30);
    });
  }

  private processQueue(): void {
    if (this.destroyed || this.busy) {
      return;
    }
    const event = this.queue.shift();
    if (!event) {
      return;
    }
    this.busy = true;
    this.playEvent(event);
    this.scene.time.delayedCall(this.eventDelay(), () => {
      this.busy = false;
      this.processQueue();
    });
  }

  private playEvent(event: BattleEvent): void {
    switch (event.type) {
      case 'attack': {
        const actor =
          this.partySprites.get(event.actorId) ?? this.enemySprites.get(event.actorId);
        const target =
          this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (event.missed) {
          if (target) {
            this.floatText(target.x, target.y - 64, 'MISS', '#c9cdd5', 22);
          }
          return;
        }
        if (actor) {
          const direction = this.partySprites.has(event.actorId) ? -1 : 1;
          this.scene.tweens.add({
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
            this.scene.cameras.main.shake(120, 0.004);
          }
        }
        return;
      }
      case 'heal': {
        const target =
          this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (target) {
          target.setAlpha(1);
          this.flash(target, 0xb8f0b0);
          this.floatText(
            target.x,
            target.y - 64,
            `+${event.amount}`,
            event.revived ? '#f5e6a8' : '#9be89b',
            26,
          );
        }
        return;
      }
      case 'status': {
        const target =
          this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (target) {
          this.flash(target, event.status === 'poison' ? 0xc4a7ff : 0xa8cae8);
        }
        return;
      }
      case 'status-damage': {
        const target =
          this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (target) {
          this.flash(target, 0xc4a7ff);
          this.floatText(target.x, target.y - 64, String(event.amount), '#c4a7ff', 24);
        }
        return;
      }
      case 'defeat': {
        const target =
          this.partySprites.get(event.targetId) ?? this.enemySprites.get(event.targetId);
        if (target) {
          this.scene.tweens.add({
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
            this.scene.tweens.add({ targets: label, alpha: 0, duration: 300 });
          }
        }
        return;
      }
      case 'escape':
        if (event.success) {
          this.scene.cameras.main.flash(240, 255, 255, 255);
        }
        return;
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
    this.scene.time.delayedCall(110, () => {
      target.clearTint();
    });
  }

  private floatText(
    x: number,
    y: number,
    text: string,
    color: string,
    size: number,
  ): void {
    const label = this.textPool.acquire();
    label
      .setText(text)
      .setStyle({
        fontFamily: this.fontFamily,
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
        stroke: '#0b0f1e',
        strokeThickness: 5,
      })
      .setPosition(x, y)
      .setOrigin(0.5)
      .setDepth(1000)
      .setAlpha(1)
      .setVisible(true);
    this.scene.tweens.add({
      targets: label,
      y: y - 46,
      alpha: 0,
      duration: 640,
      ease: 'Sine.easeOut',
      onComplete: () => {
        if (this.destroyed) {
          label.destroy();
          return;
        }
        label.setVisible(false);
        this.textPool.release(label);
      },
    });
  }
}
