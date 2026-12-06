import { useCallback, useSyncExternalStore } from 'react';

import type { GameController, UiState } from '@sylvie/types';

/** 订阅任意实现 GameController 的游戏状态容器 */
export function useGameController(controller: GameController): UiState {
  const subscribe = useCallback(
    (listener: () => void) => controller.subscribe(listener),
    [controller],
  );
  const getSnapshot = useCallback(() => controller.getState(), [controller]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
