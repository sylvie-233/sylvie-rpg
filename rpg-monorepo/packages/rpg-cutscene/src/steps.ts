import type { CutsceneStepDef } from '@sylvie/types';

const DEFAULT_WAIT_MS = 500;
const DEFAULT_FADE_MS = 500;
const DEFAULT_FLASH_MS = 250;

/** 将可选时长规范化为非负毫秒；缺省或非有限值时使用回退值 */
function normalizeDuration(
  value: number | undefined,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, value);
}

/**
 * 步骤自动推进所需的毫秒数；返回 null 表示不会自动推进。
 * 视频与宿主命令由外部事件驱动，其余计时类步骤使用默认值并保证不小于 0。
 */
export function stepAutoAdvanceMs(step: CutsceneStepDef): number | null {
  switch (step.type) {
    case 'wait':
      return normalizeDuration(step.duration, DEFAULT_WAIT_MS);
    case 'fade':
      return normalizeDuration(step.duration, DEFAULT_FADE_MS);
    case 'flash':
      return normalizeDuration(step.duration, DEFAULT_FLASH_MS);
    case 'image':
    case 'text':
      return typeof step.duration === 'number' && step.duration > 0
        ? step.duration
        : null;
    case 'video':
    case 'command':
      return null;
  }
}

/** 是否应等待玩家确认后继续；仅无正数自动推进时长的图片与文本步骤需要确认 */
export function stepWaitsForInput(step: CutsceneStepDef): boolean {
  if (step.type === 'image' || step.type === 'text') {
    return stepAutoAdvanceMs(step) === null;
  }
  return false;
}

/** 生成步骤的中文简短摘要，用于编辑器展示与调试日志 */
export function cutsceneStepSummary(step: CutsceneStepDef): string {
  switch (step.type) {
    case 'video':
      return `视频：${step.src}`;
    case 'image':
      return step.caption ? `图片：${step.caption}` : `图片：${step.src}`;
    case 'text':
      return step.speaker
        ? `文本：${step.speaker}：${step.text}`
        : `文本：${step.text}`;
    case 'wait': {
      const ms = normalizeDuration(step.duration, DEFAULT_WAIT_MS);
      return `等待 ${ms}ms`;
    }
    case 'fade':
      return step.direction === 'in' ? '镜头淡入' : '镜头淡出';
    case 'flash':
      return '镜头闪光';
    case 'command':
      return `镜头命令：${step.command}`;
  }
}
