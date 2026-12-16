/**
 * 小游戏编辑器纯模型（服务端与客户端共用）：
 * 规范化、校验、钓鱼配置表单转换、概率与收购价计算。
 */

import {
  FISHING_DEFAULTS,
  fishingReelParams,
  normalizeFishingConfig,
  validateFishingConfig,
} from '@sylvie/rpg-minigame-fishing';
import type { FishingReelParams } from '@sylvie/rpg-minigame-fishing';
import { validateDiceConfig } from '@sylvie/rpg-minigame-dice';
import type { MiniGameDef } from '@sylvie/types';

export const FISHING_KIND = 'fishing';
export const DICE_KIND = 'dice';
export const FISHING_SELL_RATE = 0.5;

export type MiniGameIssueSeverity = 'error' | 'warning';

/** 编辑器结构化校验问题（路径相对 minigames.json 顶层） */
export interface MiniGameIssue {
  severity: MiniGameIssueSeverity;
  message: string;
  path?: string;
  minigameId?: string;
}

/** 供编辑器选择与展示的物品摘要（由内容包 items 转换而来） */
export interface MinigameItemInfo {
  id: string;
  name: string;
  kind: string;
  price: number;
  icon: string;
  sellable?: boolean;
}

/** 校验函数可接收的最小物品结构（ItemDef 与 MinigameItemInfo 均兼容） */
export interface MinigameItemLike {
  id?: string;
  name?: string;
  kind?: string;
  price?: number;
  icon?: string;
  sellable?: boolean;
}

export interface ValidateMiniGamesOptions {
  items?: Record<string, MinigameItemLike | undefined>;
  hasItem?: (itemId: string) => boolean;
}

export interface MiniGameNormalizeResult {
  minigames: Record<string, MiniGameDef>;
  issues: MiniGameIssue[];
  warnings: string[];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/* ------------------------------------------------------------------ */
/* ID 辅助                                                             */
/* ------------------------------------------------------------------ */

const KEBAB_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
/** 兼容历史内容中可能出现的下划线 ID（如 lake_fishing） */
const COMPAT_ID_PATTERN = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/;

export function isKebabCaseId(id: string): boolean {
  return id.length > 0 && id.length <= 64 && KEBAB_ID_PATTERN.test(id);
}

export function isValidMiniGameId(id: string): boolean {
  return id.length > 0 && id.length <= 64 && COMPAT_ID_PATTERN.test(id);
}

export function toKebabCase(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) {
    return '';
  }
  return /^[a-z]/.test(slug) ? slug : `mg-${slug}`;
}

/** 在已有 ID 中生成不冲突的新 ID（kebab-case） */
export function nextAvailableId(
  existing: readonly string[] | readonly MiniGameDef[] | Record<string, unknown>,
  base: string,
): string {
  const taken = new Set<string>();
  if (Array.isArray(existing)) {
    for (const entry of existing as readonly unknown[]) {
      if (typeof entry === 'string') {
        taken.add(entry);
      } else if (isRecord(entry) && typeof entry.id === 'string') {
        taken.add(entry.id);
      }
    }
  } else {
    for (const key of Object.keys(existing as Record<string, unknown>)) {
      taken.add(key);
    }
  }
  const normalized = toKebabCase(base) || 'minigame';
  if (!taken.has(normalized)) {
    return normalized;
  }
  let suffix = 2;
  while (taken.has(`${normalized}-${suffix}`)) {
    suffix += 1;
  }
  return `${normalized}-${suffix}`;
}

/* ------------------------------------------------------------------ */
/* 列表 / 展示辅助                                                     */
/* ------------------------------------------------------------------ */

export function minigameListFromMap(
  map: Record<string, MiniGameDef>,
): MiniGameDef[] {
  return Object.entries(map).map(([key, def]) => ({
    ...def,
    id: def.id || key,
  }));
}

export function minigameMapFromList(
  list: readonly MiniGameDef[],
): Record<string, MiniGameDef> {
  const map: Record<string, MiniGameDef> = {};
  for (const def of list) {
    if (def.id) {
      map[def.id] = def;
    }
  }
  return map;
}

export function miniGameMatchesSearch(def: MiniGameDef, query: string): boolean {
  const keyword = query.trim().toLowerCase();
  if (!keyword) {
    return true;
  }
  return [def.id, def.name, def.kind, def.description ?? ''].some((value) =>
    value.toLowerCase().includes(keyword),
  );
}

export function miniGameKindLabel(kind: string): string {
  const trimmed = kind.trim();
  if (!trimmed) {
    return '未设置类型';
  }
  if (trimmed === FISHING_KIND) {
    return '钓鱼';
  }
  if (trimmed === DICE_KIND) {
    return '骰子';
  }
  return trimmed;
}

export const ITEM_KIND_LABELS: Record<string, string> = {
  consumable: '消耗品',
  weapon: '武器',
  armor: '护甲',
  accessory: '饰品',
  key: '关键道具',
  material: '素材',
  fish: '鱼类',
};

export function itemKindLabel(kind: string | undefined): string {
  const trimmed = kind?.trim() ?? '';
  if (!trimmed) {
    return '未知类型';
  }
  return ITEM_KIND_LABELS[trimmed] ?? trimmed;
}

export function difficultyStars(difficulty: number): string {
  const level = Math.min(5, Math.max(1, Math.round(difficulty)));
  return '★'.repeat(level) + '☆'.repeat(5 - level);
}

/** 默认商店收购价：基础售价的 50% 向下取整（最低 1 金币，与运行时一致） */
export function fishingSellPrice(price: number): number {
  if (!Number.isFinite(price) || price <= 0) {
    return 0;
  }
  return Math.max(1, Math.floor(price * FISHING_SELL_RATE));
}

/* ------------------------------------------------------------------ */
/* 钓鱼配置表单与预览                                                  */
/* ------------------------------------------------------------------ */

export interface FishingFishFormRow {
  itemId: string;
  weight: number;
  difficulty: number;
  minSize: number;
  maxSize: number;
  requiresFlag?: string;
}

export interface FishingConfigForm {
  maxCasts: number;
  waitMinMs: number;
  waitMaxMs: number;
  biteWindowMs: number;
  reelDurationMs: number;
  fish: FishingFishFormRow[];
}

export interface FishingFishPreview {
  index: number;
  itemId: string;
  weight: number;
  probability: number;
  difficulty: number;
  minSize: number;
  maxSize: number;
  requiresFlag?: string;
  reelParams: FishingReelParams;
}

export function createEmptyFishRow(): FishingFishFormRow {
  return { itemId: '', weight: 10, difficulty: 1, minSize: 10, maxSize: 30 };
}

export function createDefaultFishingConfig(): Record<string, unknown> {
  return {
    maxCasts: FISHING_DEFAULTS.maxCasts,
    waitMinMs: FISHING_DEFAULTS.waitMinMs,
    waitMaxMs: FISHING_DEFAULTS.waitMaxMs,
    biteWindowMs: FISHING_DEFAULTS.biteWindowMs,
    reelDurationMs: FISHING_DEFAULTS.reelDurationMs,
    fish: [],
  };
}

/** 从任意 config 安全读取钓鱼表单（缺失字段补默认值，保留已填写的数值） */
export function readFishingConfigForm(config: unknown): FishingConfigForm {
  const source = isRecord(config) ? config : {};
  const rawFish = Array.isArray(source.fish) ? source.fish : [];
  const fish: FishingFishFormRow[] = [];
  for (const entry of rawFish) {
    if (!isRecord(entry)) {
      continue;
    }
    const minSize = finiteNumberOr(entry.minSize, 10);
    const maxSize = finiteNumberOr(entry.maxSize, minSize + 20);
    const requiresFlag =
      typeof entry.requiresFlag === 'string' && entry.requiresFlag.trim()
        ? entry.requiresFlag.trim()
        : undefined;
    fish.push({
      itemId: typeof entry.itemId === 'string' ? entry.itemId.trim() : '',
      weight: finiteNumberOr(entry.weight, 1),
      difficulty: finiteNumberOr(entry.difficulty, 2),
      minSize,
      maxSize,
      ...(requiresFlag ? { requiresFlag } : {}),
    });
  }
  return {
    maxCasts: finiteNumberOr(source.maxCasts, FISHING_DEFAULTS.maxCasts),
    waitMinMs: finiteNumberOr(source.waitMinMs, FISHING_DEFAULTS.waitMinMs),
    waitMaxMs: finiteNumberOr(source.waitMaxMs, FISHING_DEFAULTS.waitMaxMs),
    biteWindowMs: finiteNumberOr(source.biteWindowMs, FISHING_DEFAULTS.biteWindowMs),
    reelDurationMs: finiteNumberOr(source.reelDurationMs, FISHING_DEFAULTS.reelDurationMs),
    fish,
  };
}

/** 将表单写回 config 对象（数值与选项完整保留，供随后校验） */
export function writeFishingConfigForm(form: FishingConfigForm): Record<string, unknown> {
  return {
    maxCasts: form.maxCasts,
    waitMinMs: form.waitMinMs,
    waitMaxMs: form.waitMaxMs,
    biteWindowMs: form.biteWindowMs,
    reelDurationMs: form.reelDurationMs,
    fish: form.fish.map((row) => {
      const requiresFlag = row.requiresFlag?.trim();
      return {
        itemId: row.itemId.trim(),
        weight: row.weight,
        difficulty: row.difficulty,
        minSize: row.minSize,
        maxSize: row.maxSize,
        ...(requiresFlag ? { requiresFlag } : {}),
      };
    }),
  };
}

/**
 * 计算每种鱼的权重与概率（weight / 总有效权重）。
 * 概率暂不区分 requiresFlag：未解锁旗帜的鱼会在运行时从分母中剔除。
 */
export function computeFishingProbabilities(config: unknown): FishingFishPreview[] {
  const form = readFishingConfigForm(config);
  const effectiveWeights = form.fish.map((fish) =>
    fish.weight > 0 && Number.isFinite(fish.weight) ? fish.weight : 0,
  );
  const totalWeight = effectiveWeights.reduce((sum, weight) => sum + weight, 0);
  return form.fish.map((fish, index) => {
    const effectiveWeight = effectiveWeights[index] ?? 0;
    const difficulty = Math.min(
      5,
      Math.max(1, Math.round(Number.isFinite(fish.difficulty) ? fish.difficulty : 2)),
    );
    const requiresFlag = fish.requiresFlag?.trim();
    return {
      index,
      itemId: fish.itemId,
      weight: fish.weight,
      probability: totalWeight > 0 ? effectiveWeight / totalWeight : 0,
      difficulty,
      minSize: fish.minSize,
      maxSize: fish.maxSize,
      ...(requiresFlag ? { requiresFlag } : {}),
      reelParams: fishingReelParams(difficulty),
    };
  });
}

/* ------------------------------------------------------------------ */
/* 规范化                                                              */
/* ------------------------------------------------------------------ */

function cloneJsonRecord(value: Record<string, unknown>): Record<string, unknown> {
  try {
    const cloned: unknown = JSON.parse(JSON.stringify(value));
    return isRecord(cloned) ? cloned : {};
  } catch {
    return { ...value };
  }
}

function normalizeFishingConfigForEditor(
  raw: Record<string, unknown>,
  report: (message: string, subPath?: string) => void,
): Record<string, unknown> {
  if (raw.fish !== undefined && !Array.isArray(raw.fish)) {
    report('fish 必须是数组', 'fish');
  } else if (Array.isArray(raw.fish)) {
    raw.fish.forEach((entry, index) => {
      if (!isRecord(entry)) {
        report('鱼类配置必须是对象，已跳过', `fish[${index}]`);
      }
    });
  }
  return writeFishingConfigForm(readFishingConfigForm(raw));
}

function normalizeMiniGameDef(
  key: string,
  raw: Record<string, unknown>,
  report: (severity: MiniGameIssueSeverity, message: string, subPath?: string) => void,
  canonical: boolean,
): MiniGameDef {
  let name = '';
  if (typeof raw.name === 'string') {
    name = raw.name.trim();
  } else if (raw.name !== undefined) {
    report('warning', 'name 必须是字符串，已留空', 'name');
  }

  let description: string | undefined;
  if (raw.description !== undefined) {
    if (typeof raw.description === 'string') {
      const trimmed = raw.description.trim();
      if (trimmed) {
        description = trimmed;
      }
    } else {
      report('warning', 'description 必须是字符串，已忽略', 'description');
    }
  }

  let kind = '';
  if (typeof raw.kind === 'string') {
    kind = raw.kind.trim();
  } else if (raw.kind !== undefined) {
    report('warning', 'kind 必须是字符串，已留空', 'kind');
  }

  let config: Record<string, unknown> = {};
  if (isRecord(raw.config)) {
    if (canonical && kind === FISHING_KIND) {
      const normalized = normalizeFishingConfig(raw.config);
      config = { ...normalized };
    } else if (kind === FISHING_KIND) {
      config = normalizeFishingConfigForEditor(raw.config, (message, subPath) =>
        report('warning', message, subPath ? `config.${subPath}` : 'config'),
      );
    } else {
      config = cloneJsonRecord(raw.config);
    }
  } else if (raw.config !== undefined) {
    report('warning', 'config 必须是对象，已重置为空对象', 'config');
  }

  let requiresFlag: string | undefined;
  if (raw.requiresFlag !== undefined) {
    if (typeof raw.requiresFlag === 'string') {
      const trimmed = raw.requiresFlag.trim();
      if (trimmed) {
        requiresFlag = trimmed;
      }
    } else {
      report('warning', 'requiresFlag 必须是字符串，已忽略', 'requiresFlag');
    }
  }

  let cost: MiniGameDef['cost'];
  if (raw.cost !== undefined) {
    if (!isRecord(raw.cost)) {
      report('warning', 'cost 必须是对象，已忽略', 'cost');
    } else {
      const nextCost: NonNullable<MiniGameDef['cost']> = {};
      if (raw.cost.gold !== undefined) {
        if (typeof raw.cost.gold === 'number' && Number.isFinite(raw.cost.gold)) {
          nextCost.gold = raw.cost.gold;
        } else {
          report('warning', 'cost.gold 必须是数字，已忽略', 'cost.gold');
        }
      }
      if (raw.cost.itemId !== undefined) {
        if (typeof raw.cost.itemId === 'string' && raw.cost.itemId.trim()) {
          nextCost.itemId = raw.cost.itemId.trim();
        } else {
          report('warning', 'cost.itemId 必须是非空字符串，已忽略', 'cost.itemId');
        }
      }
      if (raw.cost.count !== undefined) {
        if (typeof raw.cost.count === 'number' && Number.isInteger(raw.cost.count)) {
          nextCost.count = raw.cost.count;
        } else {
          report('warning', 'cost.count 必须是整数，已忽略', 'cost.count');
        }
      }
      cost = nextCost;
    }
  }

  return {
    id: key,
    name,
    ...(description ? { description } : {}),
    kind,
    config,
    ...(requiresFlag ? { requiresFlag } : {}),
    ...(cost !== undefined ? { cost } : {}),
  };
}

/** 容错规范化整个小游戏映射；记录被修复/跳过的字段问题 */
export function safeNormalizeMinigameMap(raw: unknown): MiniGameNormalizeResult {
  if (!isRecord(raw)) {
    return {
      minigames: {},
      issues: [
        {
          severity: 'error',
          message: '小游戏数据必须是以小游戏 ID 为键的对象',
        },
      ],
      warnings: [],
    };
  }
  const minigames: Record<string, MiniGameDef> = {};
  const issues: MiniGameIssue[] = [];
  for (const [rawKey, rawDef] of Object.entries(raw)) {
    const key = rawKey.trim();
    if (!key) {
      issues.push({
        severity: 'error',
        message: '存在空的小游戏键名，已跳过',
        minigameId: rawKey,
      });
      continue;
    }
    if (!isRecord(rawDef)) {
      issues.push({
        severity: 'error',
        message: `小游戏「${key}」定义格式无效，已跳过`,
        path: `miniGames.${key}`,
        minigameId: key,
      });
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(minigames, key)) {
      issues.push({
        severity: 'error',
        message: `小游戏 ID 重复：${key}`,
        path: `miniGames.${key}`,
        minigameId: key,
      });
      continue;
    }
    minigames[key] = normalizeMiniGameDef(
      key,
      rawDef,
      (severity, message, subPath) => {
        issues.push({
          severity,
          message,
          path: subPath ? `miniGames.${key}.${subPath}` : `miniGames.${key}`,
          minigameId: key,
        });
      },
      false,
    );
  }
  const warnings = issues
    .filter((issue) => issue.severity === 'warning')
    .map((issue) => issue.message);
  return { minigames, issues, warnings };
}

/**
 * 保存前的规范化（调用方须先完成原始输入校验）：
 * 键与 id 对齐，钓鱼配置交给插件补齐默认值与数值范围。
 */
export function normalizeMinigameMapForSave(
  raw: Record<string, unknown>,
): Record<string, MiniGameDef> {
  const minigames: Record<string, MiniGameDef> = {};
  for (const [rawKey, rawDef] of Object.entries(raw)) {
    const key = rawKey.trim();
    if (!key || !isRecord(rawDef)) {
      continue;
    }
    minigames[key] = normalizeMiniGameDef(key, rawDef, () => undefined, true);
  }
  return minigames;
}

/* ------------------------------------------------------------------ */
/* 校验                                                                */
/* ------------------------------------------------------------------ */

function resolveHasItem(options: ValidateMiniGamesOptions): (itemId: string) => boolean {
  if (options.hasItem) {
    return options.hasItem;
  }
  if (options.items) {
    const items = options.items;
    return (itemId) => Boolean(items[itemId]);
  }
  return () => true;
}

/** 校验原始小游戏映射（不经过规范化，避免非法值被默认值掩盖） */
export function validateMiniGames(
  raw: unknown,
  options: ValidateMiniGamesOptions = {},
): MiniGameIssue[] {
  const issues: MiniGameIssue[] = [];
  if (!isRecord(raw)) {
    return [
      {
        severity: 'error',
        message: '小游戏数据必须是以小游戏 ID 为键的对象',
      },
    ];
  }
  const keys = Object.keys(raw);
  if (keys.length === 0) {
    issues.push({ severity: 'error', message: '至少需要保留一个小游戏' });
    return issues;
  }

  const hasItem = resolveHasItem(options);
  const items = options.items;

  for (const [key, rawDef] of Object.entries(raw)) {
    const base = `miniGames.${key}`;
    const push = (
      severity: MiniGameIssueSeverity,
      message: string,
      path: string = base,
    ): void => {
      issues.push({ severity, message, path, minigameId: key });
    };

    if (!isRecord(rawDef)) {
      push('error', '小游戏定义格式无效', base);
      continue;
    }

    if (rawDef.id === undefined) {
      push('warning', '小游戏缺少 id，将使用键名', `${base}.id`);
    } else if (typeof rawDef.id !== 'string' || !rawDef.id.trim()) {
      push('error', '小游戏 id 必须是非空字符串', `${base}.id`);
    } else if (rawDef.id.trim() !== key) {
      push('warning', '键名与小游戏 id 不一致', `${base}.id`);
    }

    if (typeof rawDef.name !== 'string' || !rawDef.name.trim()) {
      push('error', '小游戏名称不能为空', `${base}.name`);
    }
    if (typeof rawDef.kind !== 'string' || !rawDef.kind.trim()) {
      push('error', '小游戏类型不能为空', `${base}.kind`);
    }
    if (rawDef.description !== undefined && typeof rawDef.description !== 'string') {
      push('error', '小游戏描述必须是字符串', `${base}.description`);
    }

    const configRecord = isRecord(rawDef.config) ? rawDef.config : null;
    if (!configRecord) {
      push('error', '小游戏 config 必须是对象', `${base}.config`);
    }

    if (
      rawDef.requiresFlag !== undefined &&
      (typeof rawDef.requiresFlag !== 'string' || !rawDef.requiresFlag.trim())
    ) {
      push('error', 'requiresFlag 必须是非空字符串', `${base}.requiresFlag`);
    }

    if (rawDef.cost !== undefined) {
      if (!isRecord(rawDef.cost)) {
        push('error', '小游戏 cost 必须是对象', `${base}.cost`);
      } else {
        const cost = rawDef.cost;
        if (
          cost.gold !== undefined &&
          (typeof cost.gold !== 'number' ||
            !Number.isFinite(cost.gold) ||
            cost.gold < 0)
        ) {
          push('error', '小游戏金币消耗不能为负数', `${base}.cost.gold`);
        }
        if (cost.itemId !== undefined) {
          if (typeof cost.itemId !== 'string' || !cost.itemId.trim()) {
            push('error', '小游戏消耗物品不能为空', `${base}.cost.itemId`);
          } else if (!hasItem(cost.itemId.trim())) {
            push(
              'error',
              `小游戏消耗物品不存在：${cost.itemId.trim()}`,
              `${base}.cost.itemId`,
            );
          }
          if (
            cost.count !== undefined &&
            (typeof cost.count !== 'number' ||
              !Number.isInteger(cost.count) ||
              cost.count <= 0)
          ) {
            push(
              'error',
              '小游戏消耗物品数量必须是正整数',
              `${base}.cost.count`,
            );
          }
        } else if (cost.count !== undefined) {
          push('warning', '设置了消耗数量但未设置消耗物品', `${base}.cost.count`);
        }
      }
    }

    if (configRecord && typeof rawDef.kind === 'string' && rawDef.kind.trim() === DICE_KIND) {
      const diceIssues = validateDiceConfig(configRecord);
      for (const issue of diceIssues) {
        const relativePath = issue.path ?? '';
        push(
          issue.severity,
          issue.message,
          `${base}.config${relativePath ? `.${relativePath}` : ''}`,
        );
      }
    }

    if (configRecord && typeof rawDef.kind === 'string' && rawDef.kind.trim() === FISHING_KIND) {
      const fishIssues = validateFishingConfig(configRecord, { hasItem });
      for (const issue of fishIssues) {
        const relativePath = issue.path ?? '';
        push(
          issue.severity,
          issue.message,
          `${base}.config${relativePath ? `.${relativePath}` : ''}`,
        );
      }

      const fishRaw = configRecord.fish;
      if (Array.isArray(fishRaw) && items) {
        fishRaw.forEach((entry, index) => {
          if (!isRecord(entry)) {
            return;
          }
          const itemId = typeof entry.itemId === 'string' ? entry.itemId.trim() : '';
          if (!itemId) {
            return;
          }
          const item = items[itemId];
          if (!item) {
            return;
          }
          const label =
            typeof item.name === 'string' && item.name.trim()
              ? item.name.trim()
              : itemId;
          const itemPath = `${base}.config.fish[${index}].itemId`;
          if (item.kind !== 'fish') {
            push(
              'warning',
              `鱼类物品「${label}」不是 fish 类型（当前：${item.kind?.trim() || '未知'}）`,
              itemPath,
            );
          }
          if (item.sellable === false) {
            push(
              'warning',
              `鱼类物品「${label}」不可出售（sellable=false）`,
              itemPath,
            );
          }
          if (
            typeof item.price !== 'number' ||
            !Number.isFinite(item.price) ||
            item.price <= 0
          ) {
            push('warning', `鱼类物品「${label}」售价为 0 或未设置`, itemPath);
          }
        });
      }
    }
  }
  return dedupeMiniGameIssues(issues);
}

export function miniGameIssueKey(issue: MiniGameIssue): string {
  return `${issue.severity}|${issue.path ?? ''}|${issue.message}`;
}

export function dedupeMiniGameIssues(
  issues: readonly MiniGameIssue[],
): MiniGameIssue[] {
  const seen = new Set<string>();
  const result: MiniGameIssue[] = [];
  for (const issue of issues) {
    const key = miniGameIssueKey(issue);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(issue);
  }
  return result;
}

export function formatMiniGameIssue(issue: MiniGameIssue): string {
  return issue.path ? `${issue.path}：${issue.message}` : issue.message;
}

/* ------------------------------------------------------------------ */
/* 新建 / 复制辅助                                                     */
/* ------------------------------------------------------------------ */

export function createNewMiniGameDef(
  id: string,
  name: string,
  kind: string,
): MiniGameDef {
  const trimmedKind = kind.trim();
  return {
    id,
    name: name.trim(),
    kind: trimmedKind,
    config:
      trimmedKind === FISHING_KIND
        ? createDefaultFishingConfig()
        : trimmedKind === DICE_KIND
          ? { rounds: 3, diceSides: 6, payout: 25 }
          : {},
  };
}
