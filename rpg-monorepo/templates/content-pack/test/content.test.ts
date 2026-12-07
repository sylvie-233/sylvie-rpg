import { describe, expect, it } from 'vitest';

import { validateContentPack } from '@sylvie/rpg-content-tools';

import { CONTENT } from '../src';

describe('内容包', () => {
  it('没有引用错误', () => {
    const issues = validateContentPack(CONTENT);
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });
});
