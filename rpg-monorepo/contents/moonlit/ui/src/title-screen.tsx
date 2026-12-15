import { useState } from 'react';

import type { GameController, UiState } from '@sylvie/types';

import { SaveSlotsPanel } from './save-slots';
import { SettingsPanel } from './settings-panel';
import { Button, ConfirmDialog, Modal, useTranslate } from './ui-kit';

type TitleModal = 'load' | 'settings' | null;

export function TitleScreen({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const [modal, setModal] = useState<TitleModal>(null);
  const [confirmNewGame, setConfirmNewGame] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const t = useTranslate();
  const branding = state.branding;
  const title = branding?.title ?? t('月影物语');
  const subtitle = branding?.subtitle;
  const tagline = branding?.tagline?.length
    ? branding.tagline
    : [
        t('风见村的守护水晶黯淡了。'),
        t('循着月光，踏上夺回「月之泪」的旅程。'),
      ];

  const startNewGame = (): void => {
    setConfirmNewGame(false);
    controller.newGame();
  };

  const requestNewGame = (): void => {
    if (state.hasSaves) {
      setConfirmNewGame(true);
      return;
    }
    startNewGame();
  };

  if (!state.ready) {
    return (
      <div className="rpg-title-screen">
        <div className="rpg-title-loading">{t('正在唤醒月光…')}</div>
      </div>
    );
  }

  return (
    <div className="rpg-title-screen">
      <div className="rpg-title-vignette" />
      <div className="rpg-title-content">
        <p className="rpg-title-kicker">{branding?.kicker ?? 'MOONLIT TALE'}</p>
        <h1 className="rpg-title-logo">
          {title}
          {subtitle ? <span>{subtitle}</span> : null}
        </h1>
        <p className="rpg-title-sub">
          {tagline.map((line, index) => (
            <span key={index}>
              {index > 0 ? <br /> : null}
              {line}
            </span>
          ))}
        </p>
        <div className="rpg-title-menu">
          <Button
            variant="primary"
            className="rpg-title-button"
            disabled={!state.hasSaves}
            onClick={() => {
              void controller.continueGame();
            }}
          >
            {t('继续游戏')}
          </Button>
          <Button className="rpg-title-button" onClick={requestNewGame}>
            {t('新的旅程')}
          </Button>
          <Button
            className="rpg-title-button"
            disabled={!state.hasSaves}
            onClick={() => setModal('load')}
          >
            {t('读取存档')}
          </Button>
          <Button className="rpg-title-button" onClick={() => setModal('settings')}>
            {t('设置')}
          </Button>
          <Button
            variant="ghost"
            className="rpg-title-button"
            onClick={() => setConfirmExit(true)}
          >
            {t('退出游戏')}
          </Button>
        </div>
        <p className="rpg-title-tip">
          {t('方向键 / WASD 移动 · 空格 / 回车 交互 · Esc 菜单')}
        </p>
      </div>

      <footer className="rpg-title-footer">
        <span>v0.1.0</span>
        <span>{t('脚本生成像素素材 · Electron + Phaser + React')}</span>
      </footer>

      {modal === 'load' ? (
        <Modal title={t('读取存档')} onClose={() => setModal(null)} wide>
          <SaveSlotsPanel state={state} controller={controller} mode="load" />
        </Modal>
      ) : null}
      {modal === 'settings' ? (
        <Modal title={t('设置')} onClose={() => setModal(null)}>
          <SettingsPanel state={state} controller={controller} />
        </Modal>
      ) : null}
      {confirmNewGame ? (
        <ConfirmDialog
          message={t('开始新的旅程不会删除已有存档。确定现在出发吗？')}
          confirmLabel={t('启程')}
          onConfirm={startNewGame}
          onCancel={() => setConfirmNewGame(false)}
        />
      ) : null}
      {confirmExit ? (
        <ConfirmDialog
          message={t('确定要退出游戏吗？')}
          confirmLabel={t('退出')}
          onConfirm={() => {
            setConfirmExit(false);
            window.close();
          }}
          onCancel={() => setConfirmExit(false)}
        />
      ) : null}
    </div>
  );
}
