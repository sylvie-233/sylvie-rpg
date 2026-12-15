import { existsSync } from 'node:fs';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import { buildContentReferences } from '@sylvie/rpg-content-tools';
import {
  getFileVersion,
  readVersionedText,
  VersionConflictError,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import type { QuestDef } from '@sylvie/types';

import {
  augmentQuestReferences,
  isPlainObject,
  normalizeQuest,
  parseQuestImport,
  validateQuestIssues,
  validateQuestMapIssues,
} from './quest-model';
import type { QuestIssue, QuestReferences } from './quest-model';
import { buildQuestFlowReport } from './quest-flow';
import type { QuestFlowReport } from './quest-flow';
import { buildQuestTimelineReport } from './quest-timeline';
import type { QuestTimelineReport } from './quest-timeline';

function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'contents/moonlit/content/src/data/quests.json'))) {
      return candidate;
    }
  }
  throw new Error('无法定位仓库根目录（缺少 quests.json）');
}

const REPO_ROOT = findRepoRoot();
const QUESTS_PATH = path.join(
  REPO_ROOT,
  'contents/moonlit/content/src/data/quests.json',
);

export interface QuestFileLoadResult {
  quests: Record<string, QuestDef>;
  version: string;
  issues: string[];
  warnings: string[];
}

export interface QuestSaveSuccess {
  ok: true;
  version: string;
  quests: Record<string, QuestDef>;
  warnings: string[];
}

export interface QuestSaveFailure {
  ok: false;
  issues: string[];
  warnings?: string[];
  conflict?: boolean;
  currentVersion?: string;
}

export type QuestSaveResult = QuestSaveSuccess | QuestSaveFailure;

/** 构建引用索引，并补充谜题、遭遇效果、初始旗帜与任务完成旗帜等本地来源 */
export function buildQuestReferences(
  quests: Record<string, QuestDef>,
): QuestReferences {
  const base = buildContentReferences(MOONLIT_CONTENT);
  const flags = new Set(base.flags);
  for (const puzzle of Object.values(MOONLIT_CONTENT.puzzles ?? {})) {
    if (puzzle.solvedFlag) {
      flags.add(puzzle.solvedFlag);
    }
  }
  for (const encounter of Object.values(MOONLIT_CONTENT.encounters)) {
    for (const effect of encounter.victoryEffects ?? []) {
      if (effect.type === 'setFlag') {
        flags.add(effect.flag);
      }
    }
  }
  for (const flag of Object.keys(MOONLIT_CONTENT.initial.flags ?? {})) {
    flags.add(flag);
  }
  for (const questId of Object.keys(quests)) {
    flags.add(`quest_completed:${questId}`);
  }
  return {
    items: Object.values(MOONLIT_CONTENT.items).map((item) => ({
      id: item.id,
      name: item.name,
    })),
    enemies: Object.values(MOONLIT_CONTENT.enemies).map((enemy) => ({
      id: enemy.id,
      name: enemy.name,
    })),
    flags: [...flags].sort(),
  };
}

export function buildQuestFlow(
  quests: Record<string, QuestDef>,
): QuestFlowReport {
  return buildQuestFlowReport(
    quests,
    MOONLIT_CONTENT.dialogues,
    MOONLIT_CONTENT.achievements,
    {
      encounters: MOONLIT_CONTENT.encounters,
      cutscenes: MOONLIT_CONTENT.cutscenes,
      companions: MOONLIT_CONTENT.companions,
      initialQuests: MOONLIT_CONTENT.initial.quests,
      mainQuestId: MOONLIT_CONTENT.rules.mainQuestId,
    },
  );
}

/** 基于当前内容包生成任务依赖与剧情时间线分析 */
export function buildQuestTimeline(
  quests: Record<string, QuestDef>,
): QuestTimelineReport {
  return buildQuestTimelineReport(
    quests,
    MOONLIT_CONTENT.dialogues,
    MOONLIT_CONTENT.achievements,
    {
      encounters: MOONLIT_CONTENT.encounters,
      cutscenes: MOONLIT_CONTENT.cutscenes,
      initialQuests: MOONLIT_CONTENT.initial.quests,
      mainQuestId: MOONLIT_CONTENT.rules.mainQuestId,
    },
  );
}

/** 读取 quests.json：容错规范化并附带磁盘版本指纹与解析问题 */
export async function loadQuests(): Promise<QuestFileLoadResult> {
  try {
    const { text, version } = await readVersionedText(QUESTS_PATH);
    let data: unknown;
    try {
      data = JSON.parse(text) as unknown;
    } catch (error) {
      return {
        quests: {},
        version,
        issues: [
          `quests.json 解析失败：${error instanceof Error ? error.message : 'JSON 格式错误'}`,
        ],
        warnings: [],
      };
    }
    const parsed = parseQuestImport(data);
    return {
      quests: parsed.quests,
      version,
      issues: parsed.issues,
      warnings: parsed.warnings,
    };
  } catch (error) {
    return {
      quests: {},
      version: 'missing',
      issues: [
        `读取 quests.json 失败：${error instanceof Error ? error.message : '未知错误'}`,
      ],
      warnings: [],
    };
  }
}

export function normalizeQuestMap(
  quests: Record<string, QuestDef>,
): Record<string, QuestDef> {
  return Object.fromEntries(
    Object.entries(quests).map(([id, quest]) => [id.trim(), normalizeQuest(id, quest)]),
  );
}

function structureIssues(input: unknown): string[] {
  if (Array.isArray(input)) {
    return ['任务数据必须是以任务 ID 为键的对象，不能是数组'];
  }
  if (!isPlainObject(input)) {
    return ['缺少任务数据对象'];
  }
  const entries = Object.entries(input);
  if (entries.length === 0) {
    return ['任务集合不能为空，至少保留一个任务'];
  }
  const issues: string[] = [];
  const seenKeys = new Set<string>();
  for (const [rawKey, value] of entries) {
    const key = rawKey.trim();
    if (!key) {
      issues.push('存在空任务 ID 的条目');
      continue;
    }
    if (seenKeys.has(key)) {
      issues.push(`任务 ID 重复：${key}`);
      continue;
    }
    seenKeys.add(key);
    if (!isPlainObject(value)) {
      issues.push(`任务「${key}」的数据不是对象`);
    }
  }
  return issues;
}

function dedupeIssueList(issues: QuestIssue[]): QuestIssue[] {
  const seen = new Set<string>();
  const output: QuestIssue[] = [];
  for (const issue of issues) {
    const key = `${issue.severity}:${issue.message}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    output.push(issue);
  }
  return output;
}

/**
 * 保存任务：
 * - 拒绝数组/非对象/空任务集与畸形条目；
 * - 校验原始输入（非法数量/类型不会因归一化而被掩盖）与规范化结果；
 * - 校验流程引用（初始任务/主任务/对话/成就/遭遇/伙伴）并保证不写盘；
 * - 使用 expectedVersion 原子写入，冲突抛出/返回 409 所需信息。
 */
export async function saveQuests(
  input: unknown,
  baseVersion: string | undefined,
): Promise<QuestSaveResult> {
  const shapeIssues = structureIssues(input);
  if (shapeIssues.length > 0) {
    return { ok: false, issues: shapeIssues };
  }
  if (!baseVersion) {
    return { ok: false, issues: ['缺少 baseVersion，请刷新页面后重试'] };
  }
  const rawMap = input as Record<string, unknown>;
  const rawQuests: Record<string, QuestDef> = {};
  for (const [rawKey, value] of Object.entries(rawMap)) {
    rawQuests[rawKey.trim()] = value as QuestDef;
  }

  let currentVersion: string;
  try {
    currentVersion = await getFileVersion(QUESTS_PATH);
  } catch (error) {
    return {
      ok: false,
      issues: [`读取当前版本失败：${error instanceof Error ? error.message : '未知错误'}`],
    };
  }
  if (currentVersion !== baseVersion) {
    return {
      ok: false,
      conflict: true,
      currentVersion,
      issues: ['内容文件已被其它编辑器或标签页修改，请刷新后重试'],
    };
  }

  const rawReferences = augmentQuestReferences(
    buildQuestReferences(rawQuests),
    rawQuests,
  );
  const rawIssues: QuestIssue[] = [];
  for (const [id, rawQuest] of Object.entries(rawQuests)) {
    for (const issue of validateQuestIssues(id, rawQuest, rawReferences)) {
      rawIssues.push({ severity: issue.severity, message: `${id}：${issue.message}` });
    }
  }

  const normalized = normalizeQuestMap(rawQuests);
  const normalizedReferences = augmentQuestReferences(
    buildQuestReferences(normalized),
    normalized,
  );
  const normalizedIssues = validateQuestMapIssues(normalized, normalizedReferences);
  const flow = buildQuestFlow(normalized);

  const validationIssues = dedupeIssueList([...rawIssues, ...normalizedIssues]);
  const errors = new Set<string>();
  const warnings = new Set<string>();
  for (const issue of validationIssues) {
    if (issue.severity === 'error') {
      errors.add(issue.message);
    } else {
      warnings.add(issue.message);
    }
  }
  for (const diagnostic of flow.diagnostics) {
    if (diagnostic.severity === 'error') {
      errors.add(diagnostic.message);
    } else {
      warnings.add(diagnostic.message);
    }
  }
  if (errors.size > 0) {
    return {
      ok: false,
      issues: [...errors],
      warnings: [...warnings],
    };
  }

  try {
    const result = await writeJsonAtomic(QUESTS_PATH, normalized, {
      expectedVersion: baseVersion,
    });
    return {
      ok: true,
      version: result.version,
      quests: normalized,
      warnings: [...warnings],
    };
  } catch (error) {
    if (error instanceof VersionConflictError) {
      return {
        ok: false,
        conflict: true,
        currentVersion: error.currentVersion,
        issues: [error.message],
      };
    }
    throw error;
  }
}
