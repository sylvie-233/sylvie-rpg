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

export interface PreviewResources {
  flags: Record<string, boolean>;
  items: Record<string, number>;
  quests: Record<string, { status: 'active' | 'completed'; stage: number }>;
  kills: Record<string, number>;
  gold: number;
}

export interface PreviewResult {
  state: PreviewResources;
  nodeId: string | null;
  node: DialogueNodeDef | null;
  ended: boolean;
  stopped?: string;
  logs: string[];
  /** 本次预览已访问过的节点（去重，按首次访问顺序） */
  visited: string[];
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
  const position = next.layout?.[nodeId] ?? { x: 120, y: 120 };
  next.layout = {
    ...(next.layout ?? {}),
    [newId]: { x: position.x + 60, y: position.y + 80 },
  };
  return { dialogue: next, newId };
}

export function outgoingPorts(node: DialogueNodeDef): OutgoingPort[] {
  const ports: OutgoingPort[] = [];
  if (!node.choices || node.choices.length === 0) {
    ports.push({ handle: 'next', label: '继续', kind: 'next' });
  }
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
    if (!node.choices || node.choices.length === 0) {
      if (node.next && dialogue.nodes[node.next]) {
        edges.push({
          id: `${nodeId}:next:${node.next}`,
          source: nodeId,
          target: node.next,
          sourceHandle: 'next',
          label: '继续',
          kind: 'next',
        });
      }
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

function normalizeCondition(value: unknown): DialogueCondition | undefined {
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
  if (Number.isFinite(Number(value.minItem))) {
    condition.minItem = Number(value.minItem);
  }
  if (typeof value.questId === 'string' && value.questId.trim()) {
    condition.questId = value.questId;
  }
  if (Number.isFinite(Number(value.questStage))) {
    condition.questStage = Number(value.questStage);
  }
  if (value.questStatus === 'active' || value.questStatus === 'completed') {
    condition.questStatus = value.questStatus;
  }
  if (typeof value.killEnemyId === 'string' && value.killEnemyId.trim()) {
    condition.killEnemyId = value.killEnemyId;
  }
  if (Number.isFinite(Number(value.minKills))) {
    condition.minKills = Number(value.minKills);
  }
  if (Number.isFinite(Number(value.minGold))) {
    condition.minGold = Number(value.minGold);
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
          message: '存在选项时 next 不会生效',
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
  };
  const addEffects = (effects: GameEffect[] | undefined): void => {
    for (const effect of effects ?? []) {
      switch (effect.type) {
        case 'giveItem':
        case 'takeItem':
          items.add(effect.itemId);
          break;
        case 'joinParty':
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
    speakers: new Set<string>(),
    portraits: new Set<string>(),
  };
  for (const source of sources) {
    for (const key of Object.keys(result) as (keyof DialogueReferences)[]) {
      for (const value of source[key]) {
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
    speakers: [...result.speakers].sort(),
    portraits: [...result.portraits].sort(),
  };
}

export function createPreviewResources(): PreviewResources {
  return { flags: {}, items: {}, quests: {}, kills: {}, gold: 0 };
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
    if ((state.items[condition.itemId] ?? 0) < (condition.minItem ?? 1)) {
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
    if (condition.questStage !== undefined && quest.stage < condition.questStage) {
      return false;
    }
  }
  if (condition.killEnemyId) {
    const kills = state.kills[condition.killEnemyId] ?? 0;
    if (kills < (condition.minKills ?? 1)) {
      return false;
    }
  }
  if (condition.minGold !== undefined && state.gold < condition.minGold) {
    return false;
  }
  return true;
}

export function applyPreviewEffects(
  effects: GameEffect[] | undefined,
  resources: PreviewResources,
): { state: PreviewResources; logs: string[]; stopped?: string } {
  const state = structuredClone(resources);
  const logs: string[] = [];
  let stopped: string | undefined;
  for (const effect of effects ?? []) {
    switch (effect.type) {
      case 'giveItem':
        state.items[effect.itemId] =
          (state.items[effect.itemId] ?? 0) + effect.count;
        logs.push(`获得 ${effect.itemId} ×${effect.count}`);
        break;
      case 'takeItem':
        state.items[effect.itemId] = Math.max(
          0,
          (state.items[effect.itemId] ?? 0) - effect.count,
        );
        logs.push(`失去 ${effect.itemId} ×${effect.count}`);
        break;
      case 'giveGold':
        state.gold += effect.amount;
        logs.push(`金币 +${effect.amount}`);
        break;
      case 'takeGold':
        state.gold = Math.max(0, state.gold - effect.amount);
        logs.push(`金币 -${effect.amount}`);
        break;
      case 'healParty':
        logs.push('队伍完全恢复');
        break;
      case 'joinParty':
        logs.push(`${effect.memberId} 加入队伍`);
        break;
      case 'startQuest':
        state.quests[effect.questId] = {
          status: 'active',
          stage: state.quests[effect.questId]?.stage ?? 0,
        };
        logs.push(`开始任务 ${effect.questId}`);
        break;
      case 'advanceQuest': {
        const quest = state.quests[effect.questId] ?? {
          status: 'active' as const,
          stage: 0,
        };
        state.quests[effect.questId] = {
          status: 'active',
          stage: quest.stage + 1,
        };
        logs.push(`推进任务 ${effect.questId}`);
        break;
      }
      case 'completeQuest':
        state.quests[effect.questId] = {
          status: 'completed',
          stage: state.quests[effect.questId]?.stage ?? 0,
        };
        logs.push(`完成任务 ${effect.questId}`);
        break;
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
      case 'rest':
        state.gold = Math.max(0, state.gold - effect.cost);
        logs.push(`休息，消耗 ${effect.cost} 金币`);
        break;
      case 'warp':
        stopped = `传送到 ${effect.mapId} / ${effect.spawn}`;
        logs.push(stopped);
        break;
      case 'ending':
        stopped = '进入结局';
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

function resolvePreviewNode(
  dialogue: DialogueDef,
  startId: string | undefined,
  resources: PreviewResources,
): { nodeId: string | null; node: DialogueNodeDef | null } {
  let currentId = startId;
  let guard = 0;
  while (currentId && guard < 128) {
    guard += 1;
    const node = dialogue.nodes[currentId];
    if (!node) {
      return { nodeId: null, node: null };
    }
    if (node.condition && !checkCondition(node.condition, resources)) {
      currentId = node.fallback ?? node.next;
      continue;
    }
    if (node.text.trim() === '') {
      currentId = node.next;
      continue;
    }
    return { nodeId: currentId, node };
  }
  return { nodeId: null, node: null };
}

function nextVisited(visited: string[], nodeId: string | null): string[] {
  if (!nodeId || visited.includes(nodeId)) {
    return visited;
  }
  return [...visited, nodeId];
}

export function startPreview(
  dialogue: DialogueDef,
  resources: PreviewResources,
): PreviewResult {
  const resolved = resolvePreviewNode(dialogue, dialogue.entry, resources);
  return {
    state: resources,
    nodeId: resolved.nodeId,
    node: resolved.node,
    ended: resolved.nodeId === null,
    logs: [],
    visited: nextVisited([], resolved.nodeId),
  };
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
  const logs = [...applied.logs];
  if (applied.stopped) {
    return {
      state: applied.state,
      nodeId: null,
      node: null,
      ended: true,
      stopped: applied.stopped,
      logs,
      visited: result.visited,
    };
  }
  const resolved = resolvePreviewNode(dialogue, result.node.next, applied.state);
  return {
    state: applied.state,
    nodeId: resolved.nodeId,
    node: resolved.node,
    ended: resolved.nodeId === null,
    logs,
    visited: nextVisited(result.visited, resolved.nodeId),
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
  if (nodeEffects.stopped) {
    return {
      state: nodeEffects.state,
      nodeId: null,
      node: null,
      ended: true,
      stopped: nodeEffects.stopped,
      logs: nodeEffects.logs,
      visited: result.visited,
    };
  }
  const choiceEffects = applyPreviewEffects(choice.effects, nodeEffects.state);
  const logs = [...nodeEffects.logs, ...choiceEffects.logs];
  if (choiceEffects.stopped) {
    return {
      state: choiceEffects.state,
      nodeId: null,
      node: null,
      ended: true,
      stopped: choiceEffects.stopped,
      logs,
      visited: result.visited,
    };
  }
  const resolved = resolvePreviewNode(dialogue, choice.next, choiceEffects.state);
  return {
    state: choiceEffects.state,
    nodeId: resolved.nodeId,
    node: resolved.node,
    ended: resolved.nodeId === null,
    logs,
    visited: nextVisited(result.visited, resolved.nodeId),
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
    case 'notify':
      return `提示：${effect.text}`;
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
    } else if (!node.next) {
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
