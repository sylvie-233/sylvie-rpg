import { useEffect } from 'react';
import type { ComponentType } from 'react';

import type { GameController, UiState } from '@sylvie/types';

import { Button, Panel, useTranslate } from './ui-kit';

export interface CustomScreenProps {
  state: UiState;
  controller: GameController;
  screenId: string;
  payload?: Record<string, unknown>;
}

export type CustomScreenComponent = ComponentType<CustomScreenProps>;

const CUSTOM_SCREENS: Record<string, CustomScreenComponent> = {};

/**
 * 注册由内容 openCustomScreen 效果打开的自定义界面。
 * 界面实现放在游戏 UI 层，不需要修改 @sylvie/types 或任何框架包。
 */
export function registerCustomScreen(
  id: string,
  component: CustomScreenComponent,
): void {
  const normalized = id.trim();
  if (!normalized) {
    throw new Error('自定义界面 ID 不能为空');
  }
  CUSTOM_SCREENS[normalized] = component;
}

export function listCustomScreens(): string[] {
  return Object.keys(CUSTOM_SCREENS).sort();
}

export function CustomScreenLayer({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const t = useTranslate();
  const active = state.customScreen;
  const screenId = active?.id ?? '';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.repeat) {
        return;
      }
      event.preventDefault();
      controller.closeCustomScreen();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controller]);

  if (!active) {
    return null;
  }
  const Component = CUSTOM_SCREENS[active.id];
  if (!Component) {
    return (
      <div className="rpg-custom-screen-layer">
        <Panel className="rpg-custom-screen-fallback">
          <p className="rpg-menu-kicker">CUSTOM SCREEN</p>
          <h2>{active.id}</h2>
          <p>{t('未注册自定义界面：{id}', { id: active.id })}</p>
          <p className="rpg-muted">
            {t('请在游戏 UI 层调用 registerCustomScreen 注册对应组件。')}
          </p>
          <Button variant="primary" onClick={() => controller.closeCustomScreen()}>
            {t('关闭')} <kbd>Esc</kbd>
          </Button>
        </Panel>
      </div>
    );
  }
  return (
    <div className="rpg-custom-screen-layer" data-screen-id={screenId}>
      <Component
        state={state}
        controller={controller}
        screenId={active.id}
        payload={active.payload}
      />
    </div>
  );
}
