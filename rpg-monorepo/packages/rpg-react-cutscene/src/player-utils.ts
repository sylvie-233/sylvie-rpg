import type { CutsceneStepDef, CutsceneView } from '@sylvie/types';

/** 可直接交给浏览器加载的媒体协议 */
const DIRECT_MEDIA_PATTERN = /^(?:data|blob|https?):/i;

/**
 * 解析剧情演出中使用的媒体地址。
 *
 * 顺序：
 * 1. 空路径直接回退为空字符串；
 * 2. 宿主提供 resolver 时优先使用（内容包通常保存资源键而非真实路径）；
 * 3. 未提供 resolver 时，`data:` / `blob:` / `http(s):` 与相对路径均原样使用。
 */
export function resolveCutsceneMedia(
  src: string,
  kind: 'video' | 'image',
  resolveAsset?: (kind: 'video' | 'image', src: string) => string,
): string {
  const trimmed = src.trim();
  if (!trimmed) {
    return '';
  }
  if (resolveAsset) {
    const resolved = resolveAsset(kind, trimmed);
    return typeof resolved === 'string' ? resolved.trim() : '';
  }
  if (DIRECT_MEDIA_PATTERN.test(trimmed)) {
    return trimmed;
  }
  return trimmed;
}

/**
 * 计算实际播放音量：步骤音量与全局音量相乘，并限制在 0..1。
 * 缺省或非有限数值按 1 处理。
 */
export function normalizeCutsceneVolume(
  stepVolume?: number,
  globalVolume?: number,
): number {
  const step =
    typeof stepVolume === 'number' && Number.isFinite(stepVolume) ? stepVolume : 1;
  const global =
    typeof globalVolume === 'number' && Number.isFinite(globalVolume) ? globalVolume : 1;
  const mixed = Math.min(1, step * global);
  return Math.min(1, Math.max(0, mixed));
}

/** 图片与文本步骤可通过点击 / Enter / Space 确认推进 */
export function canAdvanceOnConfirm(step: CutsceneStepDef): boolean {
  return step.type === 'image' || step.type === 'text';
}

/** 步骤进度文案，例如 `2 / 5` */
export function stepProgressLabel(view: CutsceneView): string {
  return `${view.stepIndex + 1} / ${view.totalSteps}`;
}
