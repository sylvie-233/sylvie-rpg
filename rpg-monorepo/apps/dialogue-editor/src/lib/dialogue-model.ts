import { DIALOGUE_CONDITION_MAX_DEPTH } from '@sylvie/types';
import type {
  DialogueChoiceDef,
  DialogueCondition,
  DialogueDef,
  DialogueNodeDef,
  GameEffect,
} from '@sylvie/types';

export interface DialogueReferences {
  flags: string[];
  items: string[];
  quests: string[];
  kills: string[];
  encounters: string[];
  shops: string[];
  maps: string[];
  members: string[];
  /** 机关谜题 ID（由 puzzleSwitch 效果收集） */
  puzzles: string[];
  /** `puzzleId:switchId` 形式的机关开关引用 */
  puzzleSwitches: string[];
  /** 剧情演出 ID（由 playCutscene 效果收集） */
  cutscenes: string[];
  /** 小游戏 ID（由 startMiniGame 效果收集） */
  miniGames: string[];
  speakers: string[];
  portraits: string[];
}

export interface DialogueUsage {
  mapId: string;
  mapName: string;
  fileName: string;
  objectName: string;
}

export type IssueSeverity = 'error' | 'warning';

export interface DialogueIssue {
  severity: IssueSeverity;
  dialogueId: string;
  nodeId?: string;
  message: string;
}

export interface DialogueEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string;
  label: string;
  kind: EdgeKind;
  choiceIndex?: number;
}

export type EdgeKind = 'next' | 'fallback' | 'choice';

export interface OutgoingPort {
  handle: string;
  label: string;
  kind: EdgeKind;
  choiceIndex?: number;
}

export interface NodePosition {
  x: number;
  y: number;
}

export interface PreviewQuestDef {
  /** 任务标题（仅预览日志使用） */
  title?: string;
  /** 任务阶段总数，完成时 stage = stageCount */
  stageCount: number;
  rewards?: {
    gold?: number;
    items?: { itemId: string; count: number }[];
  };
}

export interface PreviewPuzzleDef {
  id: string;
  name?: string;
  switches: { id: string; label?: string }[];
  solvedFlag: string;
  solvedText?: string;
  rewards?: {
    gold?: number;
    items?: { itemId: string; count: number }[];
  };
}

export interface PreviewDefinitions {
  quests?: Record<string, PreviewQuestDef>;
  puzzles?: Record<string, PreviewPuzzleDef>;
}

export interface PreviewPuzzleState {
  switches: Record<string, boolean>;
  solved: boolean;
}

export interface PreviewResources {
  flags: Record<string, boolean>;
  items: Record<string, number>;
  quests: Record<string, { status: 'active' | 'completed'; stage: number }>;
  kills: Record<string, number>;
  gold: number;
  affinity: Record<string, number>;
  puzzles: Record<string, PreviewPuzzleState>;
  /** 静态任务定义（阶段数/奖励），用于对齐运行时推进与结算 */
  questDefs: Record<string, PreviewQuestDef>;
  /** 静态机关定义（开关/完成旗帜/奖励） */
  puzzleDefs: Record<string, PreviewPuzzleDef>;
}

export interface PreviewResult {
  state: PreviewResources;
  nodeId: string | null;
  node: DialogueNodeDef | null;
  ended: boolean;
  stopped?: string;
  logs: string[];
  /** 本次预览已访问过的节点（去重，按首次访问顺序，包含空文本路由节点） */
  visited: string[];
  /** 本次预览的起始节点 */
  startedFrom: string;
}

export interface DialogueNodeMatch {
  dialogueId: string;
  nodeId: string;
  field: 'text' | 'choice' | 'tag' | 'speaker' | 'note';
  snippet: string;
}

export interface DialogueStats {
  nodes: number;
  reachable: number;
  unreachable: number;
  choices: number;
  endings: number;
  branches: number;
  tags: number;
  characters: number;
  maxDepth: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isConditionRecord(value: unknown): value is DialogueCondition {
  return isRecord(value);
}

/** 条件基础字段（不含 anyOf），用于判断子条件是否为空 */
const CONDITION_BASE_KEYS: (keyof DialogueCondition)[] = [
  'flag',
  'notFlag',
  'itemId',
  'minItem',
  'questId',
  'questStage',
  'questStatus',
  'killEnemyId',
  'minKills',
  'minGold',
  'affinityMemberId',
  'minAffinity',
];

export function cloneDialogues(
  dialogues: Record<string, DialogueDef>,
): Record<string, DialogueDef> {
  return structuredClone(dialogues);
}

export function createEmptyDialogue(id = 'new_dialogue'): DialogueDef {
  return {
    id,
    entry: 'start',
    speaker: '',
    portrait: null,
    nodes: {
      start: {
        text: '在这里输入第一句对话。',
      },
    },
    layout: { start: { x: 120, y: 120 } },
  };
}

export function nextDialogueId(
  dialogues: Record<string, DialogueDef>,
  base = 'new_dialogue',
): string {
  if (!dialogues[base]) {
    return base;
  }
  let index = 2;
  while (dialogues[`${base}_${index}`]) {
    index += 1;
  }
  return `${base}_${index}`;
}

export function nextNodeId(
  dialogue: DialogueDef,
  base = 'node',
): string {
  if (!dialogue.nodes[base]) {
    return base;
  }
  let index = 2;
  while (dialogue.nodes[`${base}_${index}`]) {
    index += 1;
  }
  return `${base}_${index}`;
}

function rewriteTargets(node: DialogueNodeDef, oldId: string, newId: string): void {
  if (node.next === oldId) {
    node.next = newId;
  }
  if (node.fallback === oldId) {
    node.fallback = newId;
  }
  for (const choice of node.choices ?? []) {
    if (choice.next === oldId) {
      choice.next = newId;
    }
  }
}

export function renameNode(
  dialogue: DialogueDef,
  oldId: string,
  requested: string,
): { dialogue: DialogueDef; nodeId: string; error?: string } {
  const newId = requested.trim();
  if (!newId) {
    return { dialogue, nodeId: oldId, error: '节点 ID 不能为空' };
  }
  if (newId !== oldId && dialogue.nodes[newId]) {
    return { dialogue, nodeId: oldId, error: `节点 ID「${newId}」已存在` };
  }
  if (newId === oldId) {
    return { dialogue, nodeId: oldId };
  }
  const next = structuredClone(dialogue);
  const node = next.nodes[oldId];
  if (!node) {
    return { dialogue, nodeId: oldId, error: '节点不存在' };
  }
  delete next.nodes[oldId];
  next.nodes[newId] = node;
  if (next.entry === oldId) {
    next.entry = newId;
  }
  for (const entry of Object.values(next.nodes)) {
    rewriteTargets(entry, oldId, newId);
  }
  if (next.layout?.[oldId]) {
    next.layout[newId] = next.layout[oldId];
    delete next.layout[oldId];
  }
  return { dialogue: next, nodeId: newId };
}

export function deleteNode(
  dialogue: DialogueDef,
  nodeId: string,
): DialogueDef {
  const next = structuredClone(dialogue);
  delete next.nodes[nodeId];
  if (next.layout) {
    delete next.layout[nodeId];
  }
  for (const node of Object.values(next.nodes)) {
    if (node.next === nodeId) {
      delete node.next;
    }
    if (node.fallback === nodeId) {
      delete node.fallback;
    }
    for (const choice of node.choices ?? []) {
      if (choice.next === nodeId) {
        delete choice.next;
      }
    }
  }
  if (next.entry === nodeId) {
    next.entry = Object.keys(next.nodes)[0] ?? '';
  }
  return next;
}

export function duplicateNode(
  dialogue: DialogueDef,
  nodeId: string,
): { dialogue: DialogueDef; newId: string } {
  const next = structuredClone(dialogue);
  const source = next.nodes[nodeId];
  if (!source) {
    return { dialogue, newId: nodeId };
  }
  const newId = nextNodeId(next, `${nodeId}_copy`);
  next.nodes[newId] = structuredClone(source);
  const resolved = resolveLayout(next);
  const sourcePosition = resolved[nodeId] ?? { x: 120, y: 120 };
  const desired = { x: sourcePosition.x + 60, y: sourcePosition.y + 80 };
  const occupied = Object.entries(resolved).filter(([id]) => id !== nodeId);
  const position = { ...desired };
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const collides = occupied.some(
      ([, pos]) =>
        Math.abs(pos.x - position.x) < 320 && Math.abs(pos.y - position.y) < 200,
    );
    if (!collides) {
      break;
    }
    position.y += 220;
    if (attempt % 5 === 4) {
      position.x += 380;
      position.y = desired.y;
    }
  }
  next.layout = {
    ...(next.layout ?? {}),
    [newId]: position,
  };
  return { dialogue: next, newId };
}

export function outgoingPorts(node: DialogueNodeDef): OutgoingPort[] {
  const ports: OutgoingPort[] = [];
  const hasChoices = Boolean(node.choices && node.choices.length > 0);
  // next 始终作为线性继续或“全部选项不可用”时的兜底端口保留
  ports.push({
    handle: 'next',
    label: hasChoices ? '无选项时继续' : '继续',
    kind: 'next',
  });
  if (node.condition) {
    ports.push({ handle: 'fallback', label: '否则', kind: 'fallback' });
  }
  (node.choices ?? []).forEach((choice, index) => {
    ports.push({
      handle: `choice-${index}`,
      label: choice.label || `选项 ${index + 1}`,
      kind: 'choice',
      choiceIndex: index,
    });
  });
  return ports;
}

export function buildDialogueEdges(dialogue: DialogueDef): DialogueEdge[] {
  const edges: DialogueEdge[] = [];
  for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
    const hasChoices = Boolean(node.choices && node.choices.length > 0);
    if (node.next && dialogue.nodes[node.next]) {
      edges.push({
        id: `${nodeId}:next:${node.next}`,
        source: nodeId,
        target: node.next,
        sourceHandle: 'next',
        label: hasChoices ? '无可用选项时' : '继续',
        kind: 'next',
      });
    }
    if (node.condition && node.fallback && dialogue.nodes[node.fallback]) {
      edges.push({
        id: `${nodeId}:fallback:${node.fallback}`,
        source: nodeId,
        target: node.fallback,
        sourceHandle: 'fallback',
        label: '否则',
        kind: 'fallback',
      });
    }
    (node.choices ?? []).forEach((choice, index) => {
      if (choice.next && dialogue.nodes[choice.next]) {
        edges.push({
          id: `${nodeId}:choice-${index}:${choice.next}`,
          source: nodeId,
          target: choice.next,
          sourceHandle: `choice-${index}`,
          label: choice.label || `选项 ${index + 1}`,
          kind: 'choice',
          choiceIndex: index,
        });
      }
    });
  }
  return edges;
}

/** 返回从入口可达的节点集合。 */
export function reachableNodes(dialogue: DialogueDef): Set<string> {
  const visited = new Set<string>();
  const queue = [dialogue.entry];
  while (queue.length > 0) {
    const nodeId = queue.shift();
    if (!nodeId || visited.has(nodeId) || !dialogue.nodes[nodeId]) {
      continue;
    }
    visited.add(nodeId);
    const node = dialogue.nodes[nodeId];
    if (node.next) {
      queue.push(node.next);
    }
    if (node.fallback) {
      queue.push(node.fallback);
    }
    for (const choice of node.choices ?? []) {
      if (choice.next) {
        queue.push(choice.next);
      }
    }
  }
  return visited;
}

/** 以入口为根做 BFS 自动布局，未连通节点放到最后的列。 */
export function autoLayout(dialogue: DialogueDef): Record<string, NodePosition> {
  const levels = new Map<string, number>();
  const queue: { id: string; level: number }[] = [];
  if (dialogue.nodes[dialogue.entry]) {
    queue.push({ id: dialogue.entry, level: 0 });
  }
  while (queue.length > 0) {
    const item = queue.shift();
    if (!item) {
      break;
    }
    const existing = levels.get(item.id);
    if (existing !== undefined) {
      continue;
    }
    levels.set(item.id, item.level);
    const node = dialogue.nodes[item.id];
    if (!node) {
      continue;
    }
    const targets = new Set<string>();
    if (node.next) {
      targets.add(node.next);
    }
    if (node.fallback) {
      targets.add(node.fallback);
    }
    for (const choice of node.choices ?? []) {
      if (choice.next) {
        targets.add(choice.next);
      }
    }
    for (const target of targets) {
      if (dialogue.nodes[target]) {
        queue.push({ id: target, level: item.level + 1 });
      }
    }
  }
  const allIds = Object.keys(dialogue.nodes);
  const maxLevel = Math.max(0, ...levels.values());
  const orphanLevel = maxLevel + 1;
  let orphanIndex = 0;
  for (const nodeId of allIds) {
    if (!levels.has(nodeId)) {
      levels.set(nodeId, orphanLevel + Math.floor(orphanIndex / 5));
      orphanIndex += 1;
    }
  }
  const byLevel = new Map<number, string[]>();
  for (const nodeId of allIds) {
    const level = levels.get(nodeId) ?? 0;
    const bucket = byLevel.get(level) ?? [];
    bucket.push(nodeId);
    byLevel.set(level, bucket);
  }
  const positions: Record<string, NodePosition> = {};
  for (const [level, ids] of byLevel) {
    ids.forEach((nodeId, index) => {
      positions[nodeId] = {
        x: 80 + level * 380,
        y: 80 + index * 210,
      };
    });
  }
  return positions;
}

/** 合并已保存坐标与自动布局，保证每个节点都有位置。 */
export function resolveLayout(dialogue: DialogueDef): Record<string, NodePosition> {
  return {
    ...autoLayout(dialogue),
    ...(dialogue.layout ?? {}),
  };
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function normalizeInteger(value: unknown, min: number): number | undefined {
  const parsed = toFiniteNumber(value);
  if (parsed === undefined) {
    return undefined;
  }
  const rounded = Math.trunc(parsed);
  return rounded >= min ? rounded : undefined;
}

function normalizeCondition(
  value: unknown,
  depth = 0,
): DialogueCondition | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const condition: DialogueCondition = {};
  if (typeof value.flag === 'string' && value.flag.trim()) {
    condition.flag = value.flag;
  }
  if (typeof value.notFlag === 'string' && value.notFlag.trim()) {
    condition.notFlag = value.notFlag;
  }
  if (typeof value.itemId === 'string' && value.itemId.trim()) {
    condition.itemId = value.itemId;
  }
  const minItem = normalizeInteger(value.minItem, 1);
  if (minItem !== undefined) {
    condition.minItem = minItem;
  }
  if (typeof value.questId === 'string' && value.questId.trim()) {
    condition.questId = value.questId;
  }
  const questStage = normalizeInteger(value.questStage, 0);
  if (questStage !== undefined) {
    condition.questStage = questStage;
  }
  if (value.questStatus === 'active' || value.questStatus === 'completed') {
    condition.questStatus = value.questStatus;
  }
  if (typeof value.killEnemyId === 'string' && value.killEnemyId.trim()) {
    condition.killEnemyId = value.killEnemyId;
  }
  const minKills = normalizeInteger(value.minKills, 1);
  if (minKills !== undefined) {
    condition.minKills = minKills;
  }
  const minGold = normalizeInteger(value.minGold, 0);
  if (minGold !== undefined) {
    condition.minGold = minGold;
  }
  if (typeof value.affinityMemberId === 'string' && value.affinityMemberId.trim()) {
    condition.affinityMemberId = value.affinityMemberId;
  }
  const minAffinity = normalizeInteger(value.minAffinity, 0);
  if (minAffinity !== undefined) {
    condition.minAffinity = minAffinity;
  }
  // 递归规范化 OR 分组；达到最大深度后忽略更深的 anyOf，避免无限嵌套
  if (Array.isArray(value.anyOf) && depth < DIALOGUE_CONDITION_MAX_DEPTH) {
    const children: DialogueCondition[] = [];
    for (const child of value.anyOf) {
      const normalized = normalizeCondition(child, depth + 1);
      if (normalized) {
        children.push(normalized);
      }
    }
    // 保留原本为空的 anyOf，交给校验报告 warning；非空但全部无效时清理掉
    if (children.length > 0 || value.anyOf.length === 0) {
      condition.anyOf = children;
    }
  }
  return Object.keys(condition).length > 0 ? condition : undefined;
}

function normalizeEffects(value: unknown): GameEffect[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const effects = value.filter(
    (effect): effect is GameEffect =>
      isRecord(effect) && typeof effect.type === 'string',
  );
  return effects.length > 0 ? effects : undefined;
}

function normalizeChoices(value: unknown): DialogueChoiceDef[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const choices = value.filter(isRecord).map((choice) => {
    const normalized: DialogueChoiceDef = {
      label: typeof choice.label === 'string' ? choice.label : '',
    };
    const condition = normalizeCondition(choice.condition);
    if (condition) {
      normalized.condition = condition;
    }
    const effects = normalizeEffects(choice.effects);
    if (effects) {
      normalized.effects = effects;
    }
    if (typeof choice.next === 'string' && choice.next) {
      normalized.next = choice.next;
    }
    return normalized;
  });
  return choices.length > 0 ? choices : undefined;
}

/** 解析标签输入文本：空格/逗号分隔，去掉前导 #、去重并过滤空标签。 */
export function parseTags(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\s,，]+/)
        .map((tag) => tag.trim().replace(/^#+/, '').trim())
        .filter((tag) => tag.length > 0),
    ),
  ];
}

function normalizeTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const tags = [
    ...new Set(
      value
        .filter((tag): tag is string => typeof tag === 'string')
        .map((tag) => tag.trim().replace(/^#+/, '').trim())
        .filter((tag) => tag.length > 0),
    ),
  ];
  return tags.length > 0 ? tags : undefined;
}

function normalizeNode(value: unknown): DialogueNodeDef {
  const record = isRecord(value) ? value : {};
  const node: DialogueNodeDef = {
    text: typeof record.text === 'string' ? record.text : '',
  };
  if (typeof record.speaker === 'string') {
    node.speaker = record.speaker;
  }
  if (record.portrait === null || typeof record.portrait === 'string') {
    node.portrait = record.portrait;
  }
  if (typeof record.next === 'string' && record.next) {
    node.next = record.next;
  }
  if (typeof record.fallback === 'string' && record.fallback) {
    node.fallback = record.fallback;
  }
  const condition = normalizeCondition(record.condition);
  if (condition) {
    node.condition = condition;
  }
  const effects = normalizeEffects(record.effects);
  if (effects) {
    node.effects = effects;
  }
  const choices = normalizeChoices(record.choices);
  if (choices) {
    node.choices = choices;
  }
  const tags = normalizeTags(record.tags);
  if (tags) {
    node.tags = tags;
  }
  if (typeof record.note === 'string' && record.note.trim()) {
    node.note = record.note.trim();
  }
  return node;
}

export function normalizeDialogues(raw: unknown): Record<string, DialogueDef> {
  if (!isRecord(raw)) {
    throw new Error('对话数据必须是以对话 ID 为键的对象');
  }
  const dialogues: Record<string, DialogueDef> = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!isRecord(value)) {
      continue;
    }
    const nodesRaw = isRecord(value.nodes) ? value.nodes : {};
    const nodes: Record<string, DialogueNodeDef> = {};
    for (const [nodeId, node] of Object.entries(nodesRaw)) {
      nodes[nodeId] = normalizeNode(node);
    }
    const dialogue: DialogueDef = {
      id,
      entry: typeof value.entry === 'string' ? value.entry : '',
      nodes,
    };
    if (typeof value.speaker === 'string') {
      dialogue.speaker = value.speaker;
    }
    if (value.portrait === null || typeof value.portrait === 'string') {
      dialogue.portrait = value.portrait;
    }
    if (isRecord(value.layout)) {
      const layout: Record<string, NodePosition> = {};
      for (const [nodeId, position] of Object.entries(value.layout)) {
        if (
          isRecord(position) &&
          Number.isFinite(Number(position.x)) &&
          Number.isFinite(Number(position.y))
        ) {
          layout[nodeId] = { x: Number(position.x), y: Number(position.y) };
        }
      }
      if (Object.keys(layout).length > 0) {
        dialogue.layout = layout;
      }
    }
    dialogues[id] = dialogue;
  }
  return dialogues;
}

export function validateDialogues(
  dialogues: Record<string, DialogueDef>,
): DialogueIssue[] {
  const issues: DialogueIssue[] = [];
  for (const [dialogueId, dialogue] of Object.entries(dialogues)) {
    if (!dialogue.entry || !dialogue.nodes[dialogue.entry]) {
      issues.push({
        severity: 'error',
        dialogueId,
        message: '入口节点不存在',
      });
    }
    const reachable = reachableNodes(dialogue);
    for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
      if (!reachable.has(nodeId)) {
        issues.push({
          severity: 'warning',
          dialogueId,
          nodeId,
          message: '节点从入口不可达',
        });
      }
      if (node.text.trim() === '' && !node.condition && !node.next) {
        issues.push({
          severity: 'warning',
          dialogueId,
          nodeId,
          message: '空文本节点没有后续跳转',
        });
      }
      if (node.choices && node.choices.length > 0 && node.next) {
        issues.push({
          severity: 'warning',
          dialogueId,
          nodeId,
          message: '存在选项时，next 作为全部选项不可用时的兜底跳转',
        });
      }
      if (node.condition && !node.fallback && !node.next) {
        issues.push({
          severity: 'warning',
          dialogueId,
          nodeId,
          message: '条件不满足时没有 fallback 或 next',
        });
      }
      const checkConditionNumbers = (
        condition: DialogueCondition | undefined,
        label: string,
        depth: number,
      ): void => {
        if (!condition) {
          return;
        }
        if (!isConditionRecord(condition)) {
          issues.push({
            severity: 'error',
            dialogueId,
            nodeId,
            message: `${label.trim()}必须是条件对象`,
          });
          return;
        }
        const fields: [string, number | undefined, number][] = [
          ['minItem', condition.minItem, 1],
          ['minKills', condition.minKills, 1],
          ['minAffinity', condition.minAffinity, 0],
          ['minGold', condition.minGold, 0],
          ['questStage', condition.questStage, 0],
        ];
        for (const [field, value, min] of fields) {
          if (
            value !== undefined &&
            (typeof value !== 'number' || !Number.isInteger(value) || value < min)
          ) {
            issues.push({
              severity: 'error',
              dialogueId,
              nodeId,
              message: `${label}的 ${field} 必须为大于等于 ${min} 的整数`,
            });
          }
        }
        if (condition.anyOf === undefined) {
          return;
        }
        if (!Array.isArray(condition.anyOf)) {
          issues.push({
            severity: 'error',
            dialogueId,
            nodeId,
            message: `${label}的 anyOf 必须是条件数组`,
          });
          return;
        }
        if (depth >= DIALOGUE_CONDITION_MAX_DEPTH) {
          issues.push({
            severity: 'error',
            dialogueId,
            nodeId,
            message: `${label}的 anyOf 嵌套超过最大深度 ${DIALOGUE_CONDITION_MAX_DEPTH}`,
          });
          return;
        }
        if (condition.anyOf.length === 0) {
          issues.push({
            severity: 'warning',
            dialogueId,
            nodeId,
            message: `${label}的 anyOf（任一满足）条件组为空，运行时按无额外约束处理`,
          });
          return;
        }
        condition.anyOf.forEach((child, index) => {
          const childLabel = `${label}的任一满足（OR）子条件 ${index + 1} `;
          if (!isConditionRecord(child)) {
            issues.push({
              severity: 'error',
              dialogueId,
              nodeId,
              message: `${childLabel.trim()}必须是条件对象`,
            });
            return;
          }
          const hasBaseField = CONDITION_BASE_KEYS.some(
            (key) => child[key] !== undefined,
          );
          if (!hasBaseField && child.anyOf === undefined) {
            issues.push({
              severity: 'warning',
              dialogueId,
              nodeId,
              message: `${childLabel.trim()}为空条件（恒成立）`,
            });
          }
          checkConditionNumbers(child, childLabel, depth + 1);
        });
      };
      checkConditionNumbers(node.condition, '条件', 0);
      const seenTags = new Set<string>();
      for (const rawTag of node.tags ?? []) {
        const tag = rawTag.trim();
        if (!tag) {
          issues.push({
            severity: 'warning',
            dialogueId,
            nodeId,
            message: '存在空标签',
          });
          continue;
        }
        if (/\s/.test(tag)) {
          issues.push({
            severity: 'warning',
            dialogueId,
            nodeId,
            message: `标签「${tag}」包含空白字符`,
          });
        }
        if (seenTags.has(tag)) {
          issues.push({
            severity: 'warning',
            dialogueId,
            nodeId,
            message: `标签「${tag}」重复`,
          });
        }
        seenTags.add(tag);
      }
      const checkTarget = (target: string | undefined, label: string): void => {
        if (target && !dialogue.nodes[target]) {
          issues.push({
            severity: 'error',
            dialogueId,
            nodeId,
            message: `${label}指向不存在的节点「${target}」`,
          });
        }
      };
      checkTarget(node.next, 'next ');
      checkTarget(node.fallback, 'fallback ');
      (node.choices ?? []).forEach((choice, index) => {
        if (!choice.label.trim()) {
          issues.push({
            severity: 'warning',
            dialogueId,
            nodeId,
            message: `选项 ${index + 1} 的文本为空`,
          });
        }
        checkTarget(choice.next, `选项 ${index + 1} `);
        checkConditionNumbers(choice.condition, `选项 ${index + 1} `, 0);
      });
    }
  }
  return issues;
}

export function collectReferences(
  dialogues: Record<string, DialogueDef>,
  extraMaps: string[] = [],
): DialogueReferences {
  const flags = new Set<string>();
  const items = new Set<string>();
  const quests = new Set<string>();
  const kills = new Set<string>();
  const encounters = new Set<string>();
  const shops = new Set<string>();
  const maps = new Set<string>(extraMaps);
  const members = new Set<string>();
  const puzzles = new Set<string>();
  const puzzleSwitches = new Set<string>();
  const cutscenes = new Set<string>();
  const miniGames = new Set<string>();
  const speakers = new Set<string>();
  const portraits = new Set<string>();

  const addCondition = (condition: DialogueCondition | undefined): void => {
    if (!condition) {
      return;
    }
    if (condition.flag) flags.add(condition.flag);
    if (condition.notFlag) flags.add(condition.notFlag);
    if (condition.itemId) items.add(condition.itemId);
    if (condition.questId) quests.add(condition.questId);
    if (condition.killEnemyId) kills.add(condition.killEnemyId);
    if (condition.affinityMemberId) members.add(condition.affinityMemberId);
    if (Array.isArray(condition.anyOf)) {
      for (const child of condition.anyOf) {
        addCondition(child);
      }
    }
  };
  const addEffects = (effects: GameEffect[] | undefined): void => {
    for (const effect of effects ?? []) {
      switch (effect.type) {
        case 'giveItem':
        case 'takeItem':
          items.add(effect.itemId);
          break;
        case 'joinParty':
        case 'affinity':
          members.add(effect.memberId);
          break;
        case 'startQuest':
        case 'advanceQuest':
        case 'completeQuest':
          quests.add(effect.questId);
          break;
        case 'setFlag':
          flags.add(effect.flag);
          break;
        case 'startBattle':
          encounters.add(effect.encounterId);
          break;
        case 'openShop':
          shops.add(effect.shopId);
          break;
        case 'warp':
          maps.add(effect.mapId);
          break;
        case 'puzzleSwitch':
          puzzles.add(effect.puzzleId);
          puzzleSwitches.add(`${effect.puzzleId}:${effect.switchId}`);
          break;
        case 'playCutscene':
          cutscenes.add(effect.cutsceneId);
          break;
        case 'startMiniGame':
          miniGames.add(effect.miniGameId);
          break;
        default:
          break;
      }
    }
  };

  for (const dialogue of Object.values(dialogues)) {
    if (dialogue.speaker) speakers.add(dialogue.speaker);
    if (dialogue.portrait) portraits.add(dialogue.portrait);
    for (const node of Object.values(dialogue.nodes)) {
      if (node.speaker) speakers.add(node.speaker);
      if (node.portrait) portraits.add(node.portrait);
      addCondition(node.condition);
      addEffects(node.effects);
      for (const choice of node.choices ?? []) {
        addCondition(choice.condition);
        addEffects(choice.effects);
      }
    }
  }

  return {
    flags: [...flags].sort(),
    items: [...items].sort(),
    quests: [...quests].sort(),
    kills: [...kills].sort(),
    encounters: [...encounters].sort(),
    shops: [...shops].sort(),
    maps: [...maps].sort(),
    members: [...members].sort(),
    puzzles: [...puzzles].sort(),
    puzzleSwitches: [...puzzleSwitches].sort(),
    cutscenes: [...cutscenes].sort(),
    miniGames: [...miniGames].sort(),
    speakers: [...speakers].sort(),
    portraits: [...portraits].sort(),
  };
}

export function mergeReferences(
  ...sources: DialogueReferences[]
): DialogueReferences {
  const result = {
    flags: new Set<string>(),
    items: new Set<string>(),
    quests: new Set<string>(),
    kills: new Set<string>(),
    encounters: new Set<string>(),
    shops: new Set<string>(),
    maps: new Set<string>(),
    members: new Set<string>(),
    puzzles: new Set<string>(),
    puzzleSwitches: new Set<string>(),
    cutscenes: new Set<string>(),
    miniGames: new Set<string>(),
    speakers: new Set<string>(),
    portraits: new Set<string>(),
  };
  for (const source of sources) {
    for (const key of Object.keys(result) as (keyof DialogueReferences)[]) {
      for (const value of source[key] ?? []) {
        result[key].add(value);
      }
    }
  }
  return {
    flags: [...result.flags].sort(),
    items: [...result.items].sort(),
    quests: [...result.quests].sort(),
    kills: [...result.kills].sort(),
    encounters: [...result.encounters].sort(),
    shops: [...result.shops].sort(),
    maps: [...result.maps].sort(),
    members: [...result.members].sort(),
    puzzles: [...result.puzzles].sort(),
    puzzleSwitches: [...result.puzzleSwitches].sort(),
    cutscenes: [...result.cutscenes].sort(),
    miniGames: [...result.miniGames].sort(),
    speakers: [...result.speakers].sort(),
    portraits: [...result.portraits].sort(),
  };
}

export function createPreviewResources(
  definitions: PreviewDefinitions = {},
): PreviewResources {
  return {
    flags: {},
    items: {},
    quests: {},
    kills: {},
    gold: 0,
    affinity: {},
    puzzles: {},
    questDefs: structuredClone(definitions.quests ?? {}),
    puzzleDefs: structuredClone(definitions.puzzles ?? {}),
  };
}

function ensurePreviewResources(resources: PreviewResources): PreviewResources {
  return {
    flags: { ...resources.flags },
    items: { ...resources.items },
    quests: { ...resources.quests },
    kills: { ...resources.kills },
    gold: Number.isFinite(resources.gold) ? resources.gold : 0,
    affinity: { ...(resources.affinity ?? {}) },
    puzzles: structuredClone(resources.puzzles ?? {}),
    questDefs: structuredClone(resources.questDefs ?? {}),
    puzzleDefs: structuredClone(resources.puzzleDefs ?? {}),
  };
}

function normalizedMin(
  value: number | undefined,
  fallback: number,
  min: number,
): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  const integer = Math.trunc(value);
  return integer >= min ? integer : fallback;
}

function clampAffinityValue(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(999, Math.round(value)));
}

function applyRewardGrant(
  state: PreviewResources,
  rewards: { gold?: number; items?: { itemId: string; count: number }[] } | undefined,
  label: string,
  logs: string[],
): void {
  if (!rewards) {
    return;
  }
  if (rewards.gold !== undefined && Number.isFinite(rewards.gold) && rewards.gold > 0) {
    const amount = Math.trunc(rewards.gold);
    if (amount > 0) {
      state.gold += amount;
      logs.push(`${label}：金币 +${amount}`);
    }
  }
  for (const item of rewards.items ?? []) {
    if (!item.itemId || !Number.isFinite(item.count) || item.count <= 0) {
      continue;
    }
    const count = Math.trunc(item.count);
    state.items[item.itemId] = (state.items[item.itemId] ?? 0) + count;
    logs.push(`${label}：获得 ${item.itemId} ×${count}`);
  }
}

function settleQuestRewards(
  state: PreviewResources,
  questId: string,
  def: PreviewQuestDef | undefined,
  logs: string[],
): void {
  const flag = `quest_completed:${questId}`;
  // 与运行时 rewardQuest 一致：同一任务只结算一次
  if (state.flags[flag]) {
    return;
  }
  state.flags[flag] = true;
  const title = def?.title ?? questId;
  logs.push(`完成任务「${title}」，写入旗帜 ${flag}`);
  applyRewardGrant(state, def?.rewards, '任务奖励', logs);
}

export function checkCondition(
  condition: DialogueCondition,
  state: PreviewResources,
): boolean {
  if (condition.flag && !state.flags[condition.flag]) {
    return false;
  }
  if (condition.notFlag && state.flags[condition.notFlag]) {
    return false;
  }
  if (condition.itemId) {
    const required = normalizedMin(condition.minItem, 1, 1);
    if ((state.items[condition.itemId] ?? 0) < required) {
      return false;
    }
  }
  if (condition.questId) {
    const quest = state.quests[condition.questId];
    if (!quest) {
      return false;
    }
    if (condition.questStatus && quest.status !== condition.questStatus) {
      return false;
    }
    if (
      condition.questStage !== undefined &&
      Number.isFinite(condition.questStage) &&
      Math.trunc(condition.questStage) >= 0 &&
      quest.stage !== Math.trunc(condition.questStage)
    ) {
      return false;
    }
  }
  if (condition.killEnemyId) {
    const kills = state.kills[condition.killEnemyId] ?? 0;
    if (kills < normalizedMin(condition.minKills, 1, 1)) {
      return false;
    }
  }
  if (
    condition.minGold !== undefined &&
    Number.isFinite(condition.minGold) &&
    state.gold < Math.max(0, Math.trunc(condition.minGold))
  ) {
    return false;
  }
  if (condition.affinityMemberId) {
    const value = state.affinity?.[condition.affinityMemberId] ?? 0;
    if (value < normalizedMin(condition.minAffinity, 1, 0)) {
      return false;
    }
  }
  // anyOf 为空数组或非数组时按无额外约束处理；非空时至少一个子条件成立
  if (Array.isArray(condition.anyOf) && condition.anyOf.length > 0) {
    const satisfied = condition.anyOf.some((child) =>
      isConditionRecord(child) ? checkCondition(child, state) : false,
    );
    if (!satisfied) {
      return false;
    }
  }
  return true;
}

export function applyPreviewEffects(
  effects: GameEffect[] | undefined,
  resources: PreviewResources,
): { state: PreviewResources; logs: string[]; stopped?: string } {
  const state = ensurePreviewResources(resources);
  const logs: string[] = [];
  let stopped: string | undefined;
  for (const effect of effects ?? []) {
    switch (effect.type) {
      case 'giveItem':
        if (Number.isFinite(effect.count) && effect.count > 0) {
          state.items[effect.itemId] =
            (state.items[effect.itemId] ?? 0) + effect.count;
          logs.push(`获得 ${effect.itemId} ×${effect.count}`);
        } else {
          logs.push(`无效的物品数量：${String(effect.count)}，已跳过`);
        }
        break;
      case 'takeItem': {
        const count = effect.count;
        if (!Number.isFinite(count) || count < 0) {
          logs.push(`无效的物品数量：${String(count)}，已跳过`);
          break;
        }
        const current = state.items[effect.itemId] ?? 0;
        if (current < count) {
          logs.push(
            `物品 ${effect.itemId} 不足（需要 ×${count}，当前 ×${current}），已跳过`,
          );
          break;
        }
        state.items[effect.itemId] = current - count;
        logs.push(`失去 ${effect.itemId} ×${count}`);
        break;
      }
      case 'giveGold':
        if (Number.isFinite(effect.amount)) {
          state.gold += effect.amount;
          logs.push(`金币 ${effect.amount >= 0 ? '+' : ''}${effect.amount}`);
        } else {
          logs.push('无效的金币数量，已跳过');
        }
        break;
      case 'takeGold': {
        const amount = effect.amount;
        if (!Number.isFinite(amount) || amount < 0) {
          logs.push(`无效的金币数量：${String(amount)}，已跳过`);
          break;
        }
        if (state.gold < amount) {
          logs.push(`金币不足（需要 ${amount}，当前 ${state.gold}），已跳过`);
          break;
        }
        state.gold -= amount;
        logs.push(`金币 -${amount}`);
        break;
      }
      case 'healParty':
        logs.push('队伍完全恢复');
        break;
      case 'joinParty':
        logs.push(`${effect.memberId} 加入队伍`);
        break;
      case 'startQuest': {
        const def = state.questDefs[effect.questId];
        const label = def?.title ? `「${def.title}」` : ` ${effect.questId}`;
        if (state.quests[effect.questId]) {
          logs.push(`任务${label}已在进行中，已跳过`);
          break;
        }
        state.quests[effect.questId] = { status: 'active', stage: 0 };
        logs.push(`开始任务${label}`);
        break;
      }
      case 'advanceQuest': {
        const def = state.questDefs[effect.questId];
        const progress = state.quests[effect.questId];
        const label = def?.title ? `「${def.title}」` : ` ${effect.questId}`;
        if (!progress || progress.status !== 'active') {
          logs.push(`任务${label}未在进行中，无法推进`);
          break;
        }
        const nextStage = progress.stage + 1;
        if (def && nextStage >= def.stageCount) {
          state.quests[effect.questId] = {
            status: 'completed',
            stage: def.stageCount,
          };
          logs.push(
            `任务${label}推进到完成（阶段 ${def.stageCount}/${def.stageCount}）`,
          );
          settleQuestRewards(state, effect.questId, def, logs);
        } else {
          state.quests[effect.questId] = {
            status: 'active',
            stage: nextStage,
          };
          logs.push(
            `推进任务${label}到阶段 ${nextStage}${
              def ? `/${def.stageCount}` : ''
            }`,
          );
        }
        break;
      }
      case 'completeQuest': {
        const def = state.questDefs[effect.questId];
        const progress = state.quests[effect.questId];
        const label = def?.title ? `「${def.title}」` : ` ${effect.questId}`;
        if (!progress) {
          logs.push(`任务${label}尚未开始，无法完成`);
          break;
        }
        if (progress.status === 'completed') {
          logs.push(`任务${label}已经完成，已跳过`);
          break;
        }
        const stage = def ? def.stageCount : progress.stage;
        state.quests[effect.questId] = { status: 'completed', stage };
        logs.push(
          `完成任务${label}（阶段 ${stage}${def ? `/${def.stageCount}` : ''}）`,
        );
        settleQuestRewards(state, effect.questId, def, logs);
        break;
      }
      case 'setFlag':
        state.flags[effect.flag] = effect.value ?? true;
        logs.push(`旗帜 ${effect.flag} = ${String(effect.value ?? true)}`);
        break;
      case 'startBattle':
        stopped = `进入战斗：${effect.encounterId}`;
        logs.push(stopped);
        break;
      case 'openShop':
        stopped = `打开商店：${effect.shopId}`;
        logs.push(stopped);
        break;
      case 'rest': {
        const cost = effect.cost;
        if (!Number.isFinite(cost) || cost < 0) {
          logs.push(`无效的休息费用：${String(cost)}，已跳过`);
          break;
        }
        if (state.gold < cost) {
          logs.push(`金币不足，无法休息（需要 ${cost}，当前 ${state.gold}），已跳过`);
          break;
        }
        state.gold -= cost;
        logs.push(`休息，消耗 ${cost} 金币，队伍完全恢复`);
        break;
      }
      case 'warp':
        stopped = `传送到 ${effect.mapId} / ${effect.spawn}`;
        logs.push(stopped);
        break;
      case 'ending':
        stopped = '进入结局';
        logs.push(stopped);
        break;
      case 'affinity': {
        const before = clampAffinityValue(state.affinity[effect.memberId] ?? 0);
        const amount = Number.isFinite(effect.amount) ? Math.round(effect.amount) : 0;
        const after = clampAffinityValue(before + amount);
        state.affinity[effect.memberId] = after;
        logs.push(
          `与 ${effect.memberId} 的羁绊 ${amount >= 0 ? '+' : ''}${amount}（当前 ${after}）`,
        );
        break;
      }
      case 'puzzleSwitch': {
        const def = state.puzzleDefs[effect.puzzleId];
        if (!def) {
          logs.push(`未知机关：${effect.puzzleId}，已跳过`);
          break;
        }
        const puzzleName = def.name ?? def.id;
        const switchDef = def.switches.find((entry) => entry.id === effect.switchId);
        if (!switchDef) {
          logs.push(`机关「${puzzleName}」不存在开关：${effect.switchId}，已跳过`);
          break;
        }
        const current = state.puzzles[def.id] ?? {
          switches: Object.fromEntries(
            def.switches.map((entry) => [entry.id, false]),
          ),
          solved: false,
        };
        const switchLabel = switchDef.label ?? switchDef.id;
        if (current.solved) {
          logs.push(
            `机关「${puzzleName}」已完成，${switchLabel}保持${
              current.switches[effect.switchId] ? '亮起' : '熄灭'
            }`,
          );
          break;
        }
        const switches = {
          ...current.switches,
          [effect.switchId]: !current.switches[effect.switchId],
        };
        const solved = def.switches.every((entry) => Boolean(switches[entry.id]));
        state.puzzles[def.id] = { switches, solved };
        if (solved) {
          state.flags[def.solvedFlag] = true;
          logs.push(`机关「${puzzleName}」解开，旗帜 ${def.solvedFlag} = true`);
          if (def.solvedText) {
            logs.push(`提示：${def.solvedText}`);
          }
          applyRewardGrant(state, def.rewards, '机关奖励', logs);
        } else {
          logs.push(
            `机关「${puzzleName}」${switchLabel}${
              switches[effect.switchId] ? '亮起' : '熄灭'
            }`,
          );
        }
        break;
      }
      case 'playCutscene':
        stopped = `播放剧情演出：${effect.cutsceneId}`;
        logs.push(stopped);
        break;
      case 'startMiniGame':
        stopped = `开始小游戏：${effect.miniGameId}`;
        logs.push(stopped);
        break;
      case 'openCustomScreen':
        stopped = `打开自定义界面：${effect.screenId}`;
        logs.push(stopped);
        break;
      case 'notify':
        logs.push(`提示：${effect.text}`);
        break;
      default:
        break;
    }
    if (stopped) {
      break;
    }
  }
  return { state, logs, stopped };
}

interface ResolveOutcome {
  state: PreviewResources;
  nodeId: string | null;
  node: DialogueNodeDef | null;
  logs: string[];
  stopped?: string;
  visited: string[];
  ended: boolean;
}

function markVisited(visited: string[], nodeId: string): void {
  if (!visited.includes(nodeId)) {
    visited.push(nodeId);
  }
}

function resolvePreviewFrom(
  dialogue: DialogueDef,
  startId: string | undefined,
  resources: PreviewResources,
  initialVisited: string[] = [],
): ResolveOutcome {
  let state = resources;
  const logs: string[] = [];
  const visited = [...initialVisited];
  let currentId = startId;
  let guard = 0;
  while (currentId && guard < 128) {
    guard += 1;
    const node = dialogue.nodes[currentId];
    if (!node) {
      break;
    }
    markVisited(visited, currentId);
    if (node.condition && !checkCondition(node.condition, state)) {
      currentId = node.fallback ?? node.next;
      continue;
    }
    if (node.text.trim() === '') {
      // 空文本节点作为纯效果/路由节点：跳过前执行效果，遇到中断效果则停止
      const applied = applyPreviewEffects(node.effects, state);
      state = applied.state;
      logs.push(...applied.logs);
      if (applied.stopped) {
        return {
          state,
          nodeId: null,
          node: null,
          logs,
          stopped: applied.stopped,
          visited,
          ended: true,
        };
      }
      currentId = node.next;
      continue;
    }
    return {
      state,
      nodeId: currentId,
      node,
      logs,
      visited,
      ended: false,
    };
  }
  return {
    state,
    nodeId: null,
    node: null,
    logs,
    visited,
    ended: true,
  };
}

export function startPreview(
  dialogue: DialogueDef,
  resources: PreviewResources,
  startNodeId?: string,
): PreviewResult {
  const startedFrom = startNodeId ?? dialogue.entry;
  const outcome = resolvePreviewFrom(
    dialogue,
    startedFrom,
    ensurePreviewResources(resources),
  );
  return {
    state: outcome.state,
    nodeId: outcome.nodeId,
    node: outcome.node,
    ended: outcome.ended,
    stopped: outcome.stopped,
    logs: outcome.logs,
    visited: outcome.visited,
    startedFrom,
  };
}

/** 从指定节点开始预览（保留当前模拟状态）。 */
export function startPreviewFrom(
  dialogue: DialogueDef,
  resources: PreviewResources,
  startNodeId: string,
): PreviewResult {
  return startPreview(dialogue, resources, startNodeId);
}

export function visibleChoices(
  node: DialogueNodeDef | null,
  resources: PreviewResources,
): DialogueChoiceDef[] {
  return (node?.choices ?? []).filter(
    (choice) => !choice.condition || checkCondition(choice.condition, resources),
  );
}

export function advancePreview(
  dialogue: DialogueDef,
  result: PreviewResult,
): PreviewResult {
  if (!result.node || result.nodeId === null) {
    return result;
  }
  if (visibleChoices(result.node, result.state).length > 0) {
    return result;
  }
  const applied = applyPreviewEffects(result.node.effects, result.state);
  const logs = [...result.logs, ...applied.logs];
  if (applied.stopped) {
    return {
      state: applied.state,
      nodeId: null,
      node: null,
      ended: true,
      stopped: applied.stopped,
      logs,
      visited: result.visited,
      startedFrom: result.startedFrom,
    };
  }
  const resolved = resolvePreviewFrom(
    dialogue,
    result.node.next,
    applied.state,
    result.visited,
  );
  return {
    state: resolved.state,
    nodeId: resolved.nodeId,
    node: resolved.node,
    ended: resolved.ended,
    stopped: resolved.stopped,
    logs: [...logs, ...resolved.logs],
    visited: resolved.visited,
    startedFrom: result.startedFrom,
  };
}

export function choosePreview(
  dialogue: DialogueDef,
  result: PreviewResult,
  choiceIndex: number,
): PreviewResult {
  if (!result.node || !result.nodeId) {
    return result;
  }
  const choices = visibleChoices(result.node, result.state);
  const choice = choices[choiceIndex];
  if (!choice) {
    return result;
  }
  const nodeEffects = applyPreviewEffects(result.node.effects, result.state);
  const baseLogs = [...result.logs, ...nodeEffects.logs];
  if (nodeEffects.stopped) {
    return {
      state: nodeEffects.state,
      nodeId: null,
      node: null,
      ended: true,
      stopped: nodeEffects.stopped,
      logs: baseLogs,
      visited: result.visited,
      startedFrom: result.startedFrom,
    };
  }
  const choiceEffects = applyPreviewEffects(choice.effects, nodeEffects.state);
  const logs = [...baseLogs, ...choiceEffects.logs];
  if (choiceEffects.stopped) {
    return {
      state: choiceEffects.state,
      nodeId: null,
      node: null,
      ended: true,
      stopped: choiceEffects.stopped,
      logs,
      visited: result.visited,
      startedFrom: result.startedFrom,
    };
  }
  const resolved = resolvePreviewFrom(
    dialogue,
    choice.next,
    choiceEffects.state,
    result.visited,
  );
  return {
    state: resolved.state,
    nodeId: resolved.nodeId,
    node: resolved.node,
    ended: resolved.ended,
    stopped: resolved.stopped,
    logs: [...logs, ...resolved.logs],
    visited: resolved.visited,
    startedFrom: result.startedFrom,
  };
}

export function conditionSummary(condition: DialogueCondition): string {
  const parts: string[] = [];
  if (condition.flag) parts.push(`有旗帜 ${condition.flag}`);
  if (condition.notFlag) parts.push(`无旗帜 ${condition.notFlag}`);
  if (condition.itemId) {
    parts.push(`${condition.itemId} ≥ ${condition.minItem ?? 1}`);
  }
  if (condition.questId) {
    parts.push(
      `任务 ${condition.questId}${
        condition.questStatus ? ` ${condition.questStatus}` : ''
      }${condition.questStage !== undefined ? ` 阶段 ${condition.questStage}` : ''}`,
    );
  }
  if (condition.killEnemyId) {
    parts.push(`击杀 ${condition.killEnemyId} ≥ ${condition.minKills ?? 1}`);
  }
  if (condition.minGold !== undefined) {
    parts.push(`金币 ≥ ${condition.minGold}`);
  }
  if (condition.affinityMemberId) {
    parts.push(
      `羁绊 ${condition.affinityMemberId} ≥ ${condition.minAffinity ?? 1}`,
    );
  }
  if (Array.isArray(condition.anyOf) && condition.anyOf.length > 0) {
    const children = condition.anyOf
      .filter(isConditionRecord)
      .map((child) => conditionSummary(child));
    if (children.length > 0) {
      parts.push(`任一满足：[${children.join('；')}]`);
    }
  }
  return parts.join(' 且 ') || '空条件';
}

export function effectSummary(effect: GameEffect): string {
  switch (effect.type) {
    case 'giveItem':
      return `获得 ${effect.itemId} ×${effect.count}`;
    case 'takeItem':
      return `失去 ${effect.itemId} ×${effect.count}`;
    case 'giveGold':
      return `金币 +${effect.amount}`;
    case 'takeGold':
      return `金币 -${effect.amount}`;
    case 'healParty':
      return '恢复队伍';
    case 'joinParty':
      return `${effect.memberId} 入队`;
    case 'startQuest':
      return `开始任务 ${effect.questId}`;
    case 'advanceQuest':
      return `推进任务 ${effect.questId}`;
    case 'completeQuest':
      return `完成任务 ${effect.questId}`;
    case 'setFlag':
      return `旗帜 ${effect.flag} = ${String(effect.value ?? true)}`;
    case 'startBattle':
      return `战斗 ${effect.encounterId}`;
    case 'openShop':
      return `商店 ${effect.shopId}`;
    case 'rest':
      return `休息 ${effect.cost} 金币`;
    case 'warp':
      return `传送到 ${effect.mapId}/${effect.spawn}`;
    case 'ending':
      return '结局';
    case 'playCutscene':
      return `播放剧情演出 ${effect.cutsceneId}`;
    case 'startMiniGame':
      return `开始小游戏 ${effect.miniGameId}`;
    case 'openCustomScreen':
      return `打开自定义界面 ${effect.screenId}`;
    case 'notify':
      return `提示：${effect.text}`;
    case 'affinity':
      return `羁绊 ${effect.memberId} ${effect.amount >= 0 ? '+' : ''}${effect.amount}`;
    case 'puzzleSwitch':
      return `机关 ${effect.puzzleId}/${effect.switchId}`;
    default:
      return '未知效果';
  }
}

function snippetAround(text: string, keyword: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const index = normalized.toLowerCase().indexOf(keyword);
  if (index < 0 || normalized.length <= 44) {
    return normalized.length > 44 ? `${normalized.slice(0, 44)}…` : normalized;
  }
  const start = Math.max(0, index - 14);
  const end = Math.min(normalized.length, index + keyword.length + 22);
  return `${start > 0 ? '…' : ''}${normalized.slice(start, end)}${
    end < normalized.length ? '…' : ''
  }`;
}

/** 跨全部对话搜索节点文本、选项、标签、说话人与备注 */
export function searchDialogueNodes(
  dialogues: Record<string, DialogueDef>,
  query: string,
): DialogueNodeMatch[] {
  const keyword = query.trim().toLowerCase();
  if (!keyword) {
    return [];
  }
  const matches: DialogueNodeMatch[] = [];
  const push = (
    dialogueId: string,
    nodeId: string,
    field: DialogueNodeMatch['field'],
    text: string,
  ): void => {
    if (text.toLowerCase().includes(keyword)) {
      matches.push({
        dialogueId,
        nodeId,
        field,
        snippet: snippetAround(text, keyword),
      });
    }
  };
  for (const [dialogueId, dialogue] of Object.entries(dialogues)) {
    for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
      push(dialogueId, nodeId, 'text', node.text);
      if (node.speaker) {
        push(dialogueId, nodeId, 'speaker', node.speaker);
      }
      if (node.note) {
        push(dialogueId, nodeId, 'note', node.note);
      }
      for (const tag of node.tags ?? []) {
        push(dialogueId, nodeId, 'tag', `#${tag}`);
      }
      for (const choice of node.choices ?? []) {
        push(dialogueId, nodeId, 'choice', choice.label);
      }
    }
  }
  return matches;
}

/** 统计单个对话的节点、分支、结局、文本量与最大分支深度 */
export function dialogueStats(dialogue: DialogueDef): DialogueStats {
  const entries = Object.entries(dialogue.nodes);
  const reachable = reachableNodes(dialogue);
  let choices = 0;
  let endings = 0;
  let branches = 0;
  let tags = 0;
  let characters = 0;
  for (const [, node] of entries) {
    characters += node.text.replace(/\s+/g, '').length;
    if (node.tags) {
      tags += new Set(node.tags).size;
    }
    if (node.choices && node.choices.length > 0) {
      choices += node.choices.length;
      branches += 1;
      characters += node.choices.reduce(
        (sum, choice) => sum + choice.label.replace(/\s+/g, '').length,
        0,
      );
    } else if (!node.next && !node.fallback) {
      endings += 1;
    }
  }
  const depths = new Map<string, number>();
  const queue: [string, number][] = [[dialogue.entry, 0]];
  let maxDepth = 0;
  while (queue.length > 0) {
    const [nodeId, depth] = queue.shift()!;
    const node = dialogue.nodes[nodeId];
    if (!node) {
      continue;
    }
    const previous = depths.get(nodeId);
    if (previous !== undefined && previous <= depth) {
      continue;
    }
    depths.set(nodeId, depth);
    maxDepth = Math.max(maxDepth, depth);
    const targets = new Set<string>();
    if (node.next) targets.add(node.next);
    if (node.fallback) targets.add(node.fallback);
    for (const choice of node.choices ?? []) {
      if (choice.next) targets.add(choice.next);
    }
    for (const target of targets) {
      if (dialogue.nodes[target]) {
        queue.push([target, depth + 1]);
      }
    }
  }
  return {
    nodes: entries.length,
    reachable: reachable.size,
    unreachable: Math.max(0, entries.length - reachable.size),
    choices,
    endings,
    branches,
    tags,
    characters,
    maxDepth,
  };
}
