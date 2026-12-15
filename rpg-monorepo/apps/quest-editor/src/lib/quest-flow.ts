import type {
  AchievementCondition,
  AchievementDef,
  CompanionDef,
  CutsceneDef,
  DialogueCondition,
  DialogueDef,
  EncounterDef,
  GameEffect,
  QuestDef,
} from '@sylvie/types';

export type QuestLinkKind =
  | 'start'
  | 'advance'
  | 'complete'
  | 'condition'
  | 'unlock'
  | 'initial'
  | 'main';

export const QUEST_LINK_LABELS: Record<QuestLinkKind, string> = {
  start: '开始任务',
  advance: '推进阶段',
  complete: '完成任务',
  condition: '条件引用',
  unlock: '伙伴解锁',
  initial: '初始任务',
  main: '主任务配置',
};

export interface QuestDialogueLink {
  dialogueId: string;
  nodeId: string;
  kind: QuestLinkKind;
  detail: string;
  /** 条件引用中的阶段序号（0 起） */
  questStage?: number;
  questStatus?: 'active' | 'completed';
}

export interface QuestAchievementLink {
  id: string;
  title: string;
}

export interface QuestEncounterLink {
  encounterId: string;
  kind: 'start' | 'advance' | 'complete';
  detail: string;
  boss?: boolean;
}

export interface QuestCutsceneLink {
  cutsceneId: string;
  /** 步骤序号（0 起） */
  stepIndex: number;
  kind: 'start' | 'advance' | 'complete';
  /** 例如「步骤 3：完成任务」 */
  detail: string;
}

export interface QuestCompanionLink {
  companionId: string;
  name: string;
  kind: 'unlock';
  detail: string;
}

export interface QuestInitialLink {
  source: 'initial' | 'mainQuest';
  kind: 'initial' | 'main';
  detail: string;
}

export interface QuestFlowLinks {
  dialogues: QuestDialogueLink[];
  achievements: QuestAchievementLink[];
  encounters: QuestEncounterLink[];
  cutscenes: QuestCutsceneLink[];
  companions: QuestCompanionLink[];
  initial: QuestInitialLink[];
}

export type QuestFlowIndex = Record<string, QuestFlowLinks>;

export interface QuestFlowSources {
  encounters?: Record<string, EncounterDef>;
  cutscenes?: Record<string, CutsceneDef>;
  companions?: Record<string, CompanionDef>;
  initialQuests?: string[];
  mainQuestId?: string;
}

export interface QuestFlowDiagnostic {
  severity: 'error' | 'warning' | 'info';
  questId?: string;
  source?:
    | 'dialogue'
    | 'achievement'
    | 'encounter'
    | 'cutscene'
    | 'companion'
    | 'initial'
    | 'rules'
    | 'quest';
  message: string;
}

export interface QuestFlowReport {
  index: QuestFlowIndex;
  diagnostics: QuestFlowDiagnostic[];
}

export interface QuestReferenceImpact {
  dialogues: QuestDialogueLink[];
  achievements: QuestAchievementLink[];
  encounters: QuestEncounterLink[];
  cutscenes: QuestCutsceneLink[];
  companions: QuestCompanionLink[];
  initial: QuestInitialLink[];
  total: number;
}

function emptyLinks(): QuestFlowLinks {
  return {
    dialogues: [],
    achievements: [],
    encounters: [],
    cutscenes: [],
    companions: [],
    initial: [],
  };
}

function getEntry(index: QuestFlowIndex, questId: string): QuestFlowLinks {
  const existing = index[questId];
  if (existing) {
    return existing;
  }
  const created = emptyLinks();
  index[questId] = created;
  return created;
}

const QUEST_EFFECT_TYPES = new Set(['startQuest', 'advanceQuest', 'completeQuest']);

function isQuestEffect(
  effect: GameEffect,
): effect is Extract<GameEffect, { type: 'startQuest' | 'advanceQuest' | 'completeQuest' }> {
  return QUEST_EFFECT_TYPES.has(effect.type);
}

function effectKind(effect: GameEffect): 'start' | 'advance' | 'complete' | undefined {
  if (effect.type === 'startQuest') {
    return 'start';
  }
  if (effect.type === 'advanceQuest') {
    return 'advance';
  }
  if (effect.type === 'completeQuest') {
    return 'complete';
  }
  return undefined;
}

/** 生成对话条件详情（供流程面板与时间线共用） */
export function describeQuestCondition(
  condition: DialogueCondition,
  questId: string,
  quests: Record<string, QuestDef>,
): { detail: string; invalidStage: boolean } {
  const parts: string[] = [];
  let invalidStage = false;
  if (condition.questStatus === 'active') {
    parts.push('进行中');
  } else if (condition.questStatus === 'completed') {
    parts.push('已完成');
  }
  if (condition.questStage !== undefined) {
    const stageNumber = condition.questStage;
    const def = quests[questId];
    if (!Number.isInteger(stageNumber) || stageNumber < 0) {
      parts.push(`阶段序号 ${String(stageNumber)}（无效）`);
      invalidStage = true;
    } else if (!def) {
      parts.push(`阶段 ${stageNumber + 1}`);
    } else if (stageNumber >= def.stages.length) {
      parts.push(`阶段 ${stageNumber + 1}（越界，共 ${def.stages.length} 阶段）`);
      invalidStage = true;
    } else {
      const objective = def.stages[stageNumber]?.objective ?? '';
      parts.push(`阶段 ${stageNumber + 1}${objective ? `：${objective}` : ''}`);
    }
  }
  if (parts.length === 0) {
    parts.push('任意状态');
  }
  return { detail: parts.join(' · '), invalidStage };
}

interface FlowBuildContext {
  index: QuestFlowIndex;
  diagnostics: QuestFlowDiagnostic[];
  quests: Record<string, QuestDef>;
}

function addDialogueCondition(
  context: FlowBuildContext,
  dialogueId: string,
  nodeId: string,
  condition: DialogueCondition | undefined,
  slot: string,
): void {
  if (!condition) {
    return;
  }
  if (condition.questId) {
    const questId = condition.questId;
    const entry = getEntry(context.index, questId);
    const exists = Boolean(context.quests[questId]);
    const { detail, invalidStage } = describeQuestCondition(condition, questId, context.quests);
    entry.dialogues.push({
      dialogueId,
      nodeId,
      kind: 'condition',
      detail: `${slot}：${detail}`,
      ...(condition.questStage !== undefined ? { questStage: condition.questStage } : {}),
      ...(condition.questStatus ? { questStatus: condition.questStatus } : {}),
    });
    if (!exists) {
      context.diagnostics.push({
        severity: 'error',
        questId,
        source: 'dialogue',
        message: `对话「${dialogueId}」节点「${nodeId}」${slot}引用了不存在的任务：${questId}`,
      });
    } else if (invalidStage) {
      const stageCount = context.quests[questId]?.stages.length ?? 0;
      const stageNumber = condition.questStage;
      const reason =
        typeof stageNumber === 'number' && stageNumber >= 0
          ? `阶段 ${stageNumber + 1} 超出任务「${questId}」的阶段范围（共 ${stageCount} 阶段）`
          : `阶段序号 ${String(stageNumber)} 无效`;
      context.diagnostics.push({
        severity: 'warning',
        questId,
        source: 'dialogue',
        message: `对话「${dialogueId}」节点「${nodeId}」${slot}：${reason}`,
      });
    }
  }
  if (Array.isArray(condition.anyOf)) {
    condition.anyOf.forEach((child, index) => {
      addDialogueCondition(
        context,
        dialogueId,
        nodeId,
        child,
        `${slot}·任一条件 ${index + 1}`,
      );
    });
  }
}

function addDialogueEffects(
  context: FlowBuildContext,
  dialogueId: string,
  nodeId: string,
  effects: GameEffect[] | undefined,
  slot: string,
): void {
  for (const effect of effects ?? []) {
    if (!isQuestEffect(effect) || !effect.questId) {
      continue;
    }
    const kind = effectKind(effect);
    if (!kind) {
      continue;
    }
    const questId = effect.questId;
    const entry = getEntry(context.index, questId);
    entry.dialogues.push({
      dialogueId,
      nodeId,
      kind,
      detail: `${slot}：${QUEST_LINK_LABELS[kind]}`,
    });
    if (!context.quests[questId]) {
      context.diagnostics.push({
        severity: 'error',
        questId,
        source: 'dialogue',
        message: `对话「${dialogueId}」节点「${nodeId}」${slot}的 ${effect.type} 引用了不存在的任务：${questId}`,
      });
    }
  }
}

function addAchievementQuestConditions(
  context: FlowBuildContext,
  achievement: AchievementDef,
  condition: AchievementCondition | undefined,
  reported: Set<string>,
): void {
  if (!condition) {
    return;
  }
  if (condition.type === 'all' || condition.type === 'any') {
    for (const child of condition.conditions) {
      addAchievementQuestConditions(context, achievement, child, reported);
    }
    return;
  }
  if (condition.type !== 'quest' || !condition.questId) {
    return;
  }
  const questId = condition.questId;
  const entry = getEntry(context.index, questId);
  if (!entry.achievements.some((item) => item.id === achievement.id)) {
    entry.achievements.push({ id: achievement.id, title: achievement.title });
  }
  if (!context.quests[questId] && !reported.has(questId)) {
    reported.add(questId);
    context.diagnostics.push({
      severity: 'error',
      questId,
      source: 'achievement',
      message: `成就「${achievement.title || achievement.id}」引用了不存在的任务：${questId}`,
    });
  }
}

function addEncounterLinks(
  context: FlowBuildContext,
  encounters: Record<string, EncounterDef> | undefined,
): void {
  for (const [key, encounter] of Object.entries(encounters ?? {})) {
    const encounterId = encounter.id || key;
    for (const effect of encounter.victoryEffects ?? []) {
      if (!isQuestEffect(effect) || !effect.questId) {
        continue;
      }
      const kind = effectKind(effect);
      if (!kind) {
        continue;
      }
      const questId = effect.questId;
      const entry = getEntry(context.index, questId);
      entry.encounters.push({
        encounterId,
        kind,
        detail: `战斗胜利效果：${QUEST_LINK_LABELS[kind]}`,
        ...(encounter.boss ? { boss: true } : {}),
      });
      if (!context.quests[questId]) {
        context.diagnostics.push({
          severity: 'error',
          questId,
          source: 'encounter',
          message: `遭遇「${encounterId}」胜利效果引用了不存在的任务：${questId}`,
        });
      }
    }
  }
}

function addCutsceneLinks(
  context: FlowBuildContext,
  cutscenes: Record<string, CutsceneDef> | undefined,
): void {
  for (const [key, cutscene] of Object.entries(cutscenes ?? {})) {
    if (!cutscene || typeof cutscene !== 'object') {
      continue;
    }
    const cutsceneId = typeof cutscene.id === 'string' && cutscene.id.trim()
      ? cutscene.id.trim()
      : key;
    const steps = Array.isArray(cutscene.steps) ? cutscene.steps : [];
    steps.forEach((step, stepIndex) => {
      if (!step || typeof step !== 'object') {
        return;
      }
      const effects = Array.isArray(step.effects) ? step.effects : [];
      for (const effect of effects) {
        if (!isQuestEffect(effect) || !effect.questId) {
          continue;
        }
        const kind = effectKind(effect);
        if (!kind) {
          continue;
        }
        const questId = effect.questId;
        const entry = getEntry(context.index, questId);
        entry.cutscenes.push({
          cutsceneId,
          stepIndex,
          kind,
          detail: `步骤 ${stepIndex + 1}：${QUEST_LINK_LABELS[kind]}`,
        });
        if (!context.quests[questId]) {
          context.diagnostics.push({
            severity: 'error',
            questId,
            source: 'cutscene',
            message: `演出「${cutsceneId}」步骤 ${stepIndex + 1} 的 ${effect.type} 引用了不存在的任务：${questId}`,
          });
        }
      }
    });
  }
}

function addCompanionLinks(
  context: FlowBuildContext,
  companions: Record<string, CompanionDef> | undefined,
): void {
  for (const [key, companion] of Object.entries(companions ?? {})) {
    if (!companion.unlockQuestId) {
      continue;
    }
    const companionId = companion.id || key;
    const questId = companion.unlockQuestId;
    const entry = getEntry(context.index, questId);
    entry.companions.push({
      companionId,
      name: companion.name || companionId,
      kind: 'unlock',
      detail: `伙伴解锁条件：完成任务后加入${companion.unlockHint ? `（${companion.unlockHint}）` : ''}`,
    });
    if (!context.quests[questId]) {
      context.diagnostics.push({
        severity: 'error',
        questId,
        source: 'companion',
        message: `伙伴「${companion.name || companionId}」的解锁任务不存在：${questId}`,
      });
    }
  }
}

function addInitialLinks(
  context: FlowBuildContext,
  initialQuests: string[] | undefined,
  mainQuestId: string | undefined,
): void {
  const seenInitial = new Set<string>();
  for (const raw of initialQuests ?? []) {
    const questId = typeof raw === 'string' ? raw.trim() : '';
    if (!questId) {
      context.diagnostics.push({
        severity: 'warning',
        source: 'initial',
        message: '初始任务列表包含无效条目，已忽略',
      });
      continue;
    }
    if (seenInitial.has(questId)) {
      continue;
    }
    seenInitial.add(questId);
    getEntry(context.index, questId).initial.push({
      source: 'initial',
      kind: 'initial',
      detail: '新游戏初始自动接取（initial.quests）',
    });
    if (!context.quests[questId]) {
      context.diagnostics.push({
        severity: 'error',
        questId,
        source: 'initial',
        message: `初始任务不存在：${questId}`,
      });
    }
  }
  const mainId = typeof mainQuestId === 'string' ? mainQuestId.trim() : '';
  if (mainId) {
    getEntry(context.index, mainId).initial.push({
      source: 'mainQuest',
      kind: 'main',
      detail: '规则主任务（rules.mainQuestId，用于存档摘要与进度展示）',
    });
    if (!context.quests[mainId]) {
      context.diagnostics.push({
        severity: 'error',
        questId: mainId,
        source: 'rules',
        message: `主任务不存在：${mainId}`,
      });
    }
  }
}

function addPerQuestDiagnostics(context: FlowBuildContext): void {
  for (const [questId, quest] of Object.entries(context.quests)) {
    const links = context.index[questId];
    if (!links) {
      continue;
    }
    const title = quest.title || questId;
    const titleLabel = `任务「${title}」（${questId}）`;
    const stageCount = Array.isArray(quest.stages) ? quest.stages.length : 0;
    const cutscenes = links.cutscenes ?? [];
    const dialogueStart = links.dialogues.filter((link) => link.kind === 'start').length;
    const encounterStart = links.encounters.filter((link) => link.kind === 'start').length;
    const cutsceneStart = cutscenes.filter((link) => link.kind === 'start').length;
    const hasInitialStart = links.initial.some((link) => link.kind === 'initial');
    const advanceCount =
      links.dialogues.filter((link) => link.kind === 'advance').length +
      links.encounters.filter((link) => link.kind === 'advance').length +
      cutscenes.filter((link) => link.kind === 'advance').length;
    const completeCount =
      links.dialogues.filter((link) => link.kind === 'complete').length +
      links.encounters.filter((link) => link.kind === 'complete').length +
      cutscenes.filter((link) => link.kind === 'complete').length;

    if (dialogueStart + encounterStart + cutsceneStart + (hasInitialStart ? 1 : 0) === 0) {
      context.diagnostics.push({
        severity: 'warning',
        questId,
        source: 'quest',
        message: `${titleLabel}没有开始来源（initial.quests、对话、遭遇或演出的 startQuest）`,
      });
    }
    if (completeCount === 0 && advanceCount < stageCount) {
      context.diagnostics.push({
        severity: 'warning',
        questId,
        source: 'quest',
        message: `${titleLabel}没有完成触发：需要 completeQuest，或 ${stageCount} 次 advanceQuest 推进全部阶段`,
      });
    }
    if (advanceCount > 0 && advanceCount !== stageCount) {
      context.diagnostics.push({
        severity: 'warning',
        questId,
        source: 'quest',
        message: `${titleLabel}共有 ${advanceCount} 处 advanceQuest 触发，与 ${stageCount} 个阶段不匹配${completeCount > 0 ? '（另有 completeQuest 可直接完成）' : ''}`,
      });
    }
    const requirementStages = quest.stages
      .map((stage, index) => (stage.requirement ? index + 1 : undefined))
      .filter((value): value is number => value !== undefined);
    if (requirementStages.length > 0) {
      context.diagnostics.push({
        severity: 'info',
        questId,
        source: 'quest',
        message: `${titleLabel}的阶段 ${requirementStages.join('、')} 条件仅用于 HUD 进度显示，运行时不会自动推进或完成任务；请确保有对话、遭遇或演出的 advanceQuest/completeQuest 触发`,
      });
    }
  }
}

/** 汇总任务在对话、成就、遭遇、演出、伙伴、初始配置与规则中的引用，并生成流程诊断 */
export function buildQuestFlowReport(
  quests: Record<string, QuestDef>,
  dialogues: Record<string, DialogueDef>,
  achievements: AchievementDef[],
  sources: QuestFlowSources = {},
  cutscenes?: Record<string, CutsceneDef>,
): QuestFlowReport {
  const context: FlowBuildContext = {
    index: {},
    diagnostics: [],
    quests,
  };
  for (const questId of Object.keys(quests)) {
    context.index[questId] = emptyLinks();
  }
  for (const [dialogueId, dialogue] of Object.entries(dialogues)) {
    for (const [nodeId, node] of Object.entries(dialogue.nodes)) {
      addDialogueCondition(context, dialogueId, nodeId, node.condition, '节点条件');
      addDialogueEffects(context, dialogueId, nodeId, node.effects, '节点效果');
      (node.choices ?? []).forEach((choice, choiceIndex) => {
        addDialogueCondition(
          context,
          dialogueId,
          nodeId,
          choice.condition,
          `选项 ${choiceIndex + 1} 条件`,
        );
        addDialogueEffects(
          context,
          dialogueId,
          nodeId,
          choice.effects,
          `选项 ${choiceIndex + 1} 效果`,
        );
      });
    }
  }
  for (const achievement of achievements) {
    addAchievementQuestConditions(context, achievement, achievement.condition, new Set());
  }
  addEncounterLinks(context, sources.encounters);
  addCutsceneLinks(context, {
    ...(sources.cutscenes ?? {}),
    ...(cutscenes ?? {}),
  });
  addCompanionLinks(context, sources.companions);
  addInitialLinks(context, sources.initialQuests, sources.mainQuestId);
  addPerQuestDiagnostics(context);
  return { index: context.index, diagnostics: context.diagnostics };
}

/**
 * 兼容接口：仅返回引用索引。
 * 旧调用 `buildQuestFlowIndex(quests, dialogues, achievements, sources)` 无需传入 cutscenes；
 * 也可通过第 5 个参数或 `sources.cutscenes` 提供剧情演出表。
 */
export function buildQuestFlowIndex(
  quests: Record<string, QuestDef>,
  dialogues: Record<string, DialogueDef>,
  achievements: AchievementDef[],
  sources: QuestFlowSources = {},
  cutscenes?: Record<string, CutsceneDef>,
): QuestFlowIndex {
  return buildQuestFlowReport(quests, dialogues, achievements, sources, cutscenes).index;
}

export function getQuestReferenceImpact(
  questId: string,
  flow: QuestFlowIndex,
): QuestReferenceImpact {
  const links = flow[questId];
  if (!links) {
    return {
      dialogues: [],
      achievements: [],
      encounters: [],
      cutscenes: [],
      companions: [],
      initial: [],
      total: 0,
    };
  }
  const cutscenes = links.cutscenes ?? [];
  return {
    dialogues: links.dialogues,
    achievements: links.achievements,
    encounters: links.encounters,
    cutscenes,
    companions: links.companions,
    initial: links.initial,
    total:
      links.dialogues.length +
      links.achievements.length +
      links.encounters.length +
      cutscenes.length +
      links.companions.length +
      links.initial.length,
  };
}

/** 生成用于确认弹窗/影响提示的引用位置摘要 */
export function formatQuestReferenceImpact(
  impact: QuestReferenceImpact,
  limit = 4,
): string {
  if (impact.total === 0) {
    return '未被对话、成就、遭遇、演出、伙伴或初始配置引用。';
  }
  const clip = (items: string[]): string => {
    if (items.length <= limit) {
      return items.join('、');
    }
    return `${items.slice(0, limit).join('、')} 等 ${items.length} 处`;
  };
  const lines: string[] = [];
  if (impact.dialogues.length > 0) {
    lines.push(
      `对话：${clip(impact.dialogues.map((link) => `${link.dialogueId}/${link.nodeId}（${link.detail}）`))}`,
    );
  }
  if (impact.achievements.length > 0) {
    lines.push(`成就：${clip(impact.achievements.map((item) => item.title || item.id))}`);
  }
  if (impact.encounters.length > 0) {
    lines.push(
      `遭遇：${clip(impact.encounters.map((link) => `${link.encounterId}（${link.detail}）`))}`,
    );
  }
  if (impact.cutscenes.length > 0) {
    lines.push(
      `演出：${clip(
        impact.cutscenes.map(
          (link) => `${link.cutsceneId}（步骤 ${link.stepIndex + 1}，${QUEST_LINK_LABELS[link.kind]}）`,
        ),
      )}`,
    );
  }
  if (impact.companions.length > 0) {
    lines.push(
      `伙伴：${clip(impact.companions.map((link) => `${link.name}（${link.detail}）`))}`,
    );
  }
  if (impact.initial.length > 0) {
    lines.push(
      `初始/规则：${clip(impact.initial.map((link) => link.detail))}`,
    );
  }
  return lines.join('\n');
}

export interface FlowReferenceIssue {
  severity: 'error' | 'warning';
  message: string;
  questId?: string;
}

/**
 * 基于当前任务集合检查 flow 引用：
 * - 内容指向不存在的任务（改名/删除后残留）为 error；
 * - 对话条件中的 questStage 超出当前阶段数为 warning。
 */
export function collectFlowReferenceIssues(
  quests: Record<string, QuestDef>,
  flow: QuestFlowIndex,
): FlowReferenceIssue[] {
  const issues: FlowReferenceIssue[] = [];
  for (const [questId, links] of Object.entries(flow)) {
    const cutscenes = links.cutscenes ?? [];
    const referenced =
      links.dialogues.length +
      links.achievements.length +
      links.encounters.length +
      cutscenes.length +
      links.companions.length +
      links.initial.length;
    if (!quests[questId]) {
      if (referenced > 0) {
        const sources: string[] = [];
        if (links.dialogues.length > 0) {
          const dialoguePlaces = [
            ...new Set(links.dialogues.map((link) => `${link.dialogueId}/${link.nodeId}`)),
          ];
          sources.push(`对话 ${dialoguePlaces.slice(0, 3).join('、')}`);
        }
        if (links.achievements.length > 0) {
          sources.push(`成就 ${links.achievements.map((item) => item.title || item.id).join('、')}`);
        }
        if (links.encounters.length > 0) {
          sources.push(
            `遭遇 ${[...new Set(links.encounters.map((link) => link.encounterId))].join('、')}`,
          );
        }
        if (cutscenes.length > 0) {
          sources.push(`演出 ${[...new Set(cutscenes.map((link) => link.cutsceneId))].join('、')}`);
        }
        if (links.companions.length > 0) {
          sources.push(`伙伴 ${links.companions.map((link) => link.name).join('、')}`);
        }
        if (links.initial.length > 0) {
          sources.push(
            links.initial.some((link) => link.kind === 'main') ? 'rules.mainQuestId' : 'initial.quests',
          );
        }
        issues.push({
          severity: 'error',
          questId,
          message: `内容引用了不存在的任务「${questId}」（${sources.join('；')}）`,
        });
      }
      continue;
    }
    const stageCount = quests[questId]?.stages.length ?? 0;
    for (const link of links.dialogues) {
      if (link.questStage === undefined) {
        continue;
      }
      const stage = link.questStage;
      if (!Number.isInteger(stage) || stage < 0 || stage >= stageCount) {
        const reason =
          Number.isInteger(stage) && stage >= 0
            ? `阶段 ${stage + 1} 越界（共 ${stageCount} 阶段）`
            : `阶段序号 ${String(stage)} 无效`;
        issues.push({
          severity: 'warning',
          questId,
          message: `对话「${link.dialogueId}」节点「${link.nodeId}」条件引用任务「${questId}」：${reason}`,
        });
      }
    }
  }
  return issues;
}
