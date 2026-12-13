import {
  KeyBindingPanel,
  SettingsPanel as FrameworkSettingsPanel,
} from '@sylvie/rpg-react-settings';

import type { AudioGroup, GameController, UiState } from '@sylvie/types';

import { Button, useTranslate } from './ui-kit';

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
  const t = useTranslate();
  return (
    <div className="rpg-audio-settings">
      <div className="rpg-setting-row">
        <div>
          <strong>{t('音频')}</strong>
          <p>{t('首次点击或按键后解锁播放；BGM 与音效由程序化合成。')}</p>
        </div>
        <Button
          variant={state.settings.muted ? 'primary' : 'ghost'}
          onClick={() => controller.setMuted(!state.settings.muted)}
        >
          {state.settings.muted ? t('已静音') : t('静音')}
        </Button>
      </div>
      {VOLUME_ROWS.map((row) => {
        const value = Number(state.settings[row.key]) || 0;
        return (
          <div className="rpg-setting-row rpg-volume-row" key={row.group}>
            <label htmlFor={`volume-${row.group}`}>{t(row.label)}</label>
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

function DifficultySettings({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const t = useTranslate();
  const difficulties = state.difficulties ?? [];
  if (difficulties.length === 0) {
    return null;
  }
  const active = difficulties.find(
    (difficulty) => difficulty.id === state.settings.difficultyId,
  );
  return (
    <div className="rpg-setting-row">
      <div>
        <strong>{t('难度')}</strong>
        <p>{active?.description ? t(active.description) : t('影响敌人属性与奖励倍率。')}</p>
      </div>
      <div className="rpg-segmented">
        {difficulties.map((difficulty) => (
          <Button
            key={difficulty.id}
            variant={
              state.settings.difficultyId === difficulty.id ? 'primary' : 'ghost'
            }
            onClick={() => controller.setDifficulty(difficulty.id)}
          >
            {difficulty.name}
          </Button>
        ))}
      </div>
    </div>
  );
}

function AccessibilitySettings({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const t = useTranslate();
  return (
    <div className="rpg-audio-settings">
      <div className="rpg-setting-row">
        <div>
          <strong>{t('界面文字大小')}</strong>
          <p>{t('调整菜单、对话与 HUD 的文字尺寸。')}</p>
        </div>
        <div className="rpg-segmented">
          {(
            [
              ['small', '小'],
              ['normal', '标准'],
              ['large', '大'],
            ] as const
          ).map(([scale, label]) => (
            <Button
              key={scale}
              variant={state.settings.uiScale === scale ? 'primary' : 'ghost'}
              onClick={() => controller.setUiScale(scale)}
            >
              {t(label)}
            </Button>
          ))}
        </div>
      </div>
      <div className="rpg-setting-row">
        <div>
          <strong>{t('减少动效')}</strong>
          <p>{t('关闭界面过渡与闪烁动画，战斗演出速度仍由上方控制。')}</p>
        </div>
        <Button
          variant={state.settings.reducedMotion ? 'primary' : 'ghost'}
          onClick={() => controller.setReducedMotion(!state.settings.reducedMotion)}
        >
          {state.settings.reducedMotion ? t('已开启') : t('关闭')}
        </Button>
      </div>
      <div className="rpg-setting-row">
        <div>
          <strong>{t('高对比度')}</strong>
          <p>{t('提高文字与背景对比，便于低视力环境阅读。')}</p>
        </div>
        <Button
          variant={state.settings.highContrast ? 'primary' : 'ghost'}
          onClick={() => controller.setHighContrast(!state.settings.highContrast)}
        >
          {state.settings.highContrast ? t('已开启') : t('关闭')}
        </Button>
      </div>
    </div>
  );
}

function LanguageSettings({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const t = useTranslate();
  const locales = state.locales ?? [];
  if (locales.length <= 1) {
    return null;
  }
  return (
    <div className="rpg-setting-row">
      <div>
        <strong>{t('语言')}</strong>
        <p>{t('选择界面与内容文本语言。')}</p>
      </div>
      <div className="rpg-segmented">
        {locales.map((locale) => (
          <Button
            key={locale.id}
            variant={state.settings.localeId === locale.id ? 'primary' : 'ghost'}
            onClick={() => controller.setLocale(locale.id)}
          >
            {locale.name}
          </Button>
        ))}
      </div>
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
      accessibilitySlot={
        <>
          <LanguageSettings state={state} controller={controller} />
          <DifficultySettings state={state} controller={controller} />
          <AccessibilitySettings state={state} controller={controller} />
        </>
      }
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
