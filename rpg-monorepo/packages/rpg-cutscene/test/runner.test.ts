import { describe, expect, it } from 'vitest';

import type { CutsceneDef, CutsceneStepDef } from '@sylvie/types';

import { CutsceneRunner, createCutsceneView } from '../src/runner';

const steps: CutsceneStepDef[] = [
  { type: 'fade', direction: 'out' },
  { type: 'text', text: '欢迎来到月影镇' },
  { type: 'wait', duration: 200 },
];

function makeDef(overrides: Partial<CutsceneDef> = {}): CutsceneDef {
  return {
    id: 'intro',
    title: '开场',
    steps,
    ...overrides,
  };
}

describe('createCutsceneView', () => {
  it('返回当前步骤、总数与跳过标记', () => {
    const def = makeDef();
    const view = createCutsceneView(def, 1);
    expect(view).toEqual({
      id: 'intro',
      title: '开场',
      step: steps[1],
      stepIndex: 1,
      totalSteps: 3,
      skippable: true,
    });
  });

  it('无标题时不附加 title 字段', () => {
    const def = makeDef({ id: 'untitled', title: undefined });
    const view = createCutsceneView(def, 0);
    expect(view).not.toBeNull();
    expect(view?.title).toBeUndefined();
    expect(view !== null && Object.hasOwn(view, 'title')).toBe(false);
  });

  it('越界或非整数下标返回 null', () => {
    const def = makeDef();
    expect(createCutsceneView(def, -1)).toBeNull();
    expect(createCutsceneView(def, 3)).toBeNull();
    expect(createCutsceneView(def, 1.5)).toBeNull();
    expect(createCutsceneView(def, Number.NaN)).toBeNull();
    expect(createCutsceneView(makeDef({ steps: [] }), 0)).toBeNull();
  });

  it('演出或步骤禁用跳过时 view.skippable 为 false', () => {
    expect(createCutsceneView(makeDef({ skippable: false }), 0)?.skippable).toBe(
      false,
    );
    expect(
      createCutsceneView(
        makeDef({
          steps: [{ type: 'text', text: '不可跳过', skippable: false }],
        }),
        0,
      )?.skippable,
    ).toBe(false);
    expect(
      createCutsceneView(
        makeDef({
          skippable: true,
          steps: [{ type: 'text', text: '可跳过', skippable: true }],
        }),
        0,
      )?.skippable,
    ).toBe(true);
  });
});

describe('CutsceneRunner', () => {
  it('初始状态为空', () => {
    const runner = new CutsceneRunner();
    expect(runner.active).toBe(false);
    expect(runner.definition).toBeNull();
    expect(runner.stepIndex).toBe(0);
    expect(runner.currentStep).toBeNull();
    expect(runner.canSkip).toBe(false);
    expect(runner.view()).toBeNull();
    expect(runner.advance()).toBe('inactive');
    expect(runner.skip()).toBe(false);
    runner.end();
    expect(runner.active).toBe(false);
  });

  it('无步骤的演出无法开始', () => {
    const runner = new CutsceneRunner();
    const empty = makeDef({ id: 'empty', steps: [] });
    expect(runner.start(empty)).toBe(false);
    expect(runner.active).toBe(false);
    expect(runner.definition).toBeNull();
    expect(runner.currentStep).toBeNull();
    expect(runner.view()).toBeNull();

    expect(runner.start(makeDef())).toBe(true);
    expect(runner.start(empty)).toBe(false);
    expect(runner.active).toBe(false);
    expect(runner.definition).toBeNull();
  });

  it('开始播放后暴露定义、当前步骤与视图', () => {
    const runner = new CutsceneRunner();
    const def = makeDef();
    expect(runner.start(def)).toBe(true);
    expect(runner.active).toBe(true);
    expect(runner.definition).toBe(def);
    expect(runner.stepIndex).toBe(0);
    expect(runner.currentStep?.type).toBe('fade');
    expect(runner.canSkip).toBe(true);
    expect(runner.view()).toEqual({
      id: 'intro',
      title: '开场',
      step: steps[0],
      stepIndex: 0,
      totalSteps: 3,
      skippable: true,
    });
  });

  it('逐步骤推进并在最后一步结束后返回 completed', () => {
    const runner = new CutsceneRunner();
    runner.start(makeDef());

    expect(runner.advance()).toBe('step');
    expect(runner.stepIndex).toBe(1);
    expect(runner.currentStep?.type).toBe('text');
    expect(runner.view()?.stepIndex).toBe(1);

    expect(runner.advance()).toBe('step');
    expect(runner.stepIndex).toBe(2);
    expect(runner.currentStep?.type).toBe('wait');

    expect(runner.advance()).toBe('completed');
    expect(runner.active).toBe(false);
    expect(runner.definition).toBeNull();
    expect(runner.stepIndex).toBe(0);
    expect(runner.currentStep).toBeNull();
    expect(runner.view()).toBeNull();
    expect(runner.advance()).toBe('inactive');
  });

  it('单步骤演出第一次推进即完成', () => {
    const runner = new CutsceneRunner();
    expect(
      runner.start(
        makeDef({ steps: [{ type: 'image', src: 'memory.png' }] }),
      ),
    ).toBe(true);
    expect(runner.advance()).toBe('completed');
    expect(runner.active).toBe(false);
  });

  it('默认允许跳过，跳过会结束演出', () => {
    const runner = new CutsceneRunner();
    runner.start(makeDef());
    expect(runner.skip()).toBe(true);
    expect(runner.active).toBe(false);
    expect(runner.definition).toBeNull();
    expect(runner.currentStep).toBeNull();
    expect(runner.view()).toBeNull();
    expect(runner.skip()).toBe(false);
  });

  it('演出或当前步骤不可跳过时 skip 返回 false 且不改变进度', () => {
    const runner = new CutsceneRunner();
    runner.start(makeDef({ skippable: false }));
    expect(runner.canSkip).toBe(false);
    expect(runner.skip()).toBe(false);
    expect(runner.active).toBe(true);
    expect(runner.stepIndex).toBe(0);

    runner.end();
    runner.start(
      makeDef({
        steps: [
          { type: 'wait', duration: 100 },
          { type: 'text', text: '不可跳过', skippable: false },
          { type: 'wait', duration: 200 },
        ],
      }),
    );
    expect(runner.canSkip).toBe(true);
    expect(runner.advance()).toBe('step');
    expect(runner.canSkip).toBe(false);
    expect(runner.skip()).toBe(false);
    expect(runner.active).toBe(true);
    expect(runner.stepIndex).toBe(1);
    expect(runner.advance()).toBe('step');
    expect(runner.canSkip).toBe(true);
    expect(runner.skip()).toBe(true);
    expect(runner.active).toBe(false);
  });

  it('end 清空状态且可重新开始新演出', () => {
    const runner = new CutsceneRunner();
    runner.start(makeDef());
    runner.advance();
    runner.end();
    expect(runner.active).toBe(false);
    expect(runner.definition).toBeNull();
    expect(runner.stepIndex).toBe(0);
    expect(runner.currentStep).toBeNull();

    const next = makeDef({
      id: 'next',
      steps: [{ type: 'wait', duration: 10 }],
    });
    expect(runner.start(next)).toBe(true);
    expect(runner.definition).toBe(next);
    expect(runner.stepIndex).toBe(0);
    expect(runner.currentStep?.type).toBe('wait');
  });
});
