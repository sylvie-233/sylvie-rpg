import {
  KeyBindingPanel,
  SettingsPanel as FrameworkSettingsPanel,
} from '@sylvie/rpg-react-settings';

import type { AudioGroup, GameController, UiState } from '@sylvie/types';

import { Button } from './ui-kit';

const VOLUME_ROWS: { group: AudioGroup; label: string; key: keyof UiState['settings'] }[] = [
  { group: 'master', label: '主音量', key: 'masterVolume' },
  { group: 'bgm', label: 'BGM', key: 'bgmVolume' },
  { group: 'sfx', label: '音效', key: 'sfxVolume' },
  { group: 'voice', label: '语音', key: 'voiceVolume' },
];

function AudioSettings({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  return (
    <div className="rpg-audio-settings">
      <div className="rpg-setting-row">
        <div>
          <strong>音频</strong>
          <p>首次点击或按键后解锁播放；BGM 与音效由程序化合成。</p>
        </div>
        <Button
          variant={state.settings.muted ? 'primary' : 'ghost'}
          onClick={() => controller.setMuted(!state.settings.muted)}
        >
          {state.settings.muted ? '已静音' : '静音'}
        </Button>
      </div>
      {VOLUME_ROWS.map((row) => {
        const value = Number(state.settings[row.key]) || 0;
        return (
          <div className="rpg-setting-row rpg-volume-row" key={row.group}>
            <label htmlFor={`volume-${row.group}`}>{row.label}</label>
            <input
              id={`volume-${row.group}`}
              type="range"
              min={0}
              max={100}
              value={Math.round(value * 100)}
              onChange={(event) =>
                controller.setAudioVolume(row.group, Number(event.target.value) / 100)
              }
              disabled={state.settings.muted}
            />
            <span className="rpg-volume-value">{Math.round(value * 100)}%</span>
          </div>
        );
      })}
    </div>
  );
}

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
      audioSlot={<AudioSettings state={state} controller={controller} />}
      inputSlot={
        state.bindings ? (
          <KeyBindingPanel
            bindings={state.bindings.actions}
            conflicts={state.bindings.conflicts}
            onChange={(action, keys) => controller.setInputBinding(action, keys)}
            onReset={() => controller.resetInputBindings()}
          />
        ) : null
      }
    />
  );
}
