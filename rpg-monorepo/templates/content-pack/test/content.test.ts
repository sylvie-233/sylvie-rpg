import { describe, expect, it } from 'vitest';

import { validateContentPack } from '@sylvie/rpg-content-tools';
import { parseContentPack } from '@sylvie/rpg-content-tools/schema';

import { CONTENT } from '../src';

describe('内容包', () => {
  it('没有引用错误', () => {
    const issues = validateContentPack(CONTENT);
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('通过 JSON Schema', () => {
    const parsed = parseContentPack(JSON.parse(JSON.stringify(CONTENT)));
    expect(parsed.issues).toEqual([]);
    expect(parsed.content).not.toBeNull();
  });
});
