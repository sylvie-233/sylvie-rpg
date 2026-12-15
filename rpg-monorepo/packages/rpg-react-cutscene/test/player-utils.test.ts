import { describe, expect, it, vi } from 'vitest';

import type { CutsceneStepDef, CutsceneView } from '@sylvie/types';

import {
  canAdvanceOnConfirm,
  normalizeCutsceneVolume,
  resolveCutsceneMedia,
  stepProgressLabel,
} from '../src/player-utils';

describe('resolveCutsceneMedia', () => {
  it('空白路径回退为空字符串且不调用 resolver', () => {
    const resolver = vi.fn(() => '/assets/fallback.png');
    expect(resolveCutsceneMedia('   ', 'image', resolver)).toBe('');
    expect(resolveCutsceneMedia('', 'video')).toBe('');
    expect(resolver).not.toHaveBeenCalled();
  });

  it('优先使用宿主 resolver 并传入 kind 与去除空白的键', () => {
    const resolver = vi.fn(
      (kind: 'video' | 'image', src: string) => ` /assets/${kind}/${src} `,
    );
    expect(resolveCutsceneMedia(' opening-dawn ', 'video', resolver)).toBe(
      '/assets/video/opening-dawn',
    );
    expect(resolver).toHaveBeenCalledWith('video', 'opening-dawn');
    expect(resolveCutsceneMedia('castle', 'image', resolver)).toBe(
      '/assets/image/castle',
    );
    expect(resolver).toHaveBeenLastCalledWith('image', 'castle');
  });

  it('resolver 返回空白时回退为空字符串', () => {
    expect(resolveCutsceneMedia('missing-key', 'image', () => '  ')).toBe('');
  });

  it('未提供 resolver 时直接使用 data / blob / http(s) 与相对路径', () => {
    const dataUrl = 'data:image/png;base64,AAAA';
    const blobUrl = 'blob:https://example.com/1234';
    const httpUrl = 'http://cdn.example.com/clip.mp4';
    const httpsUrl = 'https://cdn.example.com/clip.mp4';
    expect(resolveCutsceneMedia(dataUrl, 'image')).toBe(dataUrl);
    expect(resolveCutsceneMedia(blobUrl, 'video')).toBe(blobUrl);
    expect(resolveCutsceneMedia(httpUrl, 'video')).toBe(httpUrl);
    expect(resolveCutsceneMedia(`  ${httpsUrl}  `, 'video')).toBe(httpsUrl);
    expect(resolveCutsceneMedia('./assets/opening.png', 'image')).toBe(
      './assets/opening.png',
    );
  });
});

describe('normalizeCutsceneVolume', () => {
  it('缺省时返回 1', () => {
    expect(normalizeCutsceneVolume()).toBe(1);
    expect(normalizeCutsceneVolume(undefined, undefined)).toBe(1);
  });

  it('步骤音量与全局音量相乘', () => {
    expect(normalizeCutsceneVolume(0.5, 0.5)).toBeCloseTo(0.25);
    expect(normalizeCutsceneVolume(0.5)).toBe(0.5);
    expect(normalizeCutsceneVolume(undefined, 0.4)).toBe(0.4);
    expect(normalizeCutsceneVolume(0, 0.8)).toBe(0);
  });

  it('结果限制在 0..1 并忽略非有限值', () => {
    expect(normalizeCutsceneVolume(2, 2)).toBe(1);
    expect(normalizeCutsceneVolume(1.5, 0.5)).toBe(0.75);
    expect(normalizeCutsceneVolume(-1, 1)).toBe(0);
    expect(normalizeCutsceneVolume(Number.NaN, 0.6)).toBe(0.6);
    expect(normalizeCutsceneVolume(0.6, Number.POSITIVE_INFINITY)).toBe(0.6);
  });
});

describe('canAdvanceOnConfirm', () => {
  it('仅图片与文本步骤可确认推进', () => {
    const steps: CutsceneStepDef[] = [
      { type: 'image', src: 'a.png' },
      { type: 'text', text: 'hello' },
      { type: 'video', src: 'a.mp4' },
      { type: 'wait', duration: 100 },
      { type: 'fade' },
      { type: 'flash' },
      { type: 'command', command: 'camera.shake' },
    ];
    expect(steps.map(canAdvanceOnConfirm)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('stepProgressLabel', () => {
  it('以 1 起始显示当前步骤 / 总步骤', () => {
    const baseView: CutsceneView = {
      id: 'opening',
      step: { type: 'wait', duration: 100 },
      stepIndex: 0,
      totalSteps: 3,
      skippable: true,
    };
    expect(stepProgressLabel(baseView)).toBe('1 / 3');
    expect(stepProgressLabel({ ...baseView, stepIndex: 2 })).toBe('3 / 3');
  });
});
