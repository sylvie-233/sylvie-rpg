import type { BattleSpeed, GameController, TextSpeed, UiState } from '@sylvie/types';

import { Button } from './ui-kit';

const TEXT_SPEEDS: { value: TextSpeed; label: string }[] = [
  { value: 'slow', label: '慢' },
  { value: 'normal', label: '标准' },
  { value: 'fast', label: '快' },
];

const BATTLE_SPEEDS: { value: BattleSpeed; label: string }[] = [
  { value: 'slow', label: '慢' },
  { value: 'normal', label: '标准' },
  { value: 'fast', label: '快' },
];

export function SettingsPanel({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  return (
    <div className="rpg-settings">
      <div className="rpg-setting-row">
        <div>
          <strong>文字速度</strong>
          <p>对话打字机的显示速度。</p>
        </div>
        <div className="rpg-segmented">
          {TEXT_SPEEDS.map((option) => (
            <Button
              key={option.value}
              variant={state.settings.textSpeed === option.value ? 'primary' : 'ghost'}
              onClick={() => controller.setTextSpeed(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>
      <div className="rpg-setting-row">
        <div>
          <strong>战斗演出速度</strong>
          <p>攻击、受击与伤害数字的动画节奏。</p>
        </div>
        <div className="rpg-segmented">
          {BATTLE_SPEEDS.map((option) => (
            <Button
              key={option.value}
              variant={state.settings.battleSpeed === option.value ? 'primary' : 'ghost'}
              onClick={() => controller.setBattleSpeed(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>
      <div className="rpg-setting-row">
        <div>
          <strong>音频</strong>
          <p>本期暂未接入 BGM 与音效，后续版本开放。</p>
        </div>
        <span className="rpg-tag">开发中</span>
      </div>
    </div>
  );
}
