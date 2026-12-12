import type { WeatherEffect } from '@sylvie/types';

export interface WeatherOverlayProps {
  /** 天气视觉类型；clear/空值不渲染 */
  effect?: WeatherEffect | null;
  /** 0-1，控制整体不透明度 */
  intensity?: number;
}

/** 通用全屏天气层；只做视觉效果，不依赖具体游戏状态 */
export function WeatherOverlay({ effect, intensity = 1 }: WeatherOverlayProps) {
  if (!effect || effect === 'clear') {
    return null;
  }
  const opacity = Number.isFinite(intensity)
    ? Math.max(0, Math.min(1, intensity))
    : 1;
  return (
    <div
      className={`rpg-weather rpg-weather-${effect}`}
      style={{ opacity }}
      aria-hidden="true"
    />
  );
}
