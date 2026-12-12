import { describe, expect, it } from 'vitest';

import {
  addAffinity,
  affinityLevel,
  buildAffinityViews,
  clampAffinity,
} from '../src/affinity';

describe('羁绊系统', () => {
  it('按门槛计算等级与下一级所需值', () => {
    expect(affinityLevel(0)).toMatchObject({ level: 0, label: '陌生', nextThreshold: 20 });
    expect(affinityLevel(20)).toMatchObject({ level: 1, label: '相识', nextThreshold: 50 });
    expect(affinityLevel(240)).toMatchObject({ level: 5, label: '灵魂之伴' });
    expect(affinityLevel(240).nextThreshold).toBeUndefined();
  });

  it('增加/减少羁绊并限制在 0–999', () => {
    expect(addAffinity({}, 'selene', 25)).toEqual({ selene: 25 });
    expect(addAffinity({ selene: 25 }, 'selene', -40)).toEqual({ selene: 0 });
    expect(addAffinity({ selene: 990 }, 'selene', 30)).toEqual({ selene: 999 });
    expect(clampAffinity(Number.NaN)).toBe(0);
  });

  it('构建队伍羁绊视图', () => {
    const views = buildAffinityViews(
      [{ id: 'hero' }, { id: 'selene' }, { id: 'gareth' }],
      { hero: 30, selene: 120 },
      (id) => `角色-${id}`,
    );
    expect(views.map((view) => view.name)).toEqual([
      '角色-hero',
      '角色-selene',
      '角色-gareth',
    ]);
    expect(views[0]).toMatchObject({ value: 30, level: 1, label: '相识' });
    expect(views[1]).toMatchObject({ value: 120, level: 3, label: '羁绊' });
    expect(views[2]).toMatchObject({ value: 0, level: 0, label: '陌生' });
  });

  it('保留未在队伍中的历史羁绊值', () => {
    const record = addAffinity({ selene: 10 }, 'gareth', 5);
    expect(record).toEqual({ selene: 10, gareth: 5 });
  });
});
