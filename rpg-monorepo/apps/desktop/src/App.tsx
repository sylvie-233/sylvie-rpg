import { useEffect, useRef, useState } from 'react';

import { RpgBridge, createRpgGame } from '@sylvie/game';
import { RpgOverlay } from '@sylvie/ui';

/**
 * 桌面端应用外壳：Phaser 画布 + React 覆盖层 + RpgBridge。
 */
export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [bridge] = useState(() => new RpgBridge());

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const game = createRpgGame(container, bridge);
    return () => {
      game.destroy(true);
    };
  }, [bridge]);

  useEffect(() => {
    return () => {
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
