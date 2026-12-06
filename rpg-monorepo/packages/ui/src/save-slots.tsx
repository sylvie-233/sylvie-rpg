import { useState } from 'react';

import type { GameController, SaveSummary, UiState } from '@sylvie/types';

import { Button, ConfirmDialog, EmptyHint, formatDate, formatPlaytime, Icon } from './ui-kit';

interface PendingConfirm {
  message: string;
  action: () => void;
}

function slotLabel(slot: number): string {
  return slot === 0 ? '自动存档' : `存档 ${slot}`;
}

function slotDescription(slot: SaveSummary): string {
  if (!slot.exists) {
    return '空存档位';
  }
  return `${slot.leaderName} · Lv.${slot.leaderLevel} · ${slot.locationName}`;
}

export function SaveSlotsPanel({
  state,
  controller,
  mode,
}: {
  state: UiState;
  controller: GameController;
  mode: 'load' | 'save';
}) {
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);

  const load = (slot: number): void => {
    void controller.loadGame(slot);
  };

  const save = (slot: number): void => {
    const existing = state.saveSlots.find((entry) => entry.slot === slot);
    if (existing?.exists) {
      setConfirm({
        message: `${slotLabel(slot)}已有记录，确定要覆盖吗？`,
        action: () => {
          void controller.saveGame(slot);
          setConfirm(null);
        },
      });
      return;
    }
    void controller.saveGame(slot);
  };

  const remove = (slot: number): void => {
    setConfirm({
      message: `确定删除${slotLabel(slot)}吗？此操作无法撤销。`,
      action: () => {
        void controller.deleteSave(slot);
        setConfirm(null);
      },
    });
  };

  return (
    <div className="rpg-save-slots">
      {state.saveSlots.map((slot) => (
        <article
          className={`rpg-save-card ${slot.exists ? '' : 'is-empty'} ${slot.slot === 0 ? 'is-auto' : ''}`}
          key={slot.slot}
        >
          <header>
            <span className="rpg-save-slot-label">
              <Icon name={slot.slot === 0 ? 'save' : 'quest'} size={22} />
              {slotLabel(slot.slot)}
            </span>
            {slot.slot === 0 ? <span className="rpg-tag">自动</span> : null}
          </header>
          {slot.exists ? (
            <>
              <p className="rpg-save-main">{slotDescription(slot)}</p>
              <p className="rpg-save-sub">
                队伍：{slot.partyNames.join('、')}
              </p>
              <p className="rpg-save-sub">
                游戏时间 {formatPlaytime(slot.playtime)} · {formatDate(slot.savedAt)}
              </p>
              <p className="rpg-save-sub">{slot.mainQuestTitle}</p>
              <div className="rpg-save-actions">
                {mode === 'load' ? (
                  <Button variant="primary" onClick={() => load(slot.slot)}>
                    读取
                  </Button>
                ) : slot.slot > 0 ? (
                  <Button variant="primary" onClick={() => save(slot.slot)}>
                    {slot.exists ? '覆盖保存' : '保存'}
                  </Button>
                ) : (
                  <span className="rpg-save-readonly">只读</span>
                )}
                <Button variant="ghost" onClick={() => remove(slot.slot)}>
                  删除
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="rpg-save-main">空存档位</p>
              <p className="rpg-save-sub">还没有冒险记录。</p>
              {mode === 'save' && slot.slot > 0 ? (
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
