/** 图集引用扫描：地图 NPC 属性与游戏源码中的图集/动画/帧引用。纯函数，便于单测。 */

export type AtlasReferenceUse = 'atlas' | 'animation' | 'frame';

export interface AtlasReference {
  kind: 'map' | 'source';
  /** 地图引用时是 mapId；源码引用时是相对仓库路径 */
  source: string;
  mapId?: string;
  objectName?: string;
  objectType?: string;
  sprite?: string;
  animation?: string;
  animationName?: string;
  frame?: string;
  uses: AtlasReferenceUse[];
  /** 动画运行时 key 或帧名是否存在于当前图集；未知时为 false */
  animationExists?: boolean;
  frameExists?: boolean;
  detail?: string;
}

interface RawMapObject {
  name?: unknown;
  type?: unknown;
  properties?: { name?: unknown; value?: unknown }[];
}

interface RawMapLayer {
  type?: unknown;
  objects?: RawMapObject[];
}

interface RawMapDocument {
  layers?: RawMapLayer[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function propertyValue(object: RawMapObject, name: string): string {
  const entry = object.properties?.find((property) => property.name === name);
  return typeof entry?.value === 'string' ? entry.value.trim() : '';
}

/**
 * 扫描 maps/*.json 的对象层，收集使用了指定图集（sprite）、
 * 运行时动画 key（`<atlas>-<animation>`）或帧名（frame）的地图对象。
 */
export function collectAtlasMapReferences(
  atlasName: string,
  maps: Record<string, unknown>,
  frameNames: ReadonlySet<string> = new Set(),
  animationNames: ReadonlySet<string> = new Set(),
): AtlasReference[] {
  const references: AtlasReference[] = [];
  const runtimeKeys = new Map<string, string>();
  for (const animation of animationNames) {
    runtimeKeys.set(`${atlasName}-${animation}`, animation);
  }
  for (const [mapId, rawMap] of Object.entries(maps)) {
    if (!isRecord(rawMap)) {
      continue;
    }
    const map = rawMap as RawMapDocument;
    if (!Array.isArray(map.layers)) {
      continue;
    }
    for (const layer of map.layers) {
      if (!isRecord(layer) || layer.type !== 'objectgroup' || !Array.isArray(layer.objects)) {
        continue;
      }
      for (const object of layer.objects) {
        if (!isRecord(object)) {
          continue;
        }
        const objectRecord = object as RawMapObject;
        const sprite = propertyValue(objectRecord, 'sprite');
        const animation = propertyValue(objectRecord, 'animation');
        const frame = propertyValue(objectRecord, 'frame');
        const uses: AtlasReferenceUse[] = [];
        if (sprite === atlasName) {
          uses.push('atlas');
        }
        let animationName: string | undefined;
        if (animation) {
          const matched = runtimeKeys.get(animation);
          if (matched !== undefined) {
            animationName = matched;
            uses.push('animation');
          } else if (animation.startsWith(`${atlasName}-`)) {
            animationName = animation.slice(atlasName.length + 1);
            uses.push('animation');
          }
        }
        if (frame && sprite === atlasName) {
          uses.push('frame');
        }
        if (uses.length === 0) {
          continue;
        }
        const objectName =
          typeof objectRecord.name === 'string' ? objectRecord.name : '';
        const objectType =
          typeof objectRecord.type === 'string' ? objectRecord.type : '';
        references.push({
          kind: 'map',
          source: mapId,
          mapId,
          objectName,
          objectType,
          ...(sprite ? { sprite } : {}),
          ...(animation ? { animation } : {}),
          ...(animationName !== undefined ? { animationName } : {}),
          ...(frame ? { frame } : {}),
          uses,
          ...(animationName !== undefined
            ? { animationExists: runtimeKeys.has(animation) }
            : {}),
          ...(frame ? { frameExists: frameNames.has(frame) } : {}),
        });
      }
    }
  }
  return references.sort((left, right) => {
    const mapCompare = left.source.localeCompare(right.source);
    return mapCompare !== 0
      ? mapCompare
      : (left.objectName ?? '').localeCompare(right.objectName ?? '');
  });
}

/**
 * 扫描游戏源码中的字符串字面量，找出直接引用图集、运行时动画 key 或帧名的位置。
 * 只识别 ASCII 图集标识符（与编辑器 sanitize 后的名称一致）。
 */
export function collectAtlasSourceReferences(
  atlasName: string,
  files: Record<string, string>,
  frameNames: ReadonlySet<string> = new Set(),
  animationNames: ReadonlySet<string> = new Set(),
): AtlasReference[] {
  const runtimeKeys = new Map<string, string>();
  for (const animation of animationNames) {
    runtimeKeys.set(`${atlasName}-${animation}`, animation);
  }
  const references: AtlasReference[] = [];
  for (const [file, text] of Object.entries(files)) {
    const tokens = new Set<string>();
    const pattern = /['"`]([A-Za-z0-9_-]+)['"`]/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const token = match[1];
      if (token) {
        tokens.add(token);
      }
    }
    const uses = new Set<AtlasReferenceUse>();
    const animations = new Set<string>();
    const frames = new Set<string>();
    for (const token of tokens) {
      if (token === atlasName) {
        uses.add('atlas');
        continue;
      }
      const animationName = runtimeKeys.get(token);
      if (animationName !== undefined) {
        uses.add('animation');
        animations.add(animationName);
        continue;
      }
      if (frameNames.has(token)) {
        uses.add('frame');
        frames.add(token);
      }
    }
    if (uses.size === 0) {
      continue;
    }
    const detailParts: string[] = [];
    if (uses.has('atlas')) {
      detailParts.push(`图集 ${atlasName}`);
    }
    if (animations.size > 0) {
      detailParts.push(`动画 ${[...animations].join('、')}`);
    }
    if (frames.size > 0) {
      detailParts.push(`帧 ${[...frames].join('、')}`);
    }
    const firstAnimation = [...animations][0];
    const firstFrame = [...frames][0];
    references.push({
      kind: 'source',
      source: file,
      uses: [...uses],
      ...(firstAnimation
        ? { animation: `${atlasName}-${firstAnimation}`, animationName: firstAnimation }
        : {}),
      ...(firstFrame ? { frame: firstFrame } : {}),
      detail: `源码引用：${detailParts.join('，')}`,
    });
  }
  return references.sort((left, right) => left.source.localeCompare(right.source));
}
