/**
 * 图集（TexturePacker JSON Hash）共享校验与元数据约定。
 * 纯函数、不依赖 DOM / Node，可供编辑器、运行时与内容校验脚本复用。
 */

export interface AtlasRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AtlasFrameEntry {
  frame: AtlasRect;
  rotated: boolean;
  trimmed: boolean;
  spriteSourceSize: AtlasRect;
  sourceSize: { w: number; h: number };
}

/** 单个动画的运行时播放参数；缺省由运行时回退为 frameRate 8、repeat -1、yoyo false。 */
export interface AtlasAnimationSetting {
  frameRate?: number;
  repeat?: number;
  yoyo?: boolean;
}

export type AtlasAnimationSettings = Record<string, AtlasAnimationSetting>;

export interface AtlasMeta {
  app?: string;
  version?: string;
  image: string;
  format?: string;
  size: { w: number; h: number };
  scale?: string | number;
  [key: string]: unknown;
}

export interface AtlasDocument {
  frames: Record<string, AtlasFrameEntry>;
  /** 动画名 → 帧名序列；保持 TexturePacker 兼容的简单结构。 */
  animations?: Record<string, string[]>;
  /** 可选动画播放设置，与 animations 的键一一对应。 */
  animationSettings?: AtlasAnimationSettings;
  meta: AtlasMeta;
}

export interface AtlasValidationIssue {
  severity: 'error' | 'warning';
  message: string;
  /** 可选的机器可读错误码，便于编辑器 / 校验脚本分类。 */
  code?: string;
}

export const DEFAULT_ANIMATION_FRAME_RATE = 8;
export const DEFAULT_ANIMATION_REPEAT = -1;

/** 图集 key（文件名去扩展名）与动画名只允许 ASCII 字母、数字、下划线与短横线。 */
export const ATLAS_KEY_PATTERN = /^[A-Za-z0-9_-]+$/;
export const ATLAS_ANIMATION_NAME_PATTERN = /^[A-Za-z0-9_-]+$/;

export function isValidAtlasKey(name: string): boolean {
  return ATLAS_KEY_PATTERN.test(name);
}

export function isValidAnimationName(name: string): boolean {
  return ATLAS_ANIMATION_NAME_PATTERN.test(name);
}

/**
 * 清洗帧名 / 动画名 / 图集名：
 * - ASCII 字母、数字、下划线与短横线原样保留，其它 ASCII 字符折叠为下划线（保持旧英文命名规则）；
 * - 非 ASCII 字符按 Unicode 码点编码为 `u<十六进制>`，例如「英雄-0」→ `u82f1_u96c4-0`，
 *   既保证确定性、全局可区分，也避免中文前缀被清空后动画分组消失。
 */
export function sanitizeFrameName(name: string): string {
  const trimmed = name.replace(/\.(png|webp|jpe?g)$/i, '').trim();
  let encoded = '';
  for (const char of trimmed) {
    if (/^[A-Za-z0-9_-]$/.test(char)) {
      encoded += char;
      continue;
    }
    const codePoint = char.codePointAt(0) ?? 0;
    if (codePoint > 0x7f) {
      if (encoded && !/[_-]$/.test(encoded)) {
        encoded += '_';
      }
      encoded += `u${codePoint.toString(16)}`;
    } else {
      encoded += '_';
    }
  }
  const base = encoded.replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  return base || 'frame';
}

/** 将任意输入归一化为正数帧率；0、负数与非数字回退到 fallback。 */
export function normalizeAtlasFrameRate(
  value: unknown,
  fallback = DEFAULT_ANIMATION_FRAME_RATE,
): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

/** repeat 约定：-1 无限循环，0 播放一次，N 为额外循环次数。 */
export function normalizeAtlasRepeat(
  value: unknown,
  fallback = DEFAULT_ANIMATION_REPEAT,
): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= -1
    ? value
    : fallback;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_IHDR = [0x49, 0x48, 0x44, 0x52] as const;

/**
 * 读取 PNG 签名与 IHDR 宽高。
 * 格式无效、截断或尺寸为 0 时返回 null。
 */
export function readPngDimensions(
  input: Uint8Array | ArrayBuffer,
): { width: number; height: number } | null {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 33) {
    return null;
  }
  for (let index = 0; index < PNG_SIGNATURE.length; index += 1) {
    if (bytes[index] !== PNG_SIGNATURE[index]) {
      return null;
    }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13) {
    return null;
  }
  for (let index = 0; index < PNG_IHDR.length; index += 1) {
    if (bytes[12 + index] !== PNG_IHDR[index]) {
      return null;
    }
  }
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateRect(
  value: unknown,
  label: string,
  issues: AtlasValidationIssue[],
): value is AtlasRect {
  if (!isRecord(value)) {
    issues.push({ severity: 'error', code: 'frame.rect', message: `${label} 缺少矩形信息` });
    return false;
  }
  const { x, y, w, h } = value;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(w) || !isFiniteNumber(h)) {
    issues.push({ severity: 'error', code: 'frame.rect', message: `${label} 坐标或尺寸不是有效数字` });
    return false;
  }
  if (w <= 0 || h <= 0) {
    issues.push({ severity: 'error', code: 'frame.size', message: `${label} 尺寸必须大于 0` });
    return false;
  }
  if (x < 0 || y < 0) {
    issues.push({ severity: 'error', code: 'frame.position', message: `${label} 坐标不能为负数` });
    return false;
  }
  return true;
}

/**
 * 校验 TexturePacker JSON Hash 图集：
 * 帧矩形与边界、sourceSize、trim 区域、动画引用、动画名与动画播放参数范围。
 */
export function validateAtlasDocument(atlas: AtlasDocument): AtlasValidationIssue[] {
  const issues: AtlasValidationIssue[] = [];
  const raw = atlas as unknown;
  const source = isRecord(raw) ? raw : {};
  const frames = isRecord(source.frames) ? source.frames : null;
  if (!frames) {
    issues.push({ severity: 'error', code: 'frames.missing', message: '图集缺少 frames 对象' });
  }
  const frameNames = frames ? Object.keys(frames) : [];
  if (frameNames.length === 0) {
    issues.push({ severity: 'error', code: 'frames.empty', message: '图集中没有帧' });
  }

  const meta = isRecord(source.meta) ? source.meta : null;
  const size = meta && isRecord(meta.size) ? meta.size : null;
  const sizeWidth = size && isFiniteNumber(size.w) ? size.w : 0;
  const sizeHeight = size && isFiniteNumber(size.h) ? size.h : 0;
  const hasValidSize =
    Boolean(size) &&
    sizeWidth > 0 &&
    sizeHeight > 0 &&
    Number.isInteger(sizeWidth) &&
    Number.isInteger(sizeHeight);
  if (!hasValidSize) {
    issues.push({
      severity: 'error',
      code: 'meta.size',
      message: '图集 meta.size 必须是大于 0 的整数尺寸',
    });
  }
  if (!meta || typeof meta.image !== 'string' || !meta.image.trim()) {
    issues.push({ severity: 'error', code: 'meta.image', message: '图集 meta.image 不能为空' });
  }

  if (frames) {
    for (const name of frameNames) {
      const entry = frames[name];
      if (!isRecord(entry)) {
        issues.push({ severity: 'error', code: 'frame.missing', message: `帧 ${name} 不是有效对象` });
        continue;
      }
      if (!name.trim()) {
        issues.push({ severity: 'error', code: 'frame.name', message: '帧名不能为空' });
      }
      const frame = entry.frame;
      const frameValid = validateRect(frame, `帧 ${name} 的 frame`, issues);
      if (frameValid && hasValidSize) {
        if (frame.x + frame.w > sizeWidth || frame.y + frame.h > sizeHeight) {
          issues.push({
            severity: 'error',
            code: 'frame.bounds',
            message: `帧 ${name} 超出图集尺寸 ${sizeWidth}×${sizeHeight}`,
          });
        }
      }
      const sourceSize = entry.sourceSize;
      let sourceValid = false;
      if (!isRecord(sourceSize)) {
        issues.push({
          severity: 'error',
          code: 'frame.sourceSize',
          message: `帧 ${name} 缺少 sourceSize`,
        });
      } else if (
        !isFiniteNumber(sourceSize.w) ||
        !isFiniteNumber(sourceSize.h) ||
        sourceSize.w <= 0 ||
        sourceSize.h <= 0
      ) {
        issues.push({
          severity: 'error',
          code: 'frame.sourceSize',
          message: `帧 ${name} 的 sourceSize 必须大于 0`,
        });
      } else {
        sourceValid = true;
      }
      const trimmed = entry.trimmed === true;
      if (entry.trimmed !== undefined && typeof entry.trimmed !== 'boolean') {
        issues.push({
          severity: 'error',
          code: 'frame.trimmed',
          message: `帧 ${name} 的 trimmed 必须为布尔值`,
        });
      }
      const spriteSourceSize = entry.spriteSourceSize;
      if (spriteSourceSize === undefined) {
        if (trimmed) {
          issues.push({
            severity: 'error',
            code: 'frame.trim',
            message: `帧 ${name} 标记为 trimmed 但缺少 spriteSourceSize`,
          });
        }
      } else if (validateRect(spriteSourceSize, `帧 ${name} 的 spriteSourceSize`, issues)) {
        if (sourceValid && isRecord(sourceSize)) {
          if (
            spriteSourceSize.x + spriteSourceSize.w > (sourceSize.w as number) ||
            spriteSourceSize.y + spriteSourceSize.h > (sourceSize.h as number)
          ) {
            issues.push({
              severity: 'error',
              code: 'frame.trim',
              message: `帧 ${name} 的 trim 区域超出源画布`,
            });
          }
        }
        if (
          frameValid &&
          !trimmed &&
          (spriteSourceSize.x !== 0 ||
            spriteSourceSize.y !== 0 ||
            spriteSourceSize.w !== frame.w ||
            spriteSourceSize.h !== frame.h)
        ) {
          issues.push({
            severity: 'warning',
            code: 'frame.trim',
            message: `帧 ${name} 未标记 trimmed，但 spriteSourceSize 与 frame 不一致`,
          });
        }
      }
    }
  }

  const animations = source.animations;
  let animationRecord: Record<string, unknown> | null = null;
  if (animations !== undefined) {
    if (!isRecord(animations)) {
      issues.push({
        severity: 'error',
        code: 'animations.type',
        message: '图集 animations 必须是动画名到帧数组的映射',
      });
    } else {
      animationRecord = animations;
      for (const [animation, names] of Object.entries(animations)) {
        if (!isValidAnimationName(animation)) {
          issues.push({
            severity: 'error',
            code: 'animation.name',
            message: `动画名不合法：${animation}（仅允许字母、数字、下划线和短横线）`,
          });
        }
        if (!Array.isArray(names) || names.length === 0) {
          issues.push({
            severity: 'warning',
            code: 'animation.empty',
            message: `动画 ${animation} 没有帧`,
          });
          continue;
        }
        const seen = new Set<string>();
        for (const frameName of names) {
          if (
            typeof frameName !== 'string' ||
            !frames ||
            !Object.hasOwn(frames, frameName) ||
            !frames[frameName]
          ) {
            issues.push({
              severity: 'error',
              code: 'animation.frame',
              message: `动画 ${animation} 引用了不存在的帧：${String(frameName)}`,
            });
          }
          if (typeof frameName === 'string') {
            if (seen.has(frameName)) {
              issues.push({
                severity: 'warning',
                code: 'animation.duplicate',
                message: `动画 ${animation} 重复引用帧：${frameName}`,
              });
            }
            seen.add(frameName);
          }
        }
      }
    }
  }

  const settings = source.animationSettings;
  if (settings !== undefined) {
    if (!isRecord(settings)) {
      issues.push({
        severity: 'error',
        code: 'animationSettings.type',
        message: '图集 animationSettings 必须是动画名到设置对象的映射',
      });
    } else {
      for (const [animation, setting] of Object.entries(settings)) {
        if (!animationRecord || !Object.hasOwn(animationRecord, animation)) {
          issues.push({
            severity: 'error',
            code: 'animationSettings.missing',
            message: `animationSettings 引用了不存在的动画：${animation}`,
          });
        }
        if (!isRecord(setting)) {
          issues.push({
            severity: 'error',
            code: 'animationSettings.value',
            message: `动画 ${animation} 的设置必须是对象`,
          });
          continue;
        }
        if (setting.frameRate !== undefined) {
          if (
            !isFiniteNumber(setting.frameRate) ||
            setting.frameRate <= 0
          ) {
            issues.push({
              severity: 'error',
              code: 'animationSettings.frameRate',
              message: `动画 ${animation} 的 frameRate 必须是正数`,
            });
          }
        }
        if (setting.repeat !== undefined) {
          if (
            !isFiniteNumber(setting.repeat) ||
            !Number.isInteger(setting.repeat) ||
            setting.repeat < -1
          ) {
            issues.push({
              severity: 'error',
              code: 'animationSettings.repeat',
              message: `动画 ${animation} 的 repeat 必须是 >= -1 的整数`,
            });
          }
        }
        if (setting.yoyo !== undefined && typeof setting.yoyo !== 'boolean') {
          issues.push({
            severity: 'error',
            code: 'animationSettings.yoyo',
            message: `动画 ${animation} 的 yoyo 必须是布尔值`,
          });
        }
      }
    }
  }

  return issues;
}
