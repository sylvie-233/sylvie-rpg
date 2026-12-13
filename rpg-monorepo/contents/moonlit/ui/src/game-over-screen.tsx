import { useState } from 'react';

import type { GameController, UiState } from '@sylvie/types';

import { SaveSlotsPanel } from './save-slots';
import {
  Button,
  ConfirmDialog,
  formatPlaytime,
  Modal,
  Portrait,
  useTranslate,
} from './ui-kit';

export function GameOverScreen({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const t = useTranslate();
  const [showLoad, setShowLoad] = useState(false);
  const [confirmTitle, setConfirmTitle] = useState(false);

  return (
    <div className="rpg-gameover-layer">
      <div className="rpg-gameover">
        <p className="rpg-menu-kicker">THE PARTY HAS FALLEN</p>
        <h1>{t('全灭')}</h1>
        <div className="rpg-gameover-party">
          {state.party.map((member) => (
            <div key={member.id} className="rpg-gameover-member">
              <Portrait name={member.portrait} size={58} />
              <span>{member.name}</span>
            </div>
          ))}
        </div>
        <p className="rpg-gameover-text">
          {t('月光被黑暗遮蔽了……但旅途尚未结束。')}
          <br />
          {t('读取存档，或回到标题重新出发。')}
        </p>
        <p className="rpg-muted">
          {state.locationName} · {t('游戏时间')} {formatPlaytime(state.playtime)}
        </p>
        <div className="rpg-gameover-actions">
          <Button variant="primary" onClick={() => setShowLoad(true)}>
            {t('读取存档')}
          </Button>
          <Button variant="ghost" onClick={() => setConfirmTitle(true)}>
            {t('回到标题')}
          </Button>
        </div>
      </div>

      {showLoad ? (
        <Modal title={t('读取存档')} onClose={() => setShowLoad(false)} wide>
          <SaveSlotsPanel state={state} controller={controller} mode="load" />
        </Modal>
      ) : null}

      {confirmTitle ? (
        <ConfirmDialog
          message={t('确定回到标题画面吗？当前战斗进度将会丢失。')}
          onConfirm={() => {
            setConfirmTitle(false);
            controller.returnToTitle();
          }}
          onCancel={() => setConfirmTitle(false)}
        />
      ) : null}
    </div>
  );
}
