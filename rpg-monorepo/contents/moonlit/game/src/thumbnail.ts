import type Phaser from 'phaser';

/** 从 Phaser 渲染器抓取一帧并缩成存档缩略图（data URL） */
export function captureGameThumbnail(
  game: Phaser.Game,
  width = 240,
  height = 135,
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string | null): void => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    try {
      game.renderer.snapshot(
        (snapshot) => {
          if (!(snapshot instanceof HTMLImageElement)) {
            finish(null);
            return;
          }
          const draw = (): void => {
            try {
              const canvas = document.createElement('canvas');
              canvas.width = width;
              canvas.height = height;
              const context = canvas.getContext('2d');
              if (!context) {
                finish(null);
                return;
              }
              context.drawImage(snapshot, 0, 0, width, height);
              finish(canvas.toDataURL('image/jpeg', 0.7));
            } catch {
              finish(null);
            }
          };
          if (snapshot.complete) {
            draw();
          } else {
            snapshot.addEventListener('load', draw, { once: true });
            snapshot.addEventListener('error', () => finish(null), { once: true });
          }
        },
        'image/jpeg',
        0.7,
      );
    } catch {
      finish(null);
    }
  });
}
