import { useState } from 'react';

import type { GameController, UiState } from '@sylvie/types';

import { Button, ConfirmDialog, formatPlaytime, Icon, useTranslate } from './ui-kit';

export function EndingScreen({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const t = useTranslate();
  const [confirmTitle, setConfirmTitle] = useState(false);
  const [confirmPlus, setConfirmPlus] = useState(false);
  const ending = state.ending;
  if (!ending) {
    return null;
  }

  return (
    <div className="rpg-ending-layer">
      <div className="rpg-ending-moon" />
      <div className="rpg-ending">
        <p className="rpg-menu-kicker">
          {state.branding?.kicker ?? 'MOONLIT TALE'} · FIN
        </p>
        <h1>{ending.title}</h1>
        <div className="rpg-ending-text">
          {ending.paragraphs.map((paragraph, index) =>
            paragraph ? <p key={index}>{paragraph}</p> : <br key={index} />,
          )}
        </div>
        <div className="rpg-ending-stats">
          <div>
            <Icon name="moon-crystal" size={30} />
            <span>{t('通关时间')}</span>
            <strong>{formatPlaytime(ending.stats.playtime)}</strong>
          </div>
          <div>
            <Icon name="quest" size={30} />
            <span>{t('完成任务')}</span>
            <strong>{ending.stats.questsCompleted}</strong>
          </div>
          <div>
            <Icon name="silver-coin" size={30} />
            <span>{t('最终金币')}</span>
            <strong>{ending.stats.gold} G</strong>
          </div>
          <div>
            <Icon name="life-amulet" size={30} />
            <span>{t('队长等级')}</span>
            <strong>Lv.{ending.stats.leaderLevel}</strong>
          </div>
        </div>
        <div className="rpg-ending-actions">
          <Button variant="primary" onClick={() => setConfirmPlus(true)}>
            {t('继承冒险 · 二周目')}
          </Button>
          <Button variant="ghost" onClick={() => setConfirmTitle(true)}>
            {t('回到标题')}
          </Button>
        </div>
      </div>

      {confirmPlus ? (
        <ConfirmDialog
          message={t('继承等级、装备、背包、金币、成就与图鉴，从初始村庄开始二周目吗？')}
          onConfirm={() => {
            setConfirmPlus(false);
            controller.newGamePlus();
          }}
          onCancel={() => setConfirmPlus(false)}
        />
      ) : null}

      {confirmTitle ? (
        <ConfirmDialog
          message={t('确定回到标题画面吗？')}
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
