import type { ReactNode } from 'react';

import type { BattleSpeed, TextSpeed } from '@sylvie/types';

import { Button, useTranslate } from '@sylvie/rpg-react';

const SPEEDS: { value: TextSpeed; label: string }[] = [
  { value: 'slow', label: '慢' },
  { value: 'normal', label: '标准' },
  { value: 'fast', label: '快' },
];

export interface SettingsPanelProps {
  textSpeed: TextSpeed;
  battleSpeed: BattleSpeed;
  onTextSpeed: (speed: TextSpeed) => void;
  onBattleSpeed: (speed: BattleSpeed) => void;
  /** 注入界面缩放/高对比/减少动效等无障碍设置 */
  accessibilitySlot?: ReactNode;
  /** 替换“音频”行；不同项目可注入自己的音频设置 */
  audioSlot?: ReactNode;
  /** 注入按键重映射等输入设置 */
  inputSlot?: ReactNode;
}

/** 通用文字/战斗演出速度设置 */
export function SettingsPanel({
  textSpeed,
  battleSpeed,
  onTextSpeed,
  onBattleSpeed,
  accessibilitySlot,
  audioSlot,
  inputSlot,
}: SettingsPanelProps) {
  const t = useTranslate();
  return (
    <div className="rpg-settings">
      <div className="rpg-setting-row">
        <div>
          <strong>{t('文字速度')}</strong>
          <p>{t('对话打字机的显示速度。')}</p>
        </div>
        <div className="rpg-segmented">
          {SPEEDS.map((option) => (
            <Button
              key={option.value}
              variant={textSpeed === option.value ? 'primary' : 'ghost'}
              onClick={() => onTextSpeed(option.value)}
            >
              {t(option.label)}
            </Button>
          ))}
        </div>
      </div>
      <div className="rpg-setting-row">
        <div>
          <strong>{t('战斗演出速度')}</strong>
          <p>{t('攻击、受击与伤害数字的动画节奏。')}</p>
        </div>
        <div className="rpg-segmented">
          {SPEEDS.map((option) => (
            <Button
              key={option.value}
              variant={battleSpeed === option.value ? 'primary' : 'ghost'}
              onClick={() => onBattleSpeed(option.value)}
            >
              {t(option.label)}
            </Button>
          ))}
        </div>
      </div>
      {accessibilitySlot}
      {audioSlot ?? (
        <div className="rpg-setting-row">
          <div>
            <strong>{t('音频')}</strong>
            <p>{t('由具体项目提供 BGM / 音效设置。')}</p>
          </div>
          <span className="rpg-tag">{t('可扩展')}</span>
        </div>
      )}
      {inputSlot}
    </div>
  );
}
