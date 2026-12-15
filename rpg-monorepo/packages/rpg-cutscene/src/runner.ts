import type { CutsceneDef, CutsceneStepDef, CutsceneView } from '@sylvie/types';

/** 推进剧情演出的结果 */
export type CutsceneAdvanceResult = 'inactive' | 'step' | 'completed';

/** 根据定义与步骤下标构建演出视图；越界时返回 null */
export function createCutsceneView(
  def: CutsceneDef,
  stepIndex: number,
): CutsceneView | null {
  if (
    !Number.isInteger(stepIndex) ||
    stepIndex < 0 ||
    stepIndex >= def.steps.length
  ) {
    return null;
  }
  const step = def.steps[stepIndex];
  if (!step) {
    return null;
  }
  const skippable = def.skippable !== false && step.skippable !== false;
  return {
    id: def.id,
    ...(def.title !== undefined ? { title: def.title } : {}),
    step,
    stepIndex,
    totalSteps: def.steps.length,
    skippable,
  };
}

/**
 * 剧情演出运行器：维护当前定义、步骤下标与跳过规则。
 * 步骤效果、计时、宿主命令与资源播放由调用方根据当前步骤处理。
 */
export class CutsceneRunner {
  private def: CutsceneDef | null = null;
  private index = 0;
  private playing = false;

  /** 是否正在播放 */
  get active(): boolean {
    return this.playing;
  }

  /** 当前演出定义；未播放时为 null */
  get definition(): CutsceneDef | null {
    return this.def;
  }

  /** 当前步骤下标；未播放时为 0 */
  get stepIndex(): number {
    return this.index;
  }

  /** 当前步骤；未播放时为 null */
  get currentStep(): CutsceneStepDef | null {
    if (!this.playing || !this.def) {
      return null;
    }
    return this.def.steps[this.index] ?? null;
  }

  /** 当前演出与当前步骤均允许跳过时才可跳过 */
  get canSkip(): boolean {
    if (!this.playing || !this.def) {
      return false;
    }
    const step = this.currentStep;
    if (!step) {
      return false;
    }
    return this.def.skippable !== false && step.skippable !== false;
  }

  /** 开始播放；没有步骤时保持未播放并返回 false */
  start(def: CutsceneDef): boolean {
    if (def.steps.length === 0) {
      this.end();
      return false;
    }
    this.def = def;
    this.index = 0;
    this.playing = true;
    return true;
  }

  /** 推进到下一步；已在最后一步时结束并返回 completed */
  advance(): CutsceneAdvanceResult {
    if (!this.playing || !this.def) {
      return 'inactive';
    }
    if (this.index >= this.def.steps.length - 1) {
      this.end();
      return 'completed';
    }
    this.index += 1;
    return 'step';
  }

  /** 仅在允许跳过时结束演出 */
  skip(): boolean {
    if (!this.canSkip) {
      return false;
    }
    this.end();
    return true;
  }

  /** 立即结束并清空播放状态 */
  end(): void {
    this.def = null;
    this.index = 0;
    this.playing = false;
  }

  /** 当前演出视图；未播放时为 null */
  view(): CutsceneView | null {
    if (!this.playing || !this.def) {
      return null;
    }
    return createCutsceneView(this.def, this.index);
  }
}
