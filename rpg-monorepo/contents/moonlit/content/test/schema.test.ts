import { describe, expect, it } from 'vitest';

import { parseContentPack } from '@sylvie/rpg-content-tools/schema';

import { MOONLIT_CONTENT } from '../src';

function plainContent(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(MOONLIT_CONTENT)) as Record<string, unknown>;
}

describe('内容包 JSON Schema', () => {
  it('当前内容包通过 Schema 校验', () => {
    const { content, issues } = parseContentPack(plainContent());
    expect(issues).toEqual([]);
    expect(content?.id).toBe('moonlit-tale');
  });

  it('缺少必需字段会被 Schema 拒绝', () => {
    const input = plainContent();
    delete input.characters;
    const { content, issues } = parseContentPack(input);
    expect(content).toBeNull();
    expect(issues.length).toBeGreaterThan(0);
  });
});
