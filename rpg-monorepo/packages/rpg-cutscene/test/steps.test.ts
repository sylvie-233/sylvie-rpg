import { describe, expect, it } from 'vitest';

import type { CutsceneStepDef } from '@sylvie/types';

import {
  cutsceneStepSummary,
  stepAutoAdvanceMs,
  stepWaitsForInput,
} from '../src/steps';

// wait 的 duration 在类型上必填，这里模拟旧内容或手工 JSON 缺省时的运行时表现
const waitWithoutDuration = { type: 'wait' } as unknown as CutsceneStepDef;

describe('stepAutoAdvanceMs', () => {
  it('wait 使用 duration，缺省为 500 且不早于 0', () => {
    expect(stepAutoAdvanceMs({ type: 'wait', duration: 800 })).toBe(800);
    expect(stepAutoAdvanceMs({ type: 'wait', duration: 0 })).toBe(0);
    expect(stepAutoAdvanceMs({ type: 'wait', duration: -20 })).toBe(0);
    expect(stepAutoAdvanceMs(waitWithoutDuration)).toBe(500);
    expect(stepAutoAdvanceMs({ type: 'wait', duration: Number.NaN })).toBe(500);
  });

  it('fade 与 flash 使用默认时长并限制非负', () => {
    expect(stepAutoAdvanceMs({ type: 'fade' })).toBe(500);
    expect(stepAutoAdvanceMs({ type: 'fade', duration: 1200 })).toBe(1200);
    expect(stepAutoAdvanceMs({ type: 'fade', duration: -1 })).toBe(0);
    expect(stepAutoAdvanceMs({ type: 'flash' })).toBe(250);
    expect(stepAutoAdvanceMs({ type: 'flash', duration: 100 })).toBe(100);
    expect(stepAutoAdvanceMs({ type: 'flash', duration: -5 })).toBe(0);
  });

  it('image/text 仅在正数 duration 时返回自动推进时间', () => {
    expect(stepAutoAdvanceMs({ type: 'image', src: 'memory.png' })).toBeNull();
    expect(
      stepAutoAdvanceMs({ type: 'image', src: 'memory.png', duration: 0 }),
    ).toBeNull();
    expect(
      stepAutoAdvanceMs({ type: 'image', src: 'memory.png', duration: -10 }),
    ).toBeNull();
    expect(
      stepAutoAdvanceMs({ type: 'image', src: 'memory.png', duration: 1500 }),
    ).toBe(1500);
    expect(stepAutoAdvanceMs({ type: 'text', text: '你好' })).toBeNull();
    expect(stepAutoAdvanceMs({ type: 'text', text: '你好', duration: 0 })).toBeNull();
    expect(
      stepAutoAdvanceMs({ type: 'text', text: '你好', duration: 900 }),
    ).toBe(900);
  });

  it('video 与 command 不自动推进', () => {
    expect(
      stepAutoAdvanceMs({
        type: 'video',
        src: 'intro.mp4',
        fallbackDuration: 3000,
      }),
    ).toBeNull();
    expect(
      stepAutoAdvanceMs({ type: 'command', command: 'camera.shake' }),
    ).toBeNull();
    expect(
      stepAutoAdvanceMs({
        type: 'command',
        command: 'world.refresh',
        wait: false,
      }),
    ).toBeNull();
  });
});

describe('stepWaitsForInput', () => {
  it('无正数时长的图片与文本步骤等待输入', () => {
    expect(stepWaitsForInput({ type: 'image', src: 'memory.png' })).toBe(true);
    expect(
      stepWaitsForInput({ type: 'image', src: 'memory.png', duration: 0 }),
    ).toBe(true);
    expect(
      stepWaitsForInput({ type: 'image', src: 'memory.png', duration: -1 }),
    ).toBe(true);
    expect(
      stepWaitsForInput({ type: 'image', src: 'memory.png', duration: 100 }),
    ).toBe(false);
    expect(stepWaitsForInput({ type: 'text', text: '你好' })).toBe(true);
    expect(
      stepWaitsForInput({ type: 'text', text: '你好', duration: 0 }),
    ).toBe(true);
    expect(
      stepWaitsForInput({ type: 'text', text: '你好', duration: 1000 }),
    ).toBe(false);
  });

  it('其余步骤不等待输入', () => {
    expect(stepWaitsForInput({ type: 'wait', duration: 500 })).toBe(false);
    expect(stepWaitsForInput({ type: 'fade' })).toBe(false);
    expect(stepWaitsForInput({ type: 'flash' })).toBe(false);
    expect(stepWaitsForInput({ type: 'video', src: 'intro.mp4' })).toBe(false);
    expect(
      stepWaitsForInput({ type: 'command', command: 'camera.shake' }),
    ).toBe(false);
  });
});

describe('cutsceneStepSummary', () => {
  it('为各类步骤生成中文简短摘要', () => {
    expect(cutsceneStepSummary({ type: 'video', src: 'intro.mp4' })).toBe(
      '视频：intro.mp4',
    );
    expect(
      cutsceneStepSummary({
        type: 'video',
        src: 'intro.mp4',
        label: '开场影片',
      }),
    ).toContain('视频');

    expect(
      cutsceneStepSummary({ type: 'image', src: 'memory.png' }),
    ).toBe('图片：memory.png');
    expect(
      cutsceneStepSummary({
        type: 'image',
        src: 'memory.png',
        caption: '回忆',
      }),
    ).toBe('图片：回忆');

    expect(cutsceneStepSummary({ type: 'text', text: '你好' })).toBe('文本：你好');
    expect(
      cutsceneStepSummary({ type: 'text', text: '你好', speaker: '艾莉' }),
    ).toBe('文本：艾莉：你好');

    expect(cutsceneStepSummary({ type: 'wait', duration: 800 })).toBe(
      '等待 800ms',
    );
    expect(cutsceneStepSummary({ type: 'wait', duration: -100 })).toBe(
      '等待 0ms',
    );
    expect(cutsceneStepSummary(waitWithoutDuration)).toBe('等待 500ms');

    expect(cutsceneStepSummary({ type: 'fade', direction: 'in' })).toBe(
      '镜头淡入',
    );
    expect(cutsceneStepSummary({ type: 'fade', direction: 'out' })).toBe(
      '镜头淡出',
    );
    expect(cutsceneStepSummary({ type: 'fade' })).toBe('镜头淡出');
    expect(cutsceneStepSummary({ type: 'flash', color: '#ffffff' })).toBe(
      '镜头闪光',
    );

    expect(
      cutsceneStepSummary({ type: 'command', command: 'camera.shake' }),
    ).toBe('镜头命令：camera.shake');
    expect(
      cutsceneStepSummary({
        type: 'command',
        command: 'world.refresh',
        args: { map: 'forest' },
      }),
    ).toBe('镜头命令：world.refresh');
  });
});
