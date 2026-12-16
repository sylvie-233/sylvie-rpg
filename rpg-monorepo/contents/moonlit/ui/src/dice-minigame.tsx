import { useRef, useState } from 'react';

import { MiniGameRuntime } from '@sylvie/rpg-minigame';
import { DICE_MINI_GAME_PLUGIN } from '@sylvie/rpg-minigame-dice';
import type {
  DiceAction,
  DiceMiniGameConfig,
  DiceState,
  DiceViewState,
} from '@sylvie/rpg-minigame-dice';
import type { GameController, MiniGameView } from '@sylvie/types';

import { Button, Icon, Panel, useTranslate } from './ui-kit';

type DiceRuntime = MiniGameRuntime<DiceMiniGameConfig, DiceState, DiceAction, DiceViewState>;

function createDiceRuntime(mini: MiniGameView): DiceRuntime {
  return new MiniGameRuntime(
    DICE_MINI_GAME_PLUGIN,
    {
      id: mini.id,
      name: mini.name,
      ...(mini.description ? { description: mini.description } : {}),
      kind: mini.kind,
      config: mini.config,
    },
    { flags: mini.flags },
  );
}

/** 星灯骰子：本地驱动纯状态机，结果交给宿主 finishMiniGame 结算 */
export function DiceMiniGame({
  mini,
  controller,
}: {
  mini: MiniGameView;
  controller: GameController;
}) {
  const t = useTranslate();
  const runtimeRef = useRef<DiceRuntime | null>(null);
  if (!runtimeRef.current) {
    runtimeRef.current = createDiceRuntime(mini);
  }
  const runtime = runtimeRef.current;
  const [view, setView] = useState<DiceViewState>(() => runtime.getView());
  const [finished, setFinished] = useState(false);

  const dispatch = (action: DiceAction): void => {
    runtime.dispatch(action);
    const next = runtime.getView();
    setView(next);
    if (runtime.isFinished()) {
      setFinished(true);
    }
  };

  const settle = (): void => {
    controller.finishMiniGame(runtime.finish());
  };

  const leave = (): void => {
    if (!runtime.isFinished()) {
      runtime.dispatch({ type: 'leave' });
    }
    controller.finishMiniGame(runtime.finish());
  };

  const goldWon = view.wins * view.payout;

  return (
    <div className="rpg-dice-layer">
      <Panel className="rpg-dice-panel">
        <header className="rpg-dice-head">
          <div>
            <p className="rpg-menu-kicker">MINI GAME · DICE</p>
            <h2>{mini.name}</h2>
            <p>{mini.description ?? t('猜大小，押中即可赢得金币。')}</p>
          </div>
          <div className="rpg-dice-stake">
            <Icon name="silver-coin" size={20} />
            <span>
              {t('每回合奖励 {payout} G', { payout: view.payout })} ·{' '}
              {t('剩余 {count} 回合', { count: view.roundsRemaining })}
            </span>
          </div>
        </header>

        <div className="rpg-dice-stage" aria-live="polite">
          <div className={`rpg-dice-face${view.lastWin === false ? ' is-lose' : ''}`}>
            {view.lastRoll ?? '?'}
          </div>
          <div className="rpg-dice-meta">
            <span>{t('骰子面数 {sides}', { sides: view.diceSides })}</span>
            <span>
              {t('猜中 {wins} 次', { wins: view.wins })} · {t('猜错 {losses} 次', { losses: view.losses })}
            </span>
            {view.lastChoice ? (
              <span>
                {t('上次押注：{choice}', {
                  choice: view.lastChoice === 'high' ? t('大（4-6）') : t('小（1-3）'),
                })}{' '}
                · {view.lastWin ? t('押中！') : t('未中')}
              </span>
            ) : (
              <span>{t('选择押大或押小开始本回合。')}</span>
            )}
          </div>
        </div>

        {finished ? (
          <div className="rpg-dice-result">
            <strong>
              {view.finishReason === 'abandoned'
                ? t('已提前离开')
                : t('骰子游戏结束')}
            </strong>
            <span>
              {t('猜中 {wins} / {rounds} 回合，赢得 {gold} 金币。', {
                wins: view.wins,
                rounds: view.rounds,
                gold: goldWon,
              })}
            </span>
            <Button variant="primary" onClick={settle}>
              {t('收下金币并离开')}
            </Button>
          </div>
        ) : (
          <div className="rpg-dice-actions">
            <Button variant="primary" onClick={() => dispatch({ type: 'guess', choice: 'high' })}>
              {t('押大（4-6）')}
            </Button>
            <Button variant="primary" onClick={() => dispatch({ type: 'guess', choice: 'low' })}>
              {t('押小（1-3）')}
            </Button>
            <Button variant="ghost" onClick={leave}>
              {t('离开游戏厅')}
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}
