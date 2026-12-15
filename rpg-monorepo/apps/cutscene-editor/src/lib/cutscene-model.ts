import { cutsceneStepSummary } from '@sylvie/rpg-cutscene';
import type {
  CutsceneDef,
  CutsceneStepDef,
  CutsceneTriggerDef,
  GameEffect,
} from '@sylvie/types';

export interface ReferenceOption {
  id: string;
  name: string;
}

export interface CutsceneReferences {
  flags: string[];
  achievements: ReferenceOption[];
  maps: ReferenceOption[];
  speakers: string[];
  characters: ReferenceOption[];
  items: ReferenceOption[];
  quests: ReferenceOption[];
  encounters: ReferenceOption[];
  shops: ReferenceOption[];
  puzzles: ReferenceOption[];
  cutscenes: ReferenceOption[];
  /** 小游戏定义（startMiniGame 效果引用） */
  miniGames?: ReferenceOption[];
}

export interface CutsceneMediaItem {
  /** 去掉扩展名后的资源键 */
  key: string;
  fileName: string;
  kind: 'video' | 'image';
  /** 编辑器媒体接口地址：/api/media?file=<encoded> */
  url: string;
}

export interface CutsceneIssue {
  severity: 'error' | 'warning';
  message: string;
  path?: string;
}

/** 步骤 effects / command args 的 JSON 文本编辑草稿 */
export interface CutsceneJsonDraft {
  text: string;
  error?: string;
}

export const DEFAULT_MEDIA_DIR_HINT = 'contents/<game>/ui/assets/cutscenes/';

export interface CutsceneValidationOptions {
  /** 提供媒体目录清单时检查本地媒体资源是否存在；缺失记为 warning */
  media?: readonly CutsceneMediaItem[];
  /** 媒体缺失提示中展示的项目媒体目录（由服务端按当前游戏注入） */
  mediaDirHint?: string;
}

export type CutsceneValidationInput =
  | CutsceneValidationOptions
  | readonly CutsceneMediaItem[];

function resolveValidationMedia(
  input: CutsceneValidationInput | undefined,
): readonly CutsceneMediaItem[] | undefined {
  if (!input) {
    return undefined;
  }
  if (Array.isArray(input)) {
    return input as readonly CutsceneMediaItem[];
  }
  return (input as CutsceneValidationOptions).media;
}

function resolveValidationMediaDirHint(
  input: CutsceneValidationInput | undefined,
): string {
  if (!input || Array.isArray(input)) {
    return DEFAULT_MEDIA_DIR_HINT;
  }
  const hint = (input as CutsceneValidationOptions).mediaDirHint?.trim();
  return hint || DEFAULT_MEDIA_DIR_HINT;
}

export interface CutsceneNormalizeResult {
  cutscene: CutsceneDef;
  issues: string[];
}

export interface CutsceneMapNormalizeResult {
  cutscenes: Record<string, CutsceneDef>;
  issues: string[];
}

export const CUTSCENE_ID_PATTERN = /^[a-z][a-z0-9_]*$/;

export const TRIGGER_TYPES = [
  { value: 'flag', label: '旗帜变化' },
  { value: 'achievement', label: '成就解锁' },
  { value: 'enter-map', label: '进入地图' },
  { value: 'manual', label: '手动触发' },
] as const;

export type TriggerType = (typeof TRIGGER_TYPES)[number]['value'];

export const STEP_TYPES = [
  { value: 'video', label: '视频' },
  { value: 'image', label: '图片' },
  { value: 'text', label: '文本字幕' },
  { value: 'wait', label: '等待' },
  { value: 'fade', label: '淡入淡出' },
  { value: 'flash', label: '闪光' },
  { value: 'command', label: '场景命令' },
] as const;

export type StepType = (typeof STEP_TYPES)[number]['value'];

export interface CommandPreset {
  value: string;
  label: string;
  defaultArgs?: Record<string, unknown>;
}

/** 内置 Phaser 导演与宿主命令预设；仍可在界面输入自定义命令 */
export const COMMAND_PRESETS: readonly CommandPreset[] = [
  {
    value: 'camera.pan',
    label: 'camera.pan · 镜头平移到坐标',
    defaultArgs: { x: 0, y: 0, duration: 800 },
  },
  {
    value: 'camera.move',
    label: 'camera.move · 镜头平移（别名）',
    defaultArgs: { x: 0, y: 0, duration: 800 },
  },
  {
    value: 'camera.zoom',
    label: 'camera.zoom · 镜头缩放',
    defaultArgs: { zoom: 1.5, duration: 600 },
  },
  {
    value: 'camera.shake',
    label: 'camera.shake · 镜头震动',
    defaultArgs: { duration: 500, intensity: 0.01 },
  },
  {
    value: 'camera.flash',
    label: 'camera.flash · 镜头闪光',
    defaultArgs: { duration: 300, color: '#ffffff' },
  },
  {
    value: 'camera.fade',
    label: 'camera.fade · 镜头淡入淡出',
    defaultArgs: { direction: 'out', duration: 500, color: '#000000' },
  },
  {
    value: 'camera.reset',
    label: 'camera.reset · 恢复镜头',
    defaultArgs: { duration: 500 },
  },
  {
    value: 'world.focus',
    label: 'world.focus · 镜头聚焦地图格',
    defaultArgs: { x: 10, y: 10, duration: 700, zoom: 1.15 },
  },
  {
    value: 'wait',
    label: 'wait · 宿主侧等待',
    defaultArgs: { duration: 500 },
  },
  {
    value: 'world.refresh',
    label: 'world.refresh · 刷新当前地图',
    defaultArgs: { reason: 'cutscene' },
  },
];

/** 便于界面提示的 GameEffect 类型列表 */
export const EFFECT_TYPE_HINTS = [
  'setFlag',
  'giveItem',
  'takeItem',
  'giveGold',
  'takeGold',
  'healParty',
  'joinParty',
  'startQuest',
  'advanceQuest',
  'completeQuest',
  'startBattle',
  'openShop',
  'rest',
  'warp',
  'affinity',
  'puzzleSwitch',
  'playCutscene',
  'startMiniGame',
  'openCustomScreen',
  'notify',
  'ending',
] as const;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 通过 defineProperty 写入键，避免 JSON 中的 __proto__ 键污染原型 */
function setOwnEntry(
  target: Record<string, CutsceneDef>,
  key: string,
  value: CutsceneDef,
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '未知错误';
}

/* ------------------------------------------------------------------ */
/* 默认值与步骤工具                                                     */
/* ------------------------------------------------------------------ */

export function createTrigger(type: TriggerType): CutsceneTriggerDef {
  switch (type) {
    case 'flag':
      return { type: 'flag', flag: '' };
    case 'achievement':
      return { type: 'achievement', achievementId: '' };
    case 'enter-map':
      return { type: 'enter-map', mapId: '' };
    default:
      return { type: 'manual' };
  }
}

export function createStep(type: StepType): CutsceneStepDef {
  switch (type) {
    case 'video':
      return { type: 'video', src: '', volume: 1 };
    case 'image':
      return { type: 'image', src: '', duration: 2500, fit: 'cover' };
    case 'text':
      return { type: 'text', text: '', speaker: '', duration: 2000 };
    case 'wait':
      return { type: 'wait', duration: 500 };
    case 'fade':
      return { type: 'fade', direction: 'out', color: '#000000', duration: 500 };
    case 'flash':
      return { type: 'flash', color: '#ffffff', duration: 250, intensity: 0.8 };
    case 'command':
      return {
        type: 'command',
        command: 'camera.shake',
        args: { duration: 500, intensity: 0.01 },
      };
    default:
      return { type: 'text', text: '', duration: 2000 };
  }
}

export function createCutscene(id: string): CutsceneDef {
  return {
    id,
    title: '新剧情演出',
    description: '',
    triggers: [],
    once: true,
    skippable: true,
    steps: [
      {
        type: 'text',
        speaker: '旁白',
        text: '新剧情演出',
        duration: 2000,
      },
    ],
  };
}

export function duplicateStep(step: CutsceneStepDef): CutsceneStepDef {
  return structuredClone(step);
}

export function reorderStep(
  steps: readonly CutsceneStepDef[],
  from: number,
  to: number,
): CutsceneStepDef[] {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= steps.length ||
    to >= steps.length
  ) {
    return [...steps];
  }
  const next = [...steps];
  const [moved] = next.splice(from, 1);
  if (!moved) {
    return [...steps];
  }
  next.splice(to, 0, moved);
  return next;
}

export function stepDisplayName(step: CutsceneStepDef): string {
  return STEP_TYPES.find((option) => option.value === step.type)?.label ?? step.type;
}

/** 步骤预览摘要：复用 rpg-cutscene 的运行期摘要，保证与播放器一致 */
export function stepSummary(step: CutsceneStepDef): string {
  return cutsceneStepSummary(step);
}

export function cutsceneSummary(def: CutsceneDef): string {
  const stepCount = def.steps.length;
  const triggerCount = def.triggers?.length ?? 0;
  const firstStep = def.steps[0];
  const first = firstStep ? cutsceneStepSummary(firstStep) : '暂无步骤';
  return `${stepCount} 步 · ${triggerCount} 个触发器 · ${first}`;
}

export function describeTrigger(trigger: CutsceneTriggerDef): string {
  switch (trigger.type) {
    case 'flag':
      return trigger.value === false
        ? `旗帜 ${trigger.flag || '?'} = false`
        : `旗帜 ${trigger.flag || '?'}`;
    case 'achievement':
      return `成就 ${trigger.achievementId || '?'}`;
    case 'enter-map':
      return `进入地图 ${trigger.mapId || '?'}`;
    case 'manual':
      return '手动触发';
    default:
      return '未知触发器';
  }
}

export function triggerTypeLabel(type: TriggerType): string {
  return TRIGGER_TYPES.find((option) => option.value === type)?.label ?? type;
}

export function nextCutsceneId(
  existing: readonly string[],
  base = 'new_cutscene',
): string {
  const used = new Set(existing);
  if (!used.has(base)) {
    return base;
  }
  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export function cutsceneMatchesSearch(def: CutsceneDef, keyword: string): boolean {
  const needle = keyword.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  const stepTexts = def.steps.map((step) => {
    switch (step.type) {
      case 'video':
        return `${step.src} ${step.poster ?? ''} ${step.label ?? ''}`;
      case 'image':
        return `${step.src} ${step.caption ?? ''} ${step.label ?? ''}`;
      case 'text':
        return `${step.speaker ?? ''} ${step.text} ${step.label ?? ''}`;
      case 'command':
        return `${step.command} ${step.label ?? ''}`;
      default:
        return step.label ?? '';
    }
  });
  const haystack = [
    def.id,
    def.title ?? '',
    def.description ?? '',
    ...(def.triggers ?? []).map(describeTrigger),
    ...stepTexts,
  ]
    .join('\n')
    .toLowerCase();
  return haystack.includes(needle);
}

/* ------------------------------------------------------------------ */
/* 规范化                                                               */
/* ------------------------------------------------------------------ */

function normalizeTrigger(raw: unknown): CutsceneTriggerDef | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  switch (raw.type) {
    case 'flag': {
      const flag = asString(raw.flag);
      return {
        type: 'flag',
        flag,
        ...(typeof raw.value === 'boolean' ? { value: raw.value } : {}),
      };
    }
    case 'achievement':
      return { type: 'achievement', achievementId: asString(raw.achievementId) };
    case 'enter-map':
      return { type: 'enter-map', mapId: asString(raw.mapId) };
    case 'manual':
      return { type: 'manual' };
    default:
      return undefined;
  }
}

function normalizeStep(
  raw: unknown,
  path: string,
  report: (path: string, message: string) => void,
): CutsceneStepDef | undefined {
  if (!isRecord(raw)) {
    report(path, '步骤格式无效');
    return undefined;
  }
  const type = raw.type;
  if (
    typeof type !== 'string' ||
    !STEP_TYPES.some((option) => option.value === type)
  ) {
    report(`${path}.type`, `未知步骤类型：${typeof type === 'string' ? type : '缺失'}`);
    return undefined;
  }

  const base: {
    label?: string;
    skippable?: boolean;
    effects?: GameEffect[];
  } = {};

  if (raw.label !== undefined) {
    if (typeof raw.label === 'string') {
      const label = raw.label.trim();
      if (label) {
        base.label = label;
      }
    } else {
      report(`${path}.label`, 'label 必须是字符串');
    }
  }
  if (raw.skippable !== undefined) {
    if (typeof raw.skippable === 'boolean') {
      base.skippable = raw.skippable;
    } else {
      report(`${path}.skippable`, 'skippable 必须是布尔值');
    }
  }
  if (raw.effects !== undefined) {
    if (!Array.isArray(raw.effects)) {
      report(`${path}.effects`, 'effects 必须是数组');
    } else {
      const effects: GameEffect[] = [];
      raw.effects.forEach((effect, index) => {
        if (!isRecord(effect) || typeof effect.type !== 'string' || !effect.type.trim()) {
          report(`${path}.effects[${index}]`, '效果必须是带 type 的对象');
          return;
        }
        effects.push({ ...effect, type: effect.type.trim() } as GameEffect);
      });
      if (effects.length > 0) {
        base.effects = effects;
      }
    }
  }

  const readString = (key: string): string | undefined => {
    const value = raw[key];
    if (value === undefined || value === null) {
      return undefined;
    }
    if (typeof value === 'string') {
      return value.trim();
    }
    report(`${path}.${key}`, `${key} 必须是字符串`);
    return undefined;
  };
  const readNumber = (key: string): number | undefined => {
    const value = raw[key];
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    report(`${path}.${key}`, `${key} 必须是有限数字`);
    return undefined;
  };
  const readBool = (key: string): boolean | undefined => {
    const value = raw[key];
    if (value === undefined || value === null) {
      return undefined;
    }
    if (typeof value === 'boolean') {
      return value;
    }
    report(`${path}.${key}`, `${key} 必须是布尔值`);
    return undefined;
  };

  switch (type as StepType) {
    case 'video': {
      const src = readString('src') ?? '';
      const poster = readString('poster');
      const volume = readNumber('volume');
      const muted = readBool('muted');
      const loop = readBool('loop');
      const fallbackDuration = readNumber('fallbackDuration');
      return {
        ...base,
        type: 'video',
        src,
        ...(poster ? { poster } : {}),
        ...(volume !== undefined ? { volume } : {}),
        ...(muted !== undefined ? { muted } : {}),
        ...(loop !== undefined ? { loop } : {}),
        ...(fallbackDuration !== undefined ? { fallbackDuration } : {}),
      };
    }
    case 'image': {
      const src = readString('src') ?? '';
      const caption = readString('caption');
      const duration = readNumber('duration');
      const fit = raw.fit;
      if (fit !== undefined && fit !== 'cover' && fit !== 'contain') {
        report(`${path}.fit`, 'fit 只能是 cover 或 contain');
      }
      const waitForInput = readBool('waitForInput');
      return {
        ...base,
        type: 'image',
        src,
        ...(caption ? { caption } : {}),
        ...(duration !== undefined ? { duration } : {}),
        ...(fit === 'cover' || fit === 'contain' ? { fit } : {}),
        ...(waitForInput !== undefined ? { waitForInput } : {}),
      };
    }
    case 'text': {
      const text = readString('text') ?? '';
      const speaker = readString('speaker');
      const duration = readNumber('duration');
      const waitForInput = readBool('waitForInput');
      return {
        ...base,
        type: 'text',
        text,
        ...(speaker ? { speaker } : {}),
        ...(duration !== undefined ? { duration } : {}),
        ...(waitForInput !== undefined ? { waitForInput } : {}),
      };
    }
    case 'wait': {
      let duration = readNumber('duration');
      if (duration === undefined) {
        report(`${path}.duration`, '等待步骤需要非负有限 duration');
        duration = 0;
      }
      return { ...base, type: 'wait', duration };
    }
    case 'fade': {
      const direction = raw.direction;
      if (direction !== undefined && direction !== 'in' && direction !== 'out') {
        report(`${path}.direction`, 'direction 只能是 in 或 out');
      }
      const color = readString('color');
      const duration = readNumber('duration');
      return {
        ...base,
        type: 'fade',
        ...(direction === 'in' || direction === 'out' ? { direction } : {}),
        ...(color ? { color } : {}),
        ...(duration !== undefined ? { duration } : {}),
      };
    }
    case 'flash': {
      const color = readString('color');
      const duration = readNumber('duration');
      const intensity = readNumber('intensity');
      return {
        ...base,
        type: 'flash',
        ...(color ? { color } : {}),
        ...(duration !== undefined ? { duration } : {}),
        ...(intensity !== undefined ? { intensity } : {}),
      };
    }
    case 'command': {
      const command = readString('command') ?? '';
      let args: Record<string, unknown> | undefined;
      if (raw.args !== undefined) {
        if (isRecord(raw.args)) {
          args = { ...raw.args };
        } else {
          report(`${path}.args`, 'command.args 必须是对象');
        }
      }
      const wait = readBool('wait');
      return {
        ...base,
        type: 'command',
        command,
        ...(args !== undefined ? { args } : {}),
        ...(wait !== undefined ? { wait } : {}),
      };
    }
    default:
      return undefined;
  }
}

function normalizeCutsceneInternal(
  raw: unknown,
  fallbackId: string,
  report: (path: string, message: string) => void,
): CutsceneDef {
  let source: Record<string, unknown>;
  if (isRecord(raw)) {
    source = raw;
  } else {
    report('', '剧情演出定义格式无效');
    source = {};
  }

  let id = fallbackId.trim();
  if (source.id !== undefined) {
    if (typeof source.id === 'string') {
      id = source.id.trim();
    } else {
      report('id', 'id 必须是字符串');
    }
  }

  let title: string | undefined;
  if (source.title !== undefined) {
    if (typeof source.title === 'string') {
      title = source.title.trim();
    } else {
      report('title', 'title 必须是字符串');
    }
  }
  let description: string | undefined;
  if (source.description !== undefined) {
    if (typeof source.description === 'string') {
      description = source.description.trim();
    } else {
      report('description', 'description 必须是字符串');
    }
  }

  let once = true;
  if (source.once !== undefined) {
    if (typeof source.once === 'boolean') {
      once = source.once;
    } else {
      report('once', 'once 必须是布尔值');
    }
  }
  let skippable = true;
  if (source.skippable !== undefined) {
    if (typeof source.skippable === 'boolean') {
      skippable = source.skippable;
    } else {
      report('skippable', 'skippable 必须是布尔值');
    }
  }

  let triggers: CutsceneTriggerDef[] | undefined;
  if (source.triggers !== undefined) {
    if (!Array.isArray(source.triggers)) {
      report('triggers', 'triggers 必须是数组');
    } else {
      const list: CutsceneTriggerDef[] = [];
      source.triggers.forEach((trigger, index) => {
        const normalized = normalizeTrigger(trigger);
        if (normalized) {
          list.push(normalized);
        } else {
          report(`triggers[${index}]`, '触发器格式无效或类型未知');
        }
      });
      triggers = list;
    }
  }

  const steps: CutsceneStepDef[] = [];
  if (source.steps !== undefined) {
    if (!Array.isArray(source.steps)) {
      report('steps', 'steps 必须是数组');
    } else {
      source.steps.forEach((step, index) => {
        const normalized = normalizeStep(step, `steps[${index}]`, report);
        if (normalized) {
          steps.push(normalized);
        }
      });
    }
  }

  return {
    id,
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(triggers !== undefined ? { triggers } : {}),
    once,
    skippable,
    steps,
  };
}

export function normalizeCutscene(raw: unknown, fallbackId = ''): CutsceneDef {
  return normalizeCutsceneInternal(raw, fallbackId, () => undefined);
}

/** 容错规范化单个演出，并返回被修复/丢弃的字段问题 */
export function safeNormalizeCutscene(
  raw: unknown,
  fallbackId = '',
): CutsceneNormalizeResult {
  const issues: string[] = [];
  const hint =
    asString(isRecord(raw) ? raw.id : undefined) || fallbackId.trim() || '(未命名)';
  const base = `cutscenes.${hint}`;
  const cutscene = normalizeCutsceneInternal(raw, fallbackId, (path, message) => {
    issues.push(path ? `${base}.${path}：${message}` : `${base}：${message}`);
  });
  return { cutscene, issues };
}

/** 保留 JSON 键顺序的规范化；键与定义 id 对齐，空 id 时回退原键名 */
export function normalizeCutsceneMap(input: unknown): Record<string, CutsceneDef> {
  if (!isRecord(input)) {
    return {};
  }
  const result: Record<string, CutsceneDef> = {};
  for (const [rawKey, rawDef] of Object.entries(input)) {
    const key = rawKey.trim();
    const def = normalizeCutscene(rawDef, key);
    const finalKey = def.id || key;
    setOwnEntry(result, finalKey, { ...def, id: finalKey });
  }
  return result;
}

/** 容错规范化整个映射；重复 ID 记录问题并跳过后者，避免静默覆盖 */
export function safeNormalizeCutsceneMap(input: unknown): CutsceneMapNormalizeResult {
  if (!isRecord(input)) {
    return { cutscenes: {}, issues: ['cutscenes.json 必须是对象（以演出 ID 为键）'] };
  }
  const cutscenes: Record<string, CutsceneDef> = {};
  const issues: string[] = [];
  const seen = new Map<string, string>();
  for (const [rawKey, rawDef] of Object.entries(input)) {
    const key = rawKey.trim();
    if (!key) {
      issues.push('存在空的剧情演出键名');
    }
    const normalized = safeNormalizeCutscene(rawDef, key);
    issues.push(...normalized.issues);
    const finalKey = normalized.cutscene.id || key;
    if (finalKey && seen.has(finalKey)) {
      issues.push(
        `cutscenes.${finalKey}.id：剧情演出 ID 重复（键 ${seen.get(finalKey) ?? '?'} 与 ${rawKey}）`,
      );
      continue;
    }
    if (finalKey) {
      seen.set(finalKey, rawKey);
    }
    setOwnEntry(cutscenes, finalKey, {
      ...normalized.cutscene,
      id: finalKey,
    });
  }
  return { cutscenes, issues };
}

export function cutsceneMapFromList(
  list: readonly CutsceneDef[],
): Record<string, CutsceneDef> {
  const map: Record<string, CutsceneDef> = {};
  for (const def of list) {
    const normalized = normalizeCutscene(def, def.id);
    setOwnEntry(map, normalized.id, normalized);
  }
  return map;
}

export function cutsceneListFromMap(
  map: Record<string, CutsceneDef>,
): CutsceneDef[] {
  return Object.entries(map).map(([key, def]) => normalizeCutscene(def, key));
}

/* ------------------------------------------------------------------ */
/* 媒体辅助                                                             */
/* ------------------------------------------------------------------ */

const DIRECT_MEDIA_PATTERN = /^(?:data|blob|https?):/i;

export function isDirectMediaSrc(src: string): boolean {
  return DIRECT_MEDIA_PATTERN.test(src.trim());
}

export function findMediaForSrc(
  src: string,
  media: readonly CutsceneMediaItem[],
  kind?: 'video' | 'image',
): CutsceneMediaItem | undefined {
  const trimmed = src.trim();
  if (!trimmed) {
    return undefined;
  }
  const matches = media.filter(
    (item) => item.key === trimmed || item.fileName === trimmed,
  );
  if (kind) {
    return matches.find((item) => item.kind === kind);
  }
  return matches[0];
}

export function isKnownMedia(
  src: string,
  media: readonly CutsceneMediaItem[],
  kind?: 'video' | 'image',
): boolean {
  return findMediaForSrc(src, media, kind) !== undefined;
}

/** 将资源键/文件名解析为编辑器媒体接口地址；直接 URL / data URL 原样返回 */
export function resolveMediaUrl(
  src: string,
  media: readonly CutsceneMediaItem[],
  kind?: 'video' | 'image',
): string {
  const trimmed = src.trim();
  if (!trimmed) {
    return '';
  }
  if (isDirectMediaSrc(trimmed)) {
    return trimmed;
  }
  return findMediaForSrc(trimmed, media, kind)?.url ?? '';
}

/* ------------------------------------------------------------------ */
/* JSON 文本辅助                                                        */
/* ------------------------------------------------------------------ */

export type EffectsParseResult =
  | { ok: true; effects: GameEffect[] }
  | { ok: false; error: string };

export function parseEffectsJson(text: string): EffectsParseResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: true, effects: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed) as unknown;
  } catch (error) {
    return { ok: false, error: `effects JSON 解析失败：${errorMessage(error)}` };
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, error: 'effects 必须是 JSON 数组' };
  }
  const effects: GameEffect[] = [];
  for (let index = 0; index < parsed.length; index += 1) {
    const item = parsed[index];
    if (!isRecord(item)) {
      return { ok: false, error: `effects[${index}] 必须是对象` };
    }
    if (typeof item.type !== 'string' || !item.type.trim()) {
      return { ok: false, error: `effects[${index}].type 不能为空` };
    }
    effects.push({ ...item, type: item.type.trim() } as GameEffect);
  }
  return { ok: true, effects };
}

export type ArgsParseResult =
  | { ok: true; args: Record<string, unknown> | undefined }
  | { ok: false; error: string };

export function parseCommandArgsJson(text: string): ArgsParseResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: true, args: undefined };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed) as unknown;
  } catch (error) {
    return { ok: false, error: `args JSON 解析失败：${errorMessage(error)}` };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'args 必须是 JSON 对象' };
  }
  return { ok: true, args: parsed };
}

export function stringifyJsonValue(value: unknown): string {
  if (value === undefined) {
    return '';
  }
  return JSON.stringify(value, null, 2);
}

/* ------------------------------------------------------------------ */
/* 校验                                                                 */
/* ------------------------------------------------------------------ */

function checkIdFormat(
  id: string,
  path: string,
  error: (path: string, message: string) => void,
): void {
  if (!id) {
    error(path, '剧情演出 ID 不能为空');
    return;
  }
  if (!CUTSCENE_ID_PATTERN.test(id)) {
    error(path, `剧情演出 ID 需以小写字母开头，只能包含小写字母、数字与下划线：${id}`);
  }
}

export function validateCutscene(
  cutscene: CutsceneDef,
  references: CutsceneReferences,
  options: CutsceneValidationInput = {},
): CutsceneIssue[] {
  const validationMedia = resolveValidationMedia(options);
  const mediaDirHint = resolveValidationMediaDirHint(options);
  const issues: CutsceneIssue[] = [];
  const error = (path: string, message: string): void => {
    issues.push({ severity: 'error', message, path });
  };
  const warn = (path: string, message: string): void => {
    issues.push({ severity: 'warning', message, path });
  };

  if (!isRecord(cutscene)) {
    error('cutscenes', '剧情演出定义格式无效');
    return issues;
  }
  const raw = cutscene as unknown as Record<string, unknown>;
  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  const base = `cutscenes.${rawId || '(未命名)'}`;

  checkIdFormat(rawId, `${base}.id`, error);
  if (raw.title !== undefined && typeof raw.title !== 'string') {
    error(`${base}.title`, 'title 必须是字符串');
  }
  if (raw.description !== undefined && typeof raw.description !== 'string') {
    error(`${base}.description`, 'description 必须是字符串');
  }
  if (raw.once !== undefined && typeof raw.once !== 'boolean') {
    error(`${base}.once`, 'once 必须是布尔值');
  }
  if (raw.skippable !== undefined && typeof raw.skippable !== 'boolean') {
    error(`${base}.skippable`, 'skippable 必须是布尔值');
  }

  const checkTrigger = (trigger: unknown, path: string): void => {
    if (!isRecord(trigger)) {
      error(path, '触发器格式无效');
      return;
    }
    switch (trigger.type) {
      case 'flag': {
        if (typeof trigger.flag !== 'string' || !trigger.flag.trim()) {
          error(`${path}.flag`, '旗帜触发器缺少 flag');
        } else if (!references.flags.includes(trigger.flag.trim())) {
          warn(
            `${path}.flag`,
            `旗帜触发器引用了未在内容包中出现的旗帜：${trigger.flag.trim()}`,
          );
        }
        if (trigger.value !== undefined && typeof trigger.value !== 'boolean') {
          error(`${path}.value`, '旗帜触发器的 value 必须是布尔值');
        }
        break;
      }
      case 'achievement': {
        if (
          typeof trigger.achievementId !== 'string' ||
          !trigger.achievementId.trim()
        ) {
          error(`${path}.achievementId`, '成就触发器缺少 achievementId');
        } else if (
          !references.achievements.some(
            (achievement) => achievement.id === trigger.achievementId,
          )
        ) {
          error(
            `${path}.achievementId`,
            `成就触发器引用了不存在的成就：${trigger.achievementId}`,
          );
        }
        break;
      }
      case 'enter-map': {
        if (typeof trigger.mapId !== 'string' || !trigger.mapId.trim()) {
          error(`${path}.mapId`, '地图触发器缺少 mapId');
        } else if (!references.maps.some((map) => map.id === trigger.mapId)) {
          error(`${path}.mapId`, `地图触发器引用了不存在的地图：${trigger.mapId}`);
        }
        break;
      }
      case 'manual':
        break;
      default:
        error(`${path}.type`, '未知的剧情演出触发器类型');
    }
  };

  const checkMedia = (
    src: string,
    kind: 'video' | 'image',
    path: string,
    label: string,
  ): void => {
    if (!src || isDirectMediaSrc(src) || validationMedia === undefined) {
      return;
    }
    const matches = validationMedia.filter(
      (item) => item.key === src || item.fileName === src,
    );
    if (matches.length === 0) {
      warn(
        path,
        `缺少${label}资源：${src}（请将文件放到 ${mediaDirHint}）`,
      );
    } else if (!matches.some((item) => item.kind === kind)) {
      warn(path, `${label}资源类型不匹配：${src}（需要${kind === 'video' ? '视频' : '图片'}）`);
    }
  };

  const checkStep = (step: unknown, path: string): void => {
    if (!isRecord(step)) {
      error(path, '剧情演出步骤格式无效');
      return;
    }
    if (step.skippable !== undefined && typeof step.skippable !== 'boolean') {
      error(`${path}.skippable`, 'skippable 必须是布尔值');
    }
    if (step.label !== undefined && typeof step.label !== 'string') {
      error(`${path}.label`, 'label 必须是字符串');
    }
    if (step.effects !== undefined) {
      if (!Array.isArray(step.effects)) {
        error(`${path}.effects`, 'effects 必须是数组');
      } else {
        step.effects.forEach((effect, index) => {
          const effectPath = `${path}.effects[${index}]`;
          if (!isRecord(effect)) {
            error(effectPath, '效果必须是对象');
          } else if (
            typeof effect.type !== 'string' ||
            !effect.type.trim()
          ) {
            error(`${effectPath}.type`, '效果缺少 type');
          }
        });
      }
    }
    const checkDuration = (
      value: unknown,
      targetPath: string,
      label: string,
      required = false,
    ): void => {
      if (value === undefined) {
        if (required) {
          error(targetPath, `${label}必须是非负有限数字`);
        }
        return;
      }
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < 0
      ) {
        error(targetPath, `${label}必须是非负有限数字`);
      }
    };
    const checkOptionalString = (
      value: unknown,
      targetPath: string,
      label: string,
    ): void => {
      if (value !== undefined && typeof value !== 'string') {
        error(targetPath, `${label}必须是字符串`);
      }
    };
    const checkOptionalBool = (
      value: unknown,
      targetPath: string,
      label: string,
    ): void => {
      if (value !== undefined && typeof value !== 'boolean') {
        error(targetPath, `${label}必须是布尔值`);
      }
    };

    switch (step.type) {
      case 'video': {
        if (typeof step.src !== 'string' || !step.src.trim()) {
          error(`${path}.src`, '视频步骤缺少 src');
        } else {
          checkMedia(step.src.trim(), 'video', `${path}.src`, '视频');
        }
        if (step.poster !== undefined) {
          if (typeof step.poster !== 'string') {
            error(`${path}.poster`, '视频封面 poster 必须是字符串');
          } else if (step.poster.trim()) {
            checkMedia(step.poster.trim(), 'image', `${path}.poster`, '视频封面');
          }
        }
        if (
          step.volume !== undefined &&
          (typeof step.volume !== 'number' ||
            !Number.isFinite(step.volume) ||
            step.volume < 0 ||
            step.volume > 1)
        ) {
          error(`${path}.volume`, '视频音量必须在 0-1 之间');
        }
        checkOptionalBool(step.muted, `${path}.muted`, 'muted ');
        checkOptionalBool(step.loop, `${path}.loop`, 'loop ');
        checkDuration(step.fallbackDuration, `${path}.fallbackDuration`, '兜底停留时间');
        break;
      }
      case 'image': {
        if (typeof step.src !== 'string' || !step.src.trim()) {
          error(`${path}.src`, '图片步骤缺少 src');
        } else {
          checkMedia(step.src.trim(), 'image', `${path}.src`, '图片');
        }
        checkOptionalString(step.caption, `${path}.caption`, 'caption ');
        checkDuration(step.duration, `${path}.duration`, '图片时长');
        if (step.fit !== undefined && step.fit !== 'cover' && step.fit !== 'contain') {
          error(`${path}.fit`, '图片 fit 只能是 cover 或 contain');
        }
        checkOptionalBool(step.waitForInput, `${path}.waitForInput`, 'waitForInput ');
        break;
      }
      case 'text': {
        if (typeof step.text !== 'string' || !step.text.trim()) {
          error(`${path}.text`, '文本步骤内容不能为空');
        }
        checkOptionalString(step.speaker, `${path}.speaker`, 'speaker ');
        checkDuration(step.duration, `${path}.duration`, '文本时长');
        checkOptionalBool(step.waitForInput, `${path}.waitForInput`, 'waitForInput ');
        break;
      }
      case 'wait': {
        checkDuration(step.duration, `${path}.duration`, '等待时长', true);
        break;
      }
      case 'fade': {
        if (
          step.direction !== undefined &&
          step.direction !== 'in' &&
          step.direction !== 'out'
        ) {
          error(`${path}.direction`, 'fade.direction 只能是 in 或 out');
        }
        checkOptionalString(step.color, `${path}.color`, 'color ');
        checkDuration(step.duration, `${path}.duration`, '淡入淡出时长');
        break;
      }
      case 'flash': {
        checkOptionalString(step.color, `${path}.color`, 'color ');
        checkDuration(step.duration, `${path}.duration`, '闪光时长');
        if (
          step.intensity !== undefined &&
          (typeof step.intensity !== 'number' ||
            !Number.isFinite(step.intensity) ||
            step.intensity < 0 ||
            step.intensity > 1)
        ) {
          error(`${path}.intensity`, '闪光强度必须在 0-1 之间');
        }
        break;
      }
      case 'command': {
        if (typeof step.command !== 'string' || !step.command.trim()) {
          error(`${path}.command`, '命令步骤缺少 command');
        }
        if (step.args !== undefined && !isRecord(step.args)) {
          error(`${path}.args`, 'command.args 必须是对象');
        }
        checkOptionalBool(step.wait, `${path}.wait`, 'wait ');
        break;
      }
      default:
        error(`${path}.type`, '未知的剧情演出步骤类型');
    }
  };

  if (raw.steps === undefined) {
    error(`${base}.steps`, '剧情演出至少需要一个步骤');
  } else if (!Array.isArray(raw.steps)) {
    error(`${base}.steps`, 'steps 必须是数组');
  } else if (raw.steps.length === 0) {
    error(`${base}.steps`, '剧情演出至少需要一个步骤');
  } else {
    raw.steps.forEach((step, index) => checkStep(step, `${base}.steps[${index}]`));
  }

  if (raw.triggers !== undefined) {
    if (!Array.isArray(raw.triggers)) {
      error(`${base}.triggers`, 'triggers 必须是数组');
    } else {
      raw.triggers.forEach((trigger, index) =>
        checkTrigger(trigger, `${base}.triggers[${index}]`),
      );
    }
  }

  return issues;
}

export function validateCutsceneMap(
  cutscenes: Record<string, CutsceneDef>,
  references: CutsceneReferences,
  options: CutsceneValidationInput = {},
): CutsceneIssue[] {
  const issues: CutsceneIssue[] = [];
  const error = (path: string, message: string): void => {
    issues.push({ severity: 'error', message, path });
  };
  const warn = (path: string, message: string): void => {
    issues.push({ severity: 'warning', message, path });
  };
  if (!isRecord(cutscenes)) {
    error('cutscenes', 'cutscenes 必须是对象');
    return issues;
  }
  const seenKeys = new Map<string, string>();
  const seenIds = new Map<string, string>();
  for (const [rawKey, rawDef] of Object.entries(cutscenes)) {
    const key = rawKey.trim();
    const keyPath = `cutscenes.${rawKey || '(未命名)'}`;
    if (!key) {
      error(`${keyPath}.id`, '剧情演出键名不能为空');
    } else if (!CUTSCENE_ID_PATTERN.test(key)) {
      error(
        `${keyPath}.id`,
        `剧情演出 ID 需以小写字母开头，只能包含小写字母、数字与下划线：${key}`,
      );
    }
    const duplicateKey = key ? seenKeys.get(key) : undefined;
    if (duplicateKey !== undefined) {
      error(`${keyPath}.id`, `剧情演出 ID 重复：${key}`);
    } else if (key) {
      seenKeys.set(key, rawKey);
    }
    if (!isRecord(rawDef)) {
      error(keyPath, '剧情演出定义格式无效');
      continue;
    }
    const defId = typeof rawDef.id === 'string' ? rawDef.id.trim() : '';
    if (defId && key && defId !== key) {
      warn(keyPath, `键名与剧情演出 id 不一致：${key} ≠ ${defId}`);
    }
    if (defId) {
      const existing = seenIds.get(defId);
      if (existing !== undefined && existing !== rawKey) {
        error(`${keyPath}.id`, `剧情演出 ID 重复：${defId}`);
      } else {
        seenIds.set(defId, rawKey);
      }
    }
    issues.push(...validateCutscene(rawDef as unknown as CutsceneDef, references, options));
  }
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.severity}|${issue.path ?? ''}|${issue.message}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

export function issueToString(issue: CutsceneIssue): string {
  return issue.path ? `${issue.path}：${issue.message}` : issue.message;
}
