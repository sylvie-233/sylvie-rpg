import { useEffect, useRef, useState } from 'react';

import {
  MAP_BGM,
  RpgBridge,
  captureGameThumbnail,
  createGameAudio,
  createRpgGame,
} from '@sylvie/game';
import { RpgOverlay } from '@sylvie/ui';

/**
 * 桌面端应用外壳：Phaser 画布 + React 覆盖层 + RpgBridge。
 */
export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [bridge] = useState(
    () =>
      new RpgBridge({
        audio: createGameAudio(),
        bgmForMap: (mapId) => MAP_BGM[mapId],
      }),
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const game = createRpgGame(container, bridge);
    bridge.setThumbnailProvider(() => captureGameThumbnail(game));
    return () => {
      bridge.setThumbnailProvider(null);
      game.destroy(true);
    };
  }, [bridge]);

  useEffect(() => {
    const unlock = (): void => bridge.unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      bridge.dispose();
    };
  }, [bridge]);

  return (
    <div className="sylvie-app">
      <div className="sylvie-stage">
        <div className="sylvie-canvas" ref={containerRef} />
        <RpgOverlay controller={bridge} />
      </div>
    </div>
  );
}
