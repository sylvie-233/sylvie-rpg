import { useEffect, useRef } from 'react';

import { pickFocusTarget, resolveGamepadActions } from '@sylvie/rpg-input';
import type { FocusDirection } from '@sylvie/rpg-input';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const FOCUSED_ATTR = 'data-gamepad-focused';

function isVisible(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 1 || rect.height <= 1) {
    return false;
  }
  const style = getComputedStyle(element);
  return (
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    Number(style.opacity) > 0.01
  );
}

function markFocus(element: HTMLElement, previous: HTMLElement | null): void {
  previous?.removeAttribute(FOCUSED_ATTR);
  element.setAttribute(FOCUSED_ATTR, 'true');
}

export interface GamepadNavigationOptions {
  /** Start / Menu 键回调；由游戏决定打开或关闭菜单 */
  onMenu?: () => void;
  /** 查询焦点元素的容器；缺省为 document.body */
  container?: HTMLElement | null;
  pollMs?: number;
}

/**
 * 手柄 UI 导航：方向键在可聚焦元素之间移动焦点，A 确认，B 取消，Start 交给游戏。
 * 无手柄时完全不干预鼠标/键盘操作。
 */
export function useGamepadNavigation({
  onMenu,
  container,
  pollMs = 70,
}: GamepadNavigationOptions = {}): void {
  const onMenuRef = useRef(onMenu);
  onMenuRef.current = onMenu;

  useEffect(() => {
    let previousActions = new Set<string>();
    let lastFocused: HTMLElement | null = null;

    const tick = (): void => {
      const pads =
        typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
      const pad = pads.find((entry) => entry?.connected);
      if (!pad) {
        previousActions = new Set();
        return;
      }
      const actions = resolveGamepadActions(pad);
      const pressed = [...actions].filter((action) => !previousActions.has(action));
      previousActions = actions;
      if (pressed.length === 0) {
        return;
      }

      const root = container ?? document.body;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter(isVisible);
      if (focusables.length === 0) {
        return;
      }

      if (pressed.includes('confirm')) {
        const active = document.activeElement;
        const target =
          active instanceof HTMLElement && focusables.includes(active)
            ? active
            : focusables[0];
        if (target) {
          target.focus({ preventScroll: true });
          markFocus(target, lastFocused);
          lastFocused = target;
          target.click();
        }
        return;
      }

      if (pressed.includes('cancel')) {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        );
        return;
      }

      if (pressed.includes('menu')) {
        onMenuRef.current?.();
        return;
      }

      const direction = (['up', 'down', 'left', 'right'] as FocusDirection[]).find(
        (entry) => pressed.includes(entry),
      );
      if (!direction) {
        return;
      }
      let currentIndex = focusables.findIndex(
        (element) => element === document.activeElement,
      );
      if (currentIndex < 0 && lastFocused) {
        currentIndex = focusables.indexOf(lastFocused);
      }
      const targetIndex = pickFocusTarget(
        focusables.map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            value: element,
            rect: {
              x: rect.x,
              y: rect.y,
              width: rect.width,
              height: rect.height,
            },
          };
        }),
        currentIndex,
        direction,
      );
      const target = targetIndex >= 0 ? focusables[targetIndex] : undefined;
      if (target) {
        target.focus({ preventScroll: true });
        markFocus(target, lastFocused);
        lastFocused = target;
        target.scrollIntoView({ block: 'nearest' });
      }
    };

    const timer = setInterval(tick, pollMs);
    return () => clearInterval(timer);
  }, [container, pollMs]);
}
