import { SettingsPanel as FrameworkSettingsPanel } from '@sylvie/rpg-react';

import type { GameController, UiState } from '@sylvie/types';

/** 本作适配层：把设置动作注入通用设置面板 */
export function SettingsPanel({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  return (
    <FrameworkSettingsPanel
      textSpeed={state.settings.textSpeed}
      battleSpeed={state.settings.battleSpeed}
      onTextSpeed={(speed) => controller.setTextSpeed(speed)}
      onBattleSpeed={(speed) => controller.setBattleSpeed(speed)}
      audioSlot={
        <div className="rpg-setting-row">
          <div>
            <strong>音频</strong>
            <p>本期暂未接入 BGM 与音效，后续版本开放。</p>
          </div>
          <span className="rpg-tag">开发中</span>
        </div>
      }
    />
  );
}
