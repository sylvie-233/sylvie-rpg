/**
 * 剧情演出导演的纯辅助函数：数值校验、颜色解析与缓动名校验。
 * 不依赖 Phaser 运行时，可在无浏览器环境下单测。
 */

export const DEFAULT_CUTSCENE_COLOR = 0xffffff;

const MAX_COLOR_VALUE = 0xffffff;

/** Phaser EaseMap 支持的全部缓动名称；未知名称回退到 Linear，避免相机缓动内部取到 undefined。 */
export const CUTSCENE_EASES = [
  'Linear',
  'Quad',
  'Cubic',
  'Quart',
  'Quint',
  'Sine',
  'Expo',
  'Circ',
  'Elastic',
  'Back',
  'Bounce',
  'Stepped',
  'Power0',
  'Power1',
  'Power2',
  'Power3',
  'Power4',
  'Quad.easeIn',
  'Cubic.easeIn',
  'Quart.easeIn',
  'Quint.easeIn',
  'Sine.easeIn',
  'Expo.easeIn',
  'Circ.easeIn',
  'Elastic.easeIn',
  'Back.easeIn',
  'Bounce.easeIn',
  'Quad.easeOut',
  'Cubic.easeOut',
  'Quart.easeOut',
  'Quint.easeOut',
  'Sine.easeOut',
  'Expo.easeOut',
  'Circ.easeOut',
  'Elastic.easeOut',
  'Back.easeOut',
  'Bounce.easeOut',
  'Quad.easeInOut',
  'Cubic.easeInOut',
  'Quart.easeInOut',
  'Quint.easeInOut',
  'Sine.easeInOut',
  'Expo.easeInOut',
  'Circ.easeInOut',
  'Elastic.easeInOut',
  'Back.easeInOut',
  'Bounce.easeInOut',
] as const;

const EASE_NAME_SET: ReadonlySet<string> = new Set(CUTSCENE_EASES);

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * 解析有限数值并夹在 [min, max] 内；非法值（NaN、Infinity、非数字字符串、布尔等）返回 fallback。
 * 接受数字与数字字符串，便于直接消费 JSON 参数。
 */
export function clampNumber(
  value: unknown,
  fallback: number,
  min: number = -Infinity,
  max: number = Infinity,
): number {
  const safeFallback = Number.isFinite(fallback) ? fallback : 0;
  const parsed = parseFiniteNumber(value);
  if (parsed === null) {
    return safeFallback;
  }
  const lower = Number.isNaN(min) ? -Infinity : min;
  const upper = Number.isNaN(max) ? Infinity : max;
  const low = Math.min(lower, upper);
  const high = Math.max(lower, upper);
  return Math.min(high, Math.max(low, parsed));
}

function normalizeColorNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  const rounded = Math.round(value);
  if (rounded < 0 || rounded > MAX_COLOR_VALUE) {
    return null;
  }
  return rounded;
}

function toColorByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseChannel(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return toColorByte(value);
}

/**
 * 解析 Phaser 相机颜色值，支持：
 * - '#rrggbb' / '#rgb' 十六进制字符串
 * - 0xRRGGBB 数字
 * - [r, g, b] 三元组（通道会夹在 0–255）
 * 非法或缺失时返回 fallback；fallback 本身非法时回退为白色 0xffffff。
 */
export function parseCutsceneColor(
  value: unknown,
  fallback: number = DEFAULT_CUTSCENE_COLOR,
): number {
  const safeFallback = normalizeColorNumber(fallback) ?? DEFAULT_CUTSCENE_COLOR;

  if (typeof value === 'number') {
    return normalizeColorNumber(value) ?? safeFallback;
  }

  if (typeof value === 'string') {
    const text = value.trim();
    const shortMatch = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(text);
    if (shortMatch) {
      const rHex = shortMatch[1] ?? '0';
      const gHex = shortMatch[2] ?? '0';
      const bHex = shortMatch[3] ?? '0';
      const red = parseInt(rHex + rHex, 16);
      const green = parseInt(gHex + gHex, 16);
      const blue = parseInt(bHex + bHex, 16);
      return (red << 16) | (green << 8) | blue;
    }

    const longMatch = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(text);
    if (longMatch) {
      const red = parseInt(longMatch[1] ?? '00', 16);
      const green = parseInt(longMatch[2] ?? '00', 16);
      const blue = parseInt(longMatch[3] ?? '00', 16);
      return (red << 16) | (green << 8) | blue;
    }

    return safeFallback;
  }

  if (Array.isArray(value) && value.length === 3) {
    const tuple = value as readonly unknown[];
    const red = parseChannel(tuple[0]);
    const green = parseChannel(tuple[1]);
    const blue = parseChannel(tuple[2]);
    if (red === null || green === null || blue === null) {
      return safeFallback;
    }
    return (red << 16) | (green << 8) | blue;
  }

  return safeFallback;
}

/** 把 0xRRGGBB 拆成 [r, g, b] 字节，供 Phaser flash/fadeIn/fadeOut 使用。 */
export function colorToRgb(color: number): [number, number, number] {
  const normalized = normalizeColorNumber(color) ?? DEFAULT_CUTSCENE_COLOR;
  return [(normalized >> 16) & 0xff, (normalized >> 8) & 0xff, normalized & 0xff];
}

/** 校验相机缓动名称；非法或缺失时回退到 fallback（默认 Linear）。 */
export function parseCutsceneEase(value: unknown, fallback: string = 'Linear'): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (EASE_NAME_SET.has(trimmed)) {
      return trimmed;
    }
  }
  return EASE_NAME_SET.has(fallback) ? fallback : 'Linear';
}
