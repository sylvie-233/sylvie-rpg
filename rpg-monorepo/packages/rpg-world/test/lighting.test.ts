import { describe, expect, it } from 'vitest';

import { dayPhaseLighting } from '../src/lighting';

describe('昼夜环境光', () => {
  it('白天无叠加，夜晚最暗', () => {
    expect(dayPhaseLighting('day').alpha).toBe(0);
    expect(dayPhaseLighting('night').alpha).toBeGreaterThan(
      dayPhaseLighting('dusk').alpha,
    );
    expect(dayPhaseLighting('dusk').alpha).toBeGreaterThan(
      dayPhaseLighting('dawn').alpha,
    );
  });

  it('所有阶段返回副本且 alpha 在 0-1', () => {
    for (const phase of ['dawn', 'day', 'dusk', 'night'] as const) {
      const lighting = dayPhaseLighting(phase);
      expect(lighting.alpha).toBeGreaterThanOrEqual(0);
      expect(lighting.alpha).toBeLessThanOrEqual(1);
      expect(Number.isInteger(lighting.color)).toBe(true);
    }
    const first = dayPhaseLighting('night');
    first.alpha = 0;
    expect(dayPhaseLighting('night').alpha).toBeGreaterThan(0);
  });
});
