import { useState } from 'react';

import type { GameController, UiState } from '@sylvie/types';

import { SaveSlotsPanel } from './save-slots';
import { Button, formatPlaytime, Modal, Portrait } from './ui-kit';

export function GameOverScreen({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const [showLoad, setShowLoad] = useState(false);

  return (
    <div className="rpg-gameover-layer">
      <div className="rpg-gameover">
        <p className="rpg-menu-kicker">THE PARTY HAS FALLEN</p>
        <h1>全灭</h1>
        <div className="rpg-gameover-party">
          {state.party.map((member) => (
            <div key={member.id} className="rpg-gameover-member">
              <Portrait name={member.portrait} size={58} />
              <span>{member.name}</span>
            </div>
          ))}
        </div>
        <p className="rpg-gameover-text">
          月光被黑暗遮蔽了……但旅途尚未结束。
          <br />
          读取存档，或回到标题重新出发。
        </p>
        <p className="rpg-muted">
          {state.locationName} · 游戏时间 {formatPlaytime(state.playtime)}
        </p>
        <div className="rpg-gameover-actions">
          <Button variant="primary" onClick={() => setShowLoad(true)}>
            读取存档
          </Button>
          <Button variant="ghost" onClick={() => controller.returnToTitle()}>
            回到标题
          </Button>
        </div>
      </div>

      {showLoad ? (
        <Modal title="读取存档" onClose={() => setShowLoad(false)} wide>
          <SaveSlotsPanel state={state} controller={controller} mode="load" />
        </Modal>
      ) : null}
    </div>
  );
}
