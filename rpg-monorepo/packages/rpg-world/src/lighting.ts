import type { DayPhase } from '@sylvie/types';

export interface DayPhaseLighting {
  /** 叠加色；day 为白色且 alpha 为 0 */
  color: number;
  alpha: number;
}

const LIGHTING: Record<DayPhase, DayPhaseLighting> = {
  dawn: { color: 0xffb37a, alpha: 0.08 },
  day: { color: 0xffffff, alpha: 0 },
  dusk: { color: 0xff8a5c, alpha: 0.12 },
  night: { color: 0x2a3f78, alpha: 0.34 },
};

/** 昼夜环境光叠加参数；供 Phaser/Canvas 表现层使用 */
export function dayPhaseLighting(phase: DayPhase): DayPhaseLighting {
  return { ...(LIGHTING[phase] ?? LIGHTING.day) };
}
