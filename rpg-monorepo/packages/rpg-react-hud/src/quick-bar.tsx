import type { QuickSlotView } from '@sylvie/types';

import { Icon, useTranslate } from '@sylvie/rpg-react';

export interface QuickBarProps {
  slots: QuickSlotView[];
  onUse: (itemId: string) => void;
  disabled?: boolean;
  className?: string;
}

/** 场景快捷道具栏；数字键与点击都由上层绑定 */
export function QuickBar({ slots, onUse, disabled = false, className }: QuickBarProps) {
  const t = useTranslate();
  if (slots.length === 0) {
    return null;
  }
  return (
    <div
      className={`rpg-quickbar${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={t('快捷道具')}
    >
      {slots.map((slot, index) => (
        <button
          key={slot.item.id}
          type="button"
          className="rpg-quickbar-slot"
          disabled={disabled}
          title={t('{name} ×{count}（快捷键 {index}）', {
            name: slot.item.name,
            count: slot.count,
            index: index + 1,
          })}
          onClick={() => onUse(slot.item.id)}
        >
          <span className="rpg-quickbar-key">{index + 1}</span>
          <Icon name={slot.item.icon} size={24} />
          <span className="rpg-quickbar-count">×{slot.count}</span>
        </button>
      ))}
    </div>
  );
}
