import { useEffect, useState } from 'react';

import { keyLabel } from '@sylvie/rpg-input';
import type { BindingConflict } from '@sylvie/rpg-input';

import { Button, useTranslate } from '@sylvie/rpg-react';

export const DEFAULT_ACTION_LABELS: Record<string, string> = {
  up: '上',
  down: '下',
  left: '左',
  right: '右',
  confirm: '确认 / 交互',
  cancel: '取消',
  menu: '菜单',
};

export interface KeyBindingPanelProps {
  bindings: Record<string, string[]>;
  conflicts: BindingConflict[];
  actionLabels?: Record<string, string>;
  onChange: (action: string, keys: string[]) => void;
  onReset: () => void;
}

/** 通用按键重映射面板：点击“添加按键”后按下任意键即可绑定。 */
export function KeyBindingPanel({
  bindings,
  conflicts,
  actionLabels = DEFAULT_ACTION_LABELS,
  onChange,
  onReset,
}: KeyBindingPanelProps) {
  const t = useTranslate();
  const [capturing, setCapturing] = useState<string | null>(null);

  useEffect(() => {
    if (!capturing) {
      return undefined;
    }
    const handler = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) {
        return;
      }
      if (event.code === 'Escape') {
        setCapturing(null);
        return;
      }
      const current = bindings[capturing] ?? [];
      onChange(capturing, [...new Set([...current, event.code])]);
      setCapturing(null);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [bindings, capturing, onChange]);

  const actionNames = Object.keys(bindings);

  return (
    <div className="rpg-keybindings">
      <div className="rpg-keybindings-head">
        <div>
          <strong>{t('按键绑定')}</strong>
          <p>{t('点击添加后按下新按键；Esc 取消当前绑定。')}</p>
        </div>
        <Button variant="ghost" onClick={onReset}>
          {t('恢复默认')}
        </Button>
      </div>

      {actionNames.length === 0 ? (
        <p className="rpg-muted">{t('当前没有可配置的动作。')}</p>
      ) : (
        <div className="rpg-keybinding-list">
          {actionNames.map((action) => {
            const keys = bindings[action] ?? [];
            const isCapturing = capturing === action;
            return (
              <div className="rpg-keybinding-row" key={action}>
                <span className="rpg-keybinding-action">
                  {t(actionLabels[action] ?? action)}
                  <small>{action}</small>
                </span>
                <div className="rpg-keybinding-keys">
                  {keys.length === 0 ? (
                    <span className="rpg-tag is-missing">{t('未绑定')}</span>
                  ) : (
                    keys.map((key) => (
                      <span className="rpg-key-chip" key={key}>
                        {keyLabel(key)}
                        <button
                          type="button"
                          title={t('移除 {key}', { key: keyLabel(key) })}
                          onClick={() =>
                            onChange(
                              action,
                              keys.filter((entry) => entry !== key),
                            )
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))
                  )}
                  <Button
                    variant={isCapturing ? 'primary' : 'ghost'}
                    onClick={() => setCapturing(isCapturing ? null : action)}
                  >
                    {isCapturing ? t('请按键…') : t('+ 按键')}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {conflicts.length > 0 ? (
        <div className="rpg-keybinding-conflicts">
          {conflicts.map((conflict) => (
            <p key={conflict.key}>
              {t('冲突：{key} 同时绑定到 {actions}', {
                key: keyLabel(conflict.key),
                actions: conflict.actions
                  .map((action) => t(actionLabels[action] ?? action))
                  .join(t('、')),
              })}
            </p>
          ))}
        </div>
      ) : (
        <p className="rpg-muted">{t('没有按键冲突。')}</p>
      )}
    </div>
  );
}
