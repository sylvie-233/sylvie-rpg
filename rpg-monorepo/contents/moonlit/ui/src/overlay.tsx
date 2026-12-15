import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';

import {
  RpgAssetProvider,
  RpgI18nProvider,
  Toast,
  useGamepadNavigation,
} from '@sylvie/rpg-react';
import type { RpgAssetResolver } from '@sylvie/rpg-react';
import type { GameController } from '@sylvie/types';

import { CutscenePlayer } from '@sylvie/rpg-react-cutscene';

import { cutsceneAssetUrl, iconUrl, portraitUrl } from './assets';
import { FALLBACK_LOCALE, GAME_MESSAGES, localeFontFamily } from './i18n';
import { BattleScreen } from './battle-screen';
import { DebugPanel } from './debug-panel';
import { CustomScreenLayer } from './custom-screen';
import { DialogueBox } from './dialogue-box';
import { EndingScreen } from './ending-screen';
import { ExploreHud } from './explore-hud';
import { GameOverScreen } from './game-over-screen';
import { MainMenu } from './main-menu';
import { MiniGameScreen } from './minigame-screen';
import { ShopScreen } from './shop-screen';
import { TitleScreen } from './title-screen';
import { useGameController } from './use-game-controller';

const ASSET_RESOLVER: RpgAssetResolver = { iconUrl, portraitUrl };

/**
 * React 覆盖层根组件：按模式切换标题 / HUD / 对话 / 菜单 / 商店 / 战斗 / 结局。
 * 资源解析器与具体游戏绑定，其余 UI 组件来自 @sylvie/rpg-react。
 */
export function RpgOverlay({ controller }: { controller: GameController }) {
  const state = useGameController(controller);
  const [debugOpen, setDebugOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'F2' || event.repeat) {
        return;
      }
      event.preventDefault();
      setDebugOpen((open) => !open);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useGamepadNavigation({
    onMenu: () => {
      if (state.cutscene || state.mode === 'minigame' || state.mode === 'custom') {
        return;
      }
      if (state.mode === 'menu') {
        controller.closeMenu();
      } else if (state.mode === 'explore') {
        controller.openMenu('inventory');
      }
    },
  });

  const localeId = state.settings.localeId || FALLBACK_LOCALE;
  const fontFamily = localeFontFamily(localeId);
  const isEnglish = localeId === 'en';

  useEffect(() => {
    document.documentElement.lang = localeId;
  }, [localeId]);

  useEffect(() => {
    const title = state.branding?.windowTitle ?? state.branding?.title;
    if (title) {
      document.title = title;
    }
  }, [state.branding?.title, state.branding?.windowTitle]);

  const brandingVars = state.branding?.accentColor
    ? ({
        '--gold': state.branding.accentColor,
        ...(state.branding.accentBright
          ? { '--gold-bright': state.branding.accentBright }
          : {}),
      } as CSSProperties)
    : undefined;

  return (
    <RpgAssetProvider value={ASSET_RESOLVER}>
      <RpgI18nProvider
        locale={localeId}
        messages={GAME_MESSAGES}
        fallbackLocale={FALLBACK_LOCALE}
      >
        <div
          className={`rpg-overlay rpg-overlay-${state.mode}`}
          data-mode={state.mode}
          style={
            fontFamily || brandingVars
              ? { ...(fontFamily ? { fontFamily } : {}), ...brandingVars }
              : undefined
          }
        >
          {state.cutscene ? (
            <CutscenePlayer
              view={state.cutscene}
              onAdvance={() => controller.advanceCutscene()}
              onSkip={() => controller.skipCutscene()}
              onCommand={(command, args) => controller.runCutsceneCommand?.(command, args)}
              resolveAsset={cutsceneAssetUrl}
              muted={state.settings.muted}
              volume={state.settings.masterVolume}
              skipLabel={isEnglish ? 'Skip (Esc)' : '跳过 Esc'}
              continueHint={
                isEnglish
                  ? 'Click or press Enter / Space to continue'
                  : '点击或按 Enter / Space 继续'
              }
            />
          ) : (
            <>
              {state.mode === 'title' ? (
                <TitleScreen state={state} controller={controller} />
              ) : null}
              {state.mode === 'explore' ? (
                <ExploreHud state={state} controller={controller} />
              ) : null}
              {state.mode === 'dialogue' ? (
                <DialogueBox state={state} controller={controller} />
              ) : null}
              {state.mode === 'menu' ? <MainMenu state={state} controller={controller} /> : null}
              {state.mode === 'minigame' ? (
                <MiniGameScreen state={state} controller={controller} />
              ) : null}
              {state.mode === 'custom' ? (
                <CustomScreenLayer state={state} controller={controller} />
              ) : null}
              {state.mode === 'shop' ? <ShopScreen state={state} controller={controller} /> : null}
              {state.mode === 'battle' ? (
                <BattleScreen state={state} controller={controller} />
              ) : null}
              {state.mode === 'gameover' ? (
                <GameOverScreen state={state} controller={controller} />
              ) : null}
              {state.mode === 'ending' ? (
                <EndingScreen state={state} controller={controller} />
              ) : null}

              {state.notification ? <Toast notification={state.notification} /> : null}
              {debugOpen && state.ready && state.mode !== 'title' && state.mode !== 'minigame' && state.mode !== 'custom' ? (
                <DebugPanel
                  state={state}
                  controller={controller}
                  onClose={() => setDebugOpen(false)}
                />
              ) : null}
            </>
          )}
        </div>
      </RpgI18nProvider>
    </RpgAssetProvider>
  );
}
