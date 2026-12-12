import { DialogueBox as FrameworkDialogueBox } from '@sylvie/rpg-react-dialogue';

import type { GameController, UiState } from '@sylvie/types';

/** 本作适配层：把 RpgBridge 的对话动作注入通用对话框 */
export function DialogueBox({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  if (!state.dialogue) {
    return null;
  }
  return (
    <FrameworkDialogueBox
      dialogue={state.dialogue}
      textSpeed={state.settings.textSpeed}
      onAdvance={() => controller.advanceDialogue()}
      onChoose={(index) => controller.chooseDialogue(index)}
    />
  );
}
