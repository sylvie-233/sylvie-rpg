import { useCallback, useSyncExternalStore } from 'react';

import type { GameController, UiState } from '@sylvie/types';

/** 订阅 RpgBridge 的不可变 UI 快照 */
export function useGameController(controller: GameController): UiState {
  const subscribe = useCallback(
    (listener: () => void) => controller.subscribe(listener),
    [controller],
  );
  const getSnapshot = useCallback(() => controller.getState(), [controller]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
