/**
 * 透明动画 SVG 导出：嵌入 PNG 帧，用 SMIL opacity 动画精确控制每帧时长。
 * SVG 为矢量容器，viewBox 可无损缩放到任意分辨率；alpha 通道完整保留。
 */

export interface SvgExportFrame {
  /** PNG data URL 或可访问的图片 URL */
  image: string;
  delayMs: number;
  name?: string;
}

export interface SvgExportOptions {
  width: number;
  height: number;
  frames: SvgExportFrame[];
  /** 是否无限循环（默认 true） */
  loop?: boolean;
  title?: string;
  /** 像素风渲染（默认 true） */
  pixelated?: boolean;
  /** 背景色；缺省透明 */
  background?: string | null;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function formatNumber(value: number): string {
  return Number(value.toFixed(6)).toString();
}

function normalizeDelay(delayMs: number): number {
  return Number.isFinite(delayMs) && delayMs > 0 ? Math.max(1, Math.round(delayMs)) : 1;
}

export function buildAnimatedSvg(options: SvgExportOptions): string {
  if (
    !Number.isFinite(options.width) ||
    !Number.isFinite(options.height) ||
    options.width <= 0 ||
    options.height <= 0
  ) {
    throw new Error('导出 SVG 的画布宽高必须为正数');
  }
  const width = Math.max(1, Math.round(options.width));
  const height = Math.max(1, Math.round(options.height));
  if (options.frames.length === 0) {
    throw new Error('导出 SVG 至少需要一帧');
  }
  const delays = options.frames.map((frame) => normalizeDelay(frame.delayMs));
  const total = delays.reduce((sum, delay) => sum + delay, 0);
  const loop = options.loop !== false;
  const pixelated = options.pixelated !== false;
  const title = options.title?.trim() || 'Sprite Animation';
  const repeatCount = loop ? 'indefinite' : '1';
  const fillMode = loop ? '' : ' fill="freeze"';

  const imageTags = options.frames.map((frame, index) => {
    const image = escapeXml(frame.image);
    const delay = delays[index] ?? 1;
    if (options.frames.length === 1) {
      return `    <image href="${image}" x="0" y="0" width="${width}" height="${height}" opacity="1" />`;
    }
    const start = delays
      .slice(0, index)
      .reduce((sum, value) => sum + value, 0);
    const end = start + delay;
    const s = start / total;
    const e = end / total;
    let values: string;
    let keyTimes: string;
    if (index === 0) {
      values = '1;1;0;0';
      keyTimes = `0;${formatNumber(e)};${formatNumber(e)};1`;
    } else if (end >= total) {
      values = '0;0;1;1';
      keyTimes = `0;${formatNumber(s)};${formatNumber(s)};1`;
    } else {
      values = '0;0;1;1;0;0';
      keyTimes = `0;${formatNumber(s)};${formatNumber(s)};${formatNumber(e)};${formatNumber(e)};1`;
    }
    // 首帧静态 opacity=1 作为不支持 SMIL 的渲染器回退，SMIL 动画仍从 keyTime 0 的 1 开始
    return `    <image href="${image}" x="0" y="0" width="${width}" height="${height}" opacity="${index === 0 ? '1' : '0'}">
      <animate attributeName="opacity" values="${values}" keyTimes="${keyTimes}" dur="${total}ms" begin="0s" repeatCount="${repeatCount}" calcMode="linear"${fillMode} />
    </image>`;
  });

  const styleLines = [];
  if (pixelated) {
    styleLines.push('image { image-rendering: pixelated; }');
  }
  styleLines.push('svg { shape-rendering: crispEdges; }');

  const backgroundTag = options.background
    ? `  <rect width="${width}" height="${height}" fill="${escapeXml(options.background)}" />\n`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <style>${styleLines.join(' ')}</style>
${backgroundTag}  <g>
${imageTags.join('\n')}
  </g>
</svg>
`;
}
