import { describe, expect, it } from 'vitest';

import { buildAnimatedSvg } from '../src/lib/svg-export';

const PNG_A = 'data:image/png;base64,AAAA';
const PNG_B = 'data:image/png;base64,BBBB';

describe('svg-export', () => {
  it('生成透明动画 SVG（SMIL 时间轴与循环）', () => {
    const svg = buildAnimatedSvg({
      width: 32,
      height: 16,
      title: 'Hero <Idle> & Run',
      frames: [
        { image: PNG_A, delayMs: 100, name: 'f0' },
        { image: PNG_B, delayMs: 200, name: 'f1' },
      ],
    });
    expect(svg).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(svg).toContain('viewBox="0 0 32 16"');
    expect(svg).toContain('Hero &lt;Idle&gt; &amp; Run');
    expect(svg).toContain('dur="300ms"');
    expect(svg).toContain('repeatCount="indefinite"');
    expect(svg).toContain('image-rendering: pixelated');
    expect(svg).toContain('opacity="1">');
    expect(svg).toContain('opacity="0">');
    expect(svg).toContain('values="1;1;0;0"');
    expect(svg).toContain('keyTimes="0;0.333333;0.333333;1"');
    expect(svg).toContain('values="0;0;1;1"');
    expect(svg).toContain(PNG_A);
    expect(svg).toContain(PNG_B);
    expect(svg).not.toContain('<rect');
  });

  it('单帧静态导出、非循环与背景色', () => {
    const staticSvg = buildAnimatedSvg({
      width: 8,
      height: 8,
      frames: [{ image: PNG_A, delayMs: 100 }],
      loop: false,
      pixelated: false,
      background: '#112233',
    });
    expect(staticSvg).not.toContain('<animate');
    expect(staticSvg).toContain('fill="#112233"');
    expect(staticSvg).not.toContain('image-rendering');

    const once = buildAnimatedSvg({
      width: 8,
      height: 8,
      loop: false,
      frames: [
        { image: PNG_A, delayMs: 50 },
        { image: PNG_B, delayMs: 50 },
      ],
    });
    expect(once).toContain('repeatCount="1"');
    expect(once).toContain('fill="freeze"');
    expect(once).toContain('dur="100ms"');
  });

  it('拒绝空帧输出并处理非法延迟', () => {
    expect(() =>
      buildAnimatedSvg({ width: 8, height: 8, frames: [] }),
    ).toThrow(/至少需要一帧/);
    expect(() =>
      buildAnimatedSvg({
        width: Number.NaN,
        height: 8,
        frames: [{ image: PNG_A, delayMs: 100 }],
      }),
    ).toThrow(/正数/);
    expect(() =>
      buildAnimatedSvg({
        width: 8,
        height: 0,
        frames: [{ image: PNG_A, delayMs: 100 }],
      }),
    ).toThrow(/正数/);
    const svg = buildAnimatedSvg({
      width: 4,
      height: 4,
      frames: [
        { image: PNG_A, delayMs: 0 },
        { image: PNG_B, delayMs: Number.NaN },
      ],
    });
    expect(svg).toContain('dur="2ms"');
  });
});
