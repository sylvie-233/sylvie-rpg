import type { GameController } from '@sylvie/types';

import { BattleScreen } from './battle-screen';
import { DialogueBox } from './dialogue-box';
import { EndingScreen } from './ending-screen';
import { ExploreHud } from './explore-hud';
import { GameOverScreen } from './game-over-screen';
import { MainMenu } from './main-menu';
import { ShopScreen } from './shop-screen';
import { TitleScreen } from './title-screen';
import { useGameController } from './use-game-controller';
import { Toast } from './ui-kit';

/**
 * React 覆盖层根组件：按模式切换标题 / HUD / 对话 / 菜单 / 商店 / 战斗 / 结局。
 * 画布本身由 Phaser 渲染，覆盖层只负责信息与交互。
 */
export function RpgOverlay({ controller }: { controller: GameController }) {
  const state = useGameController(controller);

  return (
    <div className={`rpg-overlay rpg-overlay-${state.mode}`} data-mode={state.mode}>
      {state.mode === 'title' ? <TitleScreen state={state} controller={controller} /> : null}
      {state.mode === 'explore' ? <ExploreHud state={state} controller={controller} /> : null}
      {state.mode === 'dialogue' ? <DialogueBox state={state} controller={controller} /> : null}
      {state.mode === 'menu' ? <MainMenu state={state} controller={controller} /> : null}
      {state.mode === 'shop' ? <ShopScreen state={state} controller={controller} /> : null}
      {state.mode === 'battle' ? <BattleScreen state={state} controller={controller} /> : null}
      {state.mode === 'gameover' ? <GameOverScreen state={state} controller={controller} /> : null}
      {state.mode === 'ending' ? <EndingScreen state={state} controller={controller} /> : null}

      {state.notification ? <Toast notification={state.notification} /> : null}
    </div>
  );
}
