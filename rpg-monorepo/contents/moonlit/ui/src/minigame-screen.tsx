import { useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';

import { MiniGameRuntime } from '@sylvie/rpg-minigame';
import { FISHING_MINI_GAME_PLUGIN } from '@sylvie/rpg-minigame-fishing';
import type {
  FishingAction,
  FishingMiniGameConfig,
  FishingState,
  FishingViewState,
} from '@sylvie/rpg-minigame-fishing';
import type {
  GameController,
  ItemDef,
  MiniGameResult,
  MiniGameView,
  UiState,
} from '@sylvie/types';

import { minigameAssetUrl } from './assets';
import { DiceMiniGame } from './dice-minigame';
import { Button, EmptyHint, Icon, Panel, useTranslate } from './ui-kit';

function estimatedSellPrice(item: ItemDef): number {
  return Math.max(1, Math.floor(item.price * 0.5));
}

function difficultyStars(difficulty: number): string {
  const level = Math.max(1, Math.min(5, Math.round(difficulty)));
  return '★'.repeat(level) + '☆'.repeat(5 - level);
}

export interface MiniGameRendererProps {
  mini: MiniGameView;
  controller: GameController;
}

export type MiniGameRenderer = ComponentType<MiniGameRendererProps>;

/** 小游戏 kind → React 渲染器登记表；新增插件时调用 registerMiniGameRenderer 即可 */
const MINIGAME_RENDERERS: Record<string, MiniGameRenderer> = {
  fishing: FishingMiniGame,
  dice: DiceMiniGame,
};

/** 注册/覆盖某个小游戏 kind 的 React 渲染器（在游戏 UI 层调用，无需修改框架包） */
export function registerMiniGameRenderer(
  kind: string,
  renderer: MiniGameRenderer,
): void {
  const normalized = kind.trim();
  if (!normalized) {
    throw new Error('小游戏 kind 不能为空');
  }
  MINIGAME_RENDERERS[normalized] = renderer;
}

/** 列出当前已注册的小游戏渲染器 kind */
export function listMiniGameRenderers(): string[] {
  return Object.keys(MINIGAME_RENDERERS).sort();
}

/**
 * 小游戏覆盖层：按 `minigame.kind` 选择具体渲染器。
 */
export function MiniGameScreen({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const mini = state.minigame;
  if (!mini) {
    return null;
  }
  const Renderer = MINIGAME_RENDERERS[mini.kind];
  if (!Renderer) {
    return <UnsupportedMiniGame mini={mini} controller={controller} />;
  }
  return <Renderer key={mini.id} mini={mini} controller={controller} />;
}

function UnsupportedMiniGame({
  mini,
  controller,
}: {
  mini: MiniGameView;
  controller: GameController;
}) {
  const t = useTranslate();
  return (
    <div className="rpg-minigame-layer rpg-fishing-layer">
      <div className="rpg-fishing-panel rpg-fishing-unsupported">
        <Icon name="buff" size={42} />
        <h2>{mini.name}</h2>
        <p>{t('未知小游戏类型：{kind}', { kind: mini.kind })}</p>
        <Button
          variant="primary"
          onClick={() =>
            controller.finishMiniGame({ outcome: 'abandoned', rewards: [] })
          }
        >
          {t('返回')}
        </Button>
      </div>
    </div>
  );
}

function FishingMiniGame({
  mini,
  controller,
}: {
  mini: MiniGameView;
  controller: GameController;
}) {
  const t = useTranslate();
  const runtimeRef = useRef<MiniGameRuntime<
    FishingMiniGameConfig,
    FishingState,
    FishingAction,
    FishingViewState
  > | null>(null);
  if (!runtimeRef.current) {
    runtimeRef.current = new MiniGameRuntime(
      FISHING_MINI_GAME_PLUGIN,
      {
        id: mini.id,
        name: mini.name,
        ...(mini.description ? { description: mini.description } : {}),
        kind: mini.kind,
        config: mini.config,
      },
      { rng: Math.random, flags: mini.flags ?? {} },
    );
  }
  const runtime = runtimeRef.current;
  const [, setVersion] = useState(0);
  const finishLockRef = useRef(false);
  const bump = (): void => setVersion((value) => value + 1);

  const view = runtime.getView();
  const result = runtime.getResult();
  const config = runtime.config;
  const items = mini.items;
  const background = minigameAssetUrl('fishing-lake');

  const finishGame = (value: MiniGameResult): void => {
    if (finishLockRef.current) {
      return;
    }
    finishLockRef.current = true;
    controller.finishMiniGame(value);
  };

  // 时间推进：只在需要计时的阶段驱动 rAF，避免待机/结算时无效重绘
  useEffect(() => {
    let raf = 0;
    let last = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const loop = (now: number): void => {
      const delta = Math.min(120, Math.max(0, now - last));
      last = now;
      const phase = runtime.getView().phase;
      if (phase === 'waiting' || phase === 'bite' || phase === 'reeling') {
        runtime.tick(delta);
        setVersion((value) => value + 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [runtime]);

  // 键盘操作：空格 / 回车推进主操作，Esc 收竿离开
  useEffect(() => {
    const complete = (value: MiniGameResult): void => {
      if (finishLockRef.current) {
        return;
      }
      finishLockRef.current = true;
      controller.finishMiniGame(value);
    };
    const leave = (): void => {
      const currentResult = runtime.getResult();
      if (currentResult) {
        complete(currentResult);
        return;
      }
      const currentView = runtime.getView();
      if (currentView.phase === 'ready' && currentView.castsUsed === 0) {
        complete({ outcome: 'abandoned', rewards: [] });
        return;
      }
      runtime.dispatch({ type: 'leave' });
      setVersion((value) => value + 1);
    };
    const primary = (): void => {
      const currentResult = runtime.getResult();
      if (currentResult) {
        complete(currentResult);
        return;
      }
      const currentView = runtime.getView();
      if (
        currentView.phase === 'ready' ||
        currentView.phase === 'caught' ||
        currentView.phase === 'escaped'
      ) {
        runtime.dispatch({ type: 'cast' });
      } else if (currentView.phase === 'bite') {
        runtime.dispatch({ type: 'hook' });
      } else if (currentView.phase === 'reeling') {
        runtime.dispatch({ type: 'reel' });
      }
      setVersion((value) => value + 1);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat) {
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        leave();
        return;
      }
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        primary();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controller, runtime]);

  const activatePrimary = (): void => {
    const currentResult = runtime.getResult();
    if (currentResult) {
      finishGame(currentResult);
      return;
    }
    if (
      view.phase === 'ready' ||
      view.phase === 'caught' ||
      view.phase === 'escaped'
    ) {
      runtime.dispatch({ type: 'cast' });
    } else if (view.phase === 'bite') {
      runtime.dispatch({ type: 'hook' });
    } else if (view.phase === 'reeling') {
      runtime.dispatch({ type: 'reel' });
    }
    bump();
  };

  const leave = (): void => {
    if (result) {
      finishGame(result);
      return;
    }
    if (view.phase === 'ready' && view.castsUsed === 0) {
      finishGame({ outcome: 'abandoned', rewards: [] });
      return;
    }
    runtime.dispatch({ type: 'leave' });
    bump();
  };

  const lastFish =
    view.lastOutcome?.itemId !== undefined
      ? items[view.lastOutcome.itemId]
      : undefined;
  const phaseHint = (() => {
    switch (view.phase) {
      case 'ready':
        return t('点击「抛竿」或按空格 / 回车开始垂钓。');
      case 'waiting':
        return t('耐心等待浮漂动静…');
      case 'bite':
        return t('咬钩了！快收竿！');
      case 'reeling':
        return t('在指针落入金色判定区时收线！');
      case 'caught':
        return t('钓到了「{name}」！', { name: lastFish?.name ?? '' });
      case 'escaped':
        return view.lastOutcome?.type === 'missed'
          ? t('鱼饵被吃掉了…')
          : t('鱼儿挣脱了鱼钩…');
      case 'finished':
        return '';
    }
  })();

  const primaryLabel = (() => {
    switch (view.phase) {
      case 'ready':
        return t('抛竿');
      case 'caught':
      case 'escaped':
        return t('再次抛竿');
      case 'bite':
        return t('收竿！');
      case 'reeling':
        return t('收线！');
      case 'waiting':
        return t('等待咬钩…');
      case 'finished':
        return t('返回湖畔');
    }
  })();

  const primaryDisabled = view.phase === 'waiting';
  const totalCatches = view.catches.length;
  const estimatedTotal = view.catches.reduce((sum, entry) => {
    const item = items[entry.itemId];
    return sum + (item ? estimatedSellPrice(item) : 0);
  }, 0);

  const phaseTitle = (() => {
    switch (view.phase) {
      case 'ready':
        return t('准备抛竿');
      case 'waiting':
        return t('浮漂静静漂在水面');
      case 'bite':
        return t('有鱼上钩了！');
      case 'reeling':
        return t('收线中');
      case 'caught':
        return t('收获！');
      case 'escaped':
        return t('鱼儿跑了…');
      case 'finished':
        return t('垂钓结束');
    }
  })();

  const reel = view.reel;
  const reelFish = reel ? items[reel.itemId] : undefined;

  return (
    <div
      className={`rpg-minigame-layer rpg-fishing-layer${background ? ' has-bg' : ''}`}
      style={background ? { backgroundImage: `url(${background})` } : undefined}
      data-phase={view.phase}
    >
      <header className="rpg-fishing-header">
        <div className="rpg-fishing-title">
          <p className="rpg-menu-kicker">MINI GAME · FISHING</p>
          <h2>{mini.name}</h2>
          {mini.description ? <p>{mini.description}</p> : null}
        </div>
        <div className="rpg-fishing-meta">
          <span className="rpg-fishing-casts">
            {t('剩余抛竿')} <strong>{view.castsRemaining}/{view.maxCasts}</strong>
          </span>
          <span className="rpg-fishing-catches-count">
            {t('已钓到 {count} 条', { count: totalCatches })}
          </span>
          <Button variant="ghost" onClick={leave}>
            {result ? t('返回湖畔') : t('收竿离开')} <kbd>Esc</kbd>
          </Button>
        </div>
      </header>

      {result ? (
        <div className="rpg-fishing-body is-result">
          <div className="rpg-fishing-result">
            <p className="rpg-menu-kicker">FISHING RESULT</p>
            <h3>
              {result.outcome === 'abandoned' ? t('收竿归途') : t('满载而归')}
            </h3>
            {view.catches.length === 0 ? (
              <EmptyHint>{t('没有钓到鱼，下次再来吧。')}</EmptyHint>
            ) : (
              <>
                <div className="rpg-fishing-result-list">
                  {view.catches.map((entry, index) => {
                    const item = items[entry.itemId];
                    return (
                      <div className="rpg-fishing-result-item" key={`${entry.itemId}-${index}`}>
                        <Icon name={item?.icon ?? 'fish-minnow'} size={40} />
                        <div>
                          <strong>{item?.name ?? entry.itemId}</strong>
                          <span>
                            {t('尺寸 {size} cm', { size: entry.size })} ·{' '}
                            {t('收购约 {price} G', {
                              price: item ? estimatedSellPrice(item) : 0,
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="rpg-fishing-result-total">
                  {t('本次渔获预计可卖约 {price} G', { price: estimatedTotal })}
                </p>
                <p className="rpg-muted">
                  {t('返回后渔获会放入背包，可以带到商店出售。')}
                </p>
              </>
            )}
            <div className="rpg-fishing-actions">
              <Button variant="primary" onClick={() => finishGame(result)}>
                {t('返回湖畔')} <kbd>空格 / 回车</kbd>
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rpg-fishing-body">
          <section className={`rpg-fishing-stage is-${view.phase}`}>
            <div className="rpg-fishing-stage-head">
              <p className="rpg-menu-kicker">ON THE SHORE</p>
              <h3>{phaseTitle}</h3>
              <p className="rpg-fishing-hint">{phaseHint}</p>
            </div>

            <div className="rpg-fishing-visual" aria-hidden={view.phase !== 'reeling'}>
              <div className="rpg-fishing-water">
                <span className="rpg-fishing-ripple r1" />
                <span className="rpg-fishing-ripple r2" />
                <span className="rpg-fishing-bobber" />
              </div>
            </div>

            {view.phase === 'bite' ? (
              <div className="rpg-fishing-timer" aria-label={t('咬钩窗口')}>
                <span
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(1, view.biteRemainingMs / Math.max(1, view.biteWindowMs)),
                    ) * 100}%`,
                  }}
                />
              </div>
            ) : null}

            {view.phase === 'reeling' && reel ? (
              <div className="rpg-fishing-reel">
                <div className="rpg-fishing-fish-card">
                  <Icon name={reelFish?.icon ?? 'fish-minnow'} size={56} />
                  <div>
                    <strong>{reelFish?.name ?? reel.itemId}</strong>
                    <span>
                      {t('尺寸 {size} cm', { size: reel.size })} ·{' '}
                      {difficultyStars(reel.difficulty)}
                    </span>
                  </div>
                </div>
                <div className="rpg-fishing-bar" role="presentation">
                  <div
                    className="rpg-fishing-zone"
                    style={{
                      left: `${reel.zoneStart * 100}%`,
                      width: `${reel.zoneWidth * 100}%`,
                    }}
                  />
                  <div
                    className={`rpg-fishing-marker${reel.direction > 0 ? ' is-right' : ' is-left'}`}
                    style={{ left: `${reel.marker * 100}%` }}
                  />
                </div>
                <div className="rpg-fishing-reel-meta">
                  <span>
                    {t('命中 {hits}/{required}', {
                      hits: reel.hits,
                      required: reel.requiredHits,
                    })}
                  </span>
                  <span>
                    {t('失误 {misses}/{max}', {
                      misses: reel.misses,
                      max: reel.maxMisses,
                    })}
                  </span>
                  <span>
                    {t('剩余 {seconds}s', {
                      seconds: Math.max(0, reel.timeRemainingMs / 1000).toFixed(1),
                    })}
                  </span>
                </div>
                <div className="rpg-fishing-hits">
                  {Array.from({ length: reel.requiredHits }).map((_, index) => (
                    <span
                      key={index}
                      className={`rpg-fishing-pip${index < reel.hits ? ' is-hit' : ''}`}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {view.phase === 'caught' || view.phase === 'escaped' ? (
              <div className="rpg-fishing-outcome">
                {view.phase === 'caught' && lastFish ? (
                  <>
                    <Icon name={lastFish.icon} size={44} />
                    <span>
                      {lastFish.name} ·{' '}
                      {t('收购约 {price} G', {
                        price: estimatedSellPrice(lastFish),
                      })}
                    </span>
                  </>
                ) : (
                  <span className="rpg-muted">{phaseHint}</span>
                )}
              </div>
            ) : null}

            <div className="rpg-fishing-actions">
              <Button
                variant="primary"
                disabled={primaryDisabled}
                onClick={activatePrimary}
              >
                {primaryLabel} <kbd>空格 / 回车</kbd>
              </Button>
            </div>
          </section>

          <aside className="rpg-fishing-side">
            <Panel className="rpg-fishing-panel rpg-fishing-catches">
              <h4>{t('本次渔获')}</h4>
              {view.catches.length === 0 ? (
                <EmptyHint>{t('还没有钓到鱼。')}</EmptyHint>
              ) : (
                <ul>
                  {view.catches.map((entry, index) => {
                    const item = items[entry.itemId];
                    return (
                      <li key={`${entry.itemId}-${index}`}>
                        <Icon name={item?.icon ?? 'fish-minnow'} size={28} />
                        <div>
                          <strong>{item?.name ?? entry.itemId}</strong>
                          <span>{t('尺寸 {size} cm', { size: entry.size })}</span>
                        </div>
                        <span className="rpg-fishing-price">
                          {t('约 {price} G', {
                            price: item ? estimatedSellPrice(item) : 0,
                          })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {view.catches.length > 0 ? (
                <footer>
                  {t('预计可卖约 {price} G', { price: estimatedTotal })}
                </footer>
              ) : null}
            </Panel>

            <Panel className="rpg-fishing-panel rpg-fishing-catalog">
              <h4>{t('湖畔鱼讯')}</h4>
              <ul>
                {config.fish.map((fish) => {
                  const item = items[fish.itemId];
                  if (!item) {
                    return null;
                  }
                  const locked = Boolean(
                    fish.requiresFlag && !(mini.flags?.[fish.requiresFlag] ?? false),
                  );
                  return (
                    <li key={fish.itemId} className={locked ? 'is-locked' : ''}>
                      <Icon name={item.icon} size={26} />
                      <div>
                        <strong>{locked ? t('神秘的鱼') : item.name}</strong>
                        <span>
                          {difficultyStars(fish.difficulty)} ·{' '}
                          {t('收购约 {price} G', {
                            price: estimatedSellPrice(item),
                          })}
                        </span>
                      </div>
                      {locked ? <span className="rpg-tag">{t('尚未解锁')}</span> : null}
                    </li>
                  );
                })}
              </ul>
              <p className="rpg-muted">
                {t('鱼价因种类而异，钓到后可带到任意商店出售。')}
              </p>
            </Panel>
          </aside>
        </div>
      )}
    </div>
  );
}
