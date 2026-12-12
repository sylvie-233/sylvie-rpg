import { SaveSlotsPanel as FrameworkSaveSlotsPanel } from '@sylvie/rpg-react-save';

import type { GameController, UiState } from '@sylvie/types';

/** 本作适配层：把 GameController 的存档动作注入通用存档面板 */
export function SaveSlotsPanel({
  state,
  controller,
  mode,
}: {
  state: UiState;
  controller: GameController;
  mode: 'load' | 'save';
}) {
  return (
    <FrameworkSaveSlotsPanel
      slots={state.saveSlots}
      mode={mode}
      onLoad={(slot) => {
        void controller.loadGame(slot);
      }}
      onSave={
        mode === 'save'
          ? (slot) => {
              void controller.saveGame(slot);
            }
          : undefined
      }
      onDelete={(slot) => {
        void controller.deleteSave(slot);
      }}
    />
  );
}
