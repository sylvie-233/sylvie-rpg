import { useState } from 'react';

import type { SaveSummary } from '@sylvie/types';

import {
  Button,
  ConfirmDialog,
  EmptyHint,
  formatPlaytime,
  Icon,
  useTranslate,
  useTranslator,
} from '@sylvie/rpg-react';

export interface SaveSlotsPanelProps {
  slots: SaveSummary[];
  mode: 'load' | 'save';
  onLoad: (slot: number) => void;
  onSave?: (slot: number) => void;
  onDelete?: (slot: number) => void;
  autoSlotLabel?: string;
  /** 读取存档会替换当前进度，默认要求二次确认 */
  confirmLoad?: boolean;
}

interface PendingConfirm {
  message: string;
  action: () => void;
}

function slotLabel(
  slot: number,
  autoLabel: string,
  translate: (key: string, params?: Record<string, string | number>) => string,
): string {
  return slot === 0
    ? translate(autoLabel)
    : translate('存档 {slot}', { slot });
}

function slotDescription(
  slot: SaveSummary,
  translate: (key: string) => string,
): string {
  if (!slot.exists) {
    return translate('空存档位');
  }
  return `${slot.leaderName} · Lv.${slot.leaderLevel} · ${slot.locationName}`;
}

/** 通用存档槽面板；读写动作由游戏侧通过回调注入 */
export function SaveSlotsPanel({
  slots,
  mode,
  onLoad,
  onSave,
  onDelete,
  autoSlotLabel = '自动存档',
  confirmLoad = true,
}: SaveSlotsPanelProps) {
  const t = useTranslate();
  const translator = useTranslator();
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);

  const load = (slot: number): void => {
    if (!confirmLoad) {
      onLoad(slot);
      return;
    }
    setConfirm({
      message: t('读取{slot}会替换当前冒险进度，确定读取吗？', {
        slot: slotLabel(slot, autoSlotLabel, t),
      }),
      action: () => {
        onLoad(slot);
        setConfirm(null);
      },
    });
  };

  const save = (slot: number): void => {
    if (!onSave) {
      return;
    }
    const existing = slots.find((entry) => entry.slot === slot);
    if (existing?.exists) {
      setConfirm({
        message: t('{slot}已有记录，确定要覆盖吗？', {
          slot: slotLabel(slot, autoSlotLabel, t),
        }),
        action: () => {
          onSave(slot);
          setConfirm(null);
        },
      });
      return;
    }
    onSave(slot);
  };

  const remove = (slot: number): void => {
    if (!onDelete) {
      return;
    }
    setConfirm({
      message: t('确定删除{slot}吗？此操作无法撤销。', {
        slot: slotLabel(slot, autoSlotLabel, t),
      }),
      action: () => {
        onDelete(slot);
        setConfirm(null);
      },
    });
  };

  return (
    <div className="rpg-save-slots">
      {slots.map((slot) => (
        <article
          className={`rpg-save-card ${slot.exists ? '' : 'is-empty'} ${slot.slot === 0 ? 'is-auto' : ''}`}
          key={slot.slot}
        >
          <header>
            <span className="rpg-save-slot-label">
              <Icon name={slot.slot === 0 ? 'save' : 'quest'} size={22} />
              {slotLabel(slot.slot, autoSlotLabel, t)}
            </span>
            {slot.slot === 0 ? <span className="rpg-tag">{t('自动')}</span> : null}
          </header>
          {slot.exists ? (
            <>
              {slot.thumbnail ? (
                <img className="rpg-save-thumb" src={slot.thumbnail} alt="" draggable={false} />
              ) : null}
              <p className="rpg-save-main">{slotDescription(slot, t)}</p>
              <p className="rpg-save-sub">{t('队伍：{names}', { names: slot.partyNames.join(t('、')) })}</p>
              <p className="rpg-save-sub">
                {t('游戏时间')} {formatPlaytime(slot.playtime)} ·{' '}
                {translator.formatDate(slot.savedAt, {
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
              <p className="rpg-save-sub">{slot.mainQuestTitle}</p>
              <div className="rpg-save-actions">
                {mode === 'load' ? (
                  <Button variant="primary" onClick={() => load(slot.slot)}>
                    {t('读取')}
                  </Button>
                ) : slot.slot > 0 && onSave ? (
                  <Button variant="primary" onClick={() => save(slot.slot)}>
                    {t('覆盖保存')}
                  </Button>
                ) : (
                  <span className="rpg-save-readonly">{t('只读')}</span>
                )}
                {onDelete ? (
                  <Button variant="ghost" onClick={() => remove(slot.slot)}>
                    {t('删除')}
                  </Button>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <p className="rpg-save-main">{t('空存档位')}</p>
              <p className="rpg-save-sub">{t('还没有冒险记录。')}</p>
              {mode === 'save' && slot.slot > 0 && onSave ? (
                <div className="rpg-save-actions">
                  <Button variant="primary" onClick={() => save(slot.slot)}>
                    {t('保存到这里')}
                  </Button>
                </div>
              ) : (
                <EmptyHint>—</EmptyHint>
              )}
            </>
          )}
        </article>
      ))}
      {confirm ? (
        <ConfirmDialog
          message={confirm.message}
          onConfirm={confirm.action}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
    </div>
  );
}
