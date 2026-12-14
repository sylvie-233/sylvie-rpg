import type {
  PreviewPuzzleState,
  PreviewResources,
} from './dialogue-model';

export const PREVIEW_SCENARIO_VERSION = 1 as const;
export const PREVIEW_SCENARIO_STORAGE_KEY = 'sylvie.dialogueEditor.previewScenarios';

export interface PreviewScenarioQuestState {
  status: 'active' | 'completed';
  stage: number;
}

export interface PreviewScenario {
  version: typeof PREVIEW_SCENARIO_VERSION;
  name: string;
  flags: Record<string, boolean>;
  items: Record<string, number>;
  quests: Record<string, PreviewScenarioQuestState>;
  kills: Record<string, number>;
  gold: number;
  affinity: Record<string, number>;
  puzzles: Record<string, PreviewPuzzleState>;
}

export type PreviewScenarioState = Pick<
  PreviewScenario,
  'flags' | 'items' | 'quests' | 'kills' | 'gold' | 'affinity' | 'puzzles'
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeBooleanRecord(value: unknown): Record<string, boolean> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, boolean> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'boolean') {
      result[key] = entry;
    }
  }
  return result;
}

function sanitizeNumberRecord(
  value: unknown,
  options: { min?: number; max?: number } = {},
): Record<string, number> {
  if (!isRecord(value)) {
    return {};
  }
  const min = options.min ?? 0;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;
  const result: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'number' || !Number.isFinite(entry)) {
      continue;
    }
    result[key] = Math.max(min, Math.min(max, Math.trunc(entry)));
  }
  return result;
}

function sanitizeQuestRecord(
  value: unknown,
): Record<string, PreviewScenarioQuestState> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, PreviewScenarioQuestState> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!isRecord(entry)) {
      continue;
    }
    const status = entry.status === 'completed' ? 'completed' : 'active';
    const stage =
      typeof entry.stage === 'number' && Number.isFinite(entry.stage)
        ? Math.max(0, Math.trunc(entry.stage))
        : 0;
    result[key] = { status, stage };
  }
  return result;
}

function sanitizePuzzleRecord(
  value: unknown,
): Record<string, PreviewPuzzleState> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, PreviewPuzzleState> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!isRecord(entry)) {
      continue;
    }
    result[key] = {
      switches: sanitizeBooleanRecord(entry.switches),
      solved: Boolean(entry.solved),
    };
  }
  return result;
}

/** 从当前模拟资源提取可序列化状态（不含静态任务/机关定义）。 */
export function scenarioStateFromResources(
  resources: PreviewResources,
): PreviewScenarioState {
  return {
    flags: sanitizeBooleanRecord(resources.flags),
    items: sanitizeNumberRecord(resources.items),
    quests: sanitizeQuestRecord(resources.quests ?? {}),
    kills: sanitizeNumberRecord(resources.kills),
    gold:
      typeof resources.gold === 'number' && Number.isFinite(resources.gold)
        ? Math.max(0, Math.trunc(resources.gold))
        : 0,
    affinity: sanitizeNumberRecord(resources.affinity, { min: 0, max: 999 }),
    puzzles: sanitizePuzzleRecord(resources.puzzles),
  };
}

/** 用当前模拟状态创建命名情景。 */
export function createPreviewScenario(
  name: string,
  resources: PreviewResources,
): PreviewScenario {
  const trimmed = name.trim().slice(0, 80);
  return {
    version: PREVIEW_SCENARIO_VERSION,
    name: trimmed || '未命名情景',
    ...scenarioStateFromResources(resources),
  };
}

/** 校验情景对象，返回中文错误列表；空数组表示合法。 */
export function validatePreviewScenario(value: unknown): string[] {
  if (!isRecord(value)) {
    return ['情景必须是 JSON 对象'];
  }
  const errors: string[] = [];
  if (value.version !== undefined && value.version !== PREVIEW_SCENARIO_VERSION) {
    errors.push(`不支持的情景版本：${String(value.version)}`);
  }
  if (typeof value.name !== 'string' || !value.name.trim()) {
    errors.push('情景名称不能为空');
  }

  const checkBooleanMap = (key: string, label: string): void => {
    const map = value[key];
    if (map === undefined) {
      return;
    }
    if (!isRecord(map)) {
      errors.push(`${label}必须是对象`);
      return;
    }
    for (const [entryKey, entry] of Object.entries(map)) {
      if (typeof entry !== 'boolean') {
        errors.push(`${label}.${entryKey} 必须为布尔值`);
      }
    }
  };
  const checkNumberMap = (
    key: string,
    label: string,
    options: { min?: number; max?: number } = {},
  ): void => {
    const map = value[key];
    if (map === undefined) {
      return;
    }
    if (!isRecord(map)) {
      errors.push(`${label}必须是对象`);
      return;
    }
    const min = options.min ?? 0;
    const hasMax = options.max !== undefined;
    const max = options.max ?? Number.MAX_SAFE_INTEGER;
    for (const [entryKey, entry] of Object.entries(map)) {
      if (
        typeof entry !== 'number' ||
        !Number.isFinite(entry) ||
        !Number.isInteger(entry) ||
        entry < min ||
        entry > max
      ) {
        errors.push(
          hasMax
            ? `${label}.${entryKey} 必须为 ${min}–${max} 的整数`
            : `${label}.${entryKey} 必须为非负整数`,
        );
      }
    }
  };

  checkBooleanMap('flags', 'flags ');
  checkNumberMap('items', 'items ');
  checkNumberMap('kills', 'kills ');
  checkNumberMap('affinity', 'affinity ', { min: 0, max: 999 });

  if (value.gold !== undefined) {
    if (
      typeof value.gold !== 'number' ||
      !Number.isFinite(value.gold) ||
      !Number.isInteger(value.gold) ||
      value.gold < 0
    ) {
      errors.push('gold 必须为非负整数');
    }
  }

  if (value.quests !== undefined) {
    if (!isRecord(value.quests)) {
      errors.push('quests 必须是对象');
    } else {
      for (const [questId, entry] of Object.entries(value.quests)) {
        if (!isRecord(entry)) {
          errors.push(`quests.${questId} 必须是对象`);
          continue;
        }
        if (entry.status !== 'active' && entry.status !== 'completed') {
          errors.push(`quests.${questId}.status 必须为 active 或 completed`);
        }
        if (
          typeof entry.stage !== 'number' ||
          !Number.isFinite(entry.stage) ||
          !Number.isInteger(entry.stage) ||
          entry.stage < 0
        ) {
          errors.push(`quests.${questId}.stage 必须为非负整数`);
        }
      }
    }
  }

  if (value.puzzles !== undefined) {
    if (!isRecord(value.puzzles)) {
      errors.push('puzzles 必须是对象');
    } else {
      for (const [puzzleId, entry] of Object.entries(value.puzzles)) {
        if (!isRecord(entry)) {
          errors.push(`puzzles.${puzzleId} 必须是对象`);
          continue;
        }
        if (!isRecord(entry.switches)) {
          errors.push(`puzzles.${puzzleId}.switches 必须是对象`);
        } else {
          for (const [switchId, active] of Object.entries(entry.switches)) {
            if (typeof active !== 'boolean') {
              errors.push(`puzzles.${puzzleId}.switches.${switchId} 必须为布尔值`);
            }
          }
        }
        if (typeof entry.solved !== 'boolean') {
          errors.push(`puzzles.${puzzleId}.solved 必须为布尔值`);
        }
      }
    }
  }

  return errors;
}

function normalizeScenarioObject(value: Record<string, unknown>): PreviewScenario {
  return {
    version: PREVIEW_SCENARIO_VERSION,
    name: typeof value.name === 'string' ? value.name.trim().slice(0, 80) : '',
    flags: sanitizeBooleanRecord(value.flags),
    items: sanitizeNumberRecord(value.items),
    quests: sanitizeQuestRecord(value.quests),
    kills: sanitizeNumberRecord(value.kills),
    gold:
      typeof value.gold === 'number' && Number.isFinite(value.gold)
        ? Math.max(0, Math.trunc(value.gold))
        : 0,
    affinity: sanitizeNumberRecord(value.affinity, { min: 0, max: 999 }),
    puzzles: sanitizePuzzleRecord(value.puzzles),
  };
}

/** 反序列化并校验情景 JSON，支持对象或 JSON 字符串。 */
export function parsePreviewScenario(input: unknown): PreviewScenario {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input) as unknown;
    } catch (error) {
      throw new Error(
        `情景 JSON 解析失败：${error instanceof Error ? error.message : '格式错误'}`,
      );
    }
  }
  const errors = validatePreviewScenario(raw);
  if (errors.length > 0) {
    throw new Error(errors.join('；'));
  }
  return normalizeScenarioObject(raw as Record<string, unknown>);
}

/** 解析单个情景或情景数组（用于导入/本地存储）。 */
export function parsePreviewScenarioList(input: unknown): PreviewScenario[] {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input) as unknown;
    } catch (error) {
      throw new Error(
        `情景 JSON 解析失败：${error instanceof Error ? error.message : '格式错误'}`,
      );
    }
  }
  if (Array.isArray(raw)) {
    return raw.map((entry, index) => {
      try {
        return parsePreviewScenario(entry);
      } catch (error) {
        throw new Error(
          `第 ${index + 1} 个情景无效：${
            error instanceof Error ? error.message : '格式错误'
          }`,
        );
      }
    });
  }
  return [parsePreviewScenario(raw)];
}

/** 序列化情景为带缩进的 JSON 文本。 */
export function serializePreviewScenario(scenario: PreviewScenario): string {
  return `${JSON.stringify(scenario, null, 2)}\n`;
}

/** 将情景状态合并到当前资源，保留任务/机关静态定义。 */
export function previewResourcesFromScenario(
  scenario: PreviewScenario,
  definitions: Partial<Pick<PreviewResources, 'questDefs' | 'puzzleDefs'>> = {},
): PreviewResources {
  return {
    flags: { ...scenario.flags },
    items: { ...scenario.items },
    quests: structuredClone(scenario.quests),
    kills: { ...scenario.kills },
    gold: scenario.gold,
    affinity: { ...scenario.affinity },
    puzzles: structuredClone(scenario.puzzles),
    questDefs: structuredClone(definitions.questDefs ?? {}),
    puzzleDefs: structuredClone(definitions.puzzleDefs ?? {}),
  };
}
