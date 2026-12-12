import { useState } from 'react';

import type { SaveSummary } from '@sylvie/types';

import { Button, ConfirmDialog, EmptyHint, formatDate, formatPlaytime, Icon } from '@sylvie/rpg-react';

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

function slotLabel(slot: number, autoLabel: string): string {
  return slot === 0 ? autoLabel : `存档 ${slot}`;
}

function slotDescription(slot: SaveSummary): string {
  if (!slot.exists) {
    return '空存档位';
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
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);

  const load = (slot: number): void => {
    if (!confirmLoad) {
      onLoad(slot);
      return;
    }
    setConfirm({
      message: `读取${slotLabel(slot, autoSlotLabel)}会替换当前冒险进度，确定读取吗？`,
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
        message: `${slotLabel(slot, autoSlotLabel)}已有记录，确定要覆盖吗？`,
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
      message: `确定删除${slotLabel(slot, autoSlotLabel)}吗？此操作无法撤销。`,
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
              {slotLabel(slot.slot, autoSlotLabel)}
            </span>
            {slot.slot === 0 ? <span className="rpg-tag">自动</span> : null}
          </header>
          {slot.exists ? (
            <>
              {slot.thumbnail ? (
                <img className="rpg-save-thumb" src={slot.thumbnail} alt="" draggable={false} />
              ) : null}
              <p className="rpg-save-main">{slotDescription(slot)}</p>
              <p className="rpg-save-sub">队伍：{slot.partyNames.join('、')}</p>
              <p className="rpg-save-sub">
                游戏时间 {formatPlaytime(slot.playtime)} · {formatDate(slot.savedAt)}
              </p>
              <p className="rpg-save-sub">{slot.mainQuestTitle}</p>
              <div className="rpg-save-actions">
                {mode === 'load' ? (
                  <Button variant="primary" onClick={() => load(slot.slot)}>
                    读取
                  </Button>
                ) : slot.slot > 0 && onSave ? (
                  <Button variant="primary" onClick={() => save(slot.slot)}>
                    覆盖保存
                  </Button>
                ) : (
                  <span className="rpg-save-readonly">只读</span>
                )}
                {onDelete ? (
                  <Button variant="ghost" onClick={() => remove(slot.slot)}>
                    删除
                  </Button>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <p className="rpg-save-main">空存档位</p>
              <p className="rpg-save-sub">还没有冒险记录。</p>
              {mode === 'save' && slot.slot > 0 && onSave ? (
                <div className="rpg-save-actions">
                  <Button variant="primary" onClick={() => save(slot.slot)}>
                    保存到这里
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
