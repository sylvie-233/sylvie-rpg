import type {
  AchievementCondition,
  AchievementDef,
  CutsceneDef,
  CutsceneTriggerDef,
  DialogueDef,
  DialogueNodeDef,
  EncounterDef,
  MapMeta,
  RpgContentPack,
} from '@sylvie/types';

import {
  achievementHref,
  cutsceneHref,
  dialogueHref,
  itemHref,
  mapHref,
  mapObjectHref,
  questHref,
  shopHref,
} from './editor-links';
import type { EditorLinks } from './editor-links';
import { describeTrigger, isRecord } from './cutscene-model';
import type {
  CutsceneIssue,
  CutsceneReferences,
  ReferenceOption,
} from './cutscene-model';
import type { MapChestSource } from './content-snapshot';

/* ------------------------------------------------------------------ */
/* 类型                                                                 */
/* ------------------------------------------------------------------ */

export type FlagSourceKind =
  | 'dialogue'
  | 'cutscene'
  | 'encounter'
  | 'puzzle'
  | 'initial'
  | 'quest'
  | 'map-chest'
  | 'system';

export interface FlagSource {
  kind: FlagSourceKind;
  kindLabel: string;
  /** 可读的位置说明，如 对话「村长」节点 first_3 */
  label: string;
  detail?: string;
  /** 该来源写入的值 */
  value: boolean;
  editor?: 'dialogue' | 'cutscene' | 'map' | 'quest';
  href?: string;
  path?: string;
  /** 演出步骤序号（0 起，仅 cutscene 来源） */
  stepIndex?: number;
}

export type FlagSourceIndex = Record<string, FlagSource[]>;

export type CutsceneUsageKind =
  | 'dialogue-node'
  | 'dialogue-choice'
  | 'cutscene-step'
  | 'encounter-victory';

export interface CutsceneUsage {
  kind: CutsceneUsageKind;
  kindLabel: string;
  label: string;
  detail?: string;
  dialogueId?: string;
  nodeId?: string;
  /** 选项下标（0 起，仅 dialogue-choice） */
  choiceIndex?: number;
  choiceLabel?: string;
  sourceCutsceneId?: string;
  stepIndex?: number;
  encounterId?: string;
  path: string;
  editor?: 'dialogue' | 'cutscene';
  href?: string;
}

export type CutsceneUsageIndex = Record<string, CutsceneUsage[]>;

export interface AchievementInfo {
  id: string;
  title?: string;
  conditionSummary: string;
  /** 成就条件中涉及的旗帜（按出现顺序去重） */
  flags: string[];
  href?: string;
}

export type AchievementInfoIndex = Record<string, AchievementInfo>;

export interface TriggerProvenanceIssue {
  severity: 'error' | 'warning';
  message: string;
  path?: string;
}

export interface TriggerDependencyFlag {
  flag: string;
  sources: FlagSource[];
}

export interface TriggerAchievementProvenance {
  id: string;
  title?: string;
  exists: boolean;
  conditionSummary?: string;
  dependencyFlags: TriggerDependencyFlag[];
  href?: string;
}

export interface TriggerMapProvenance {
  id: string;
  name?: string;
  exists: boolean;
  href?: string;
}

export interface TriggerProvenance {
  index: number;
  trigger: CutsceneTriggerDef;
  label: string;
  type: CutsceneTriggerDef['type'];
  status: 'ok' | 'warning' | 'error' | 'manual';
  summary: string;
  sources: FlagSource[];
  achievement?: TriggerAchievementProvenance;
  map?: TriggerMapProvenance;
  issues: TriggerProvenanceIssue[];
}

export type TriggerProvenanceIndex = Record<string, TriggerProvenance[]>;

export interface TriggerProvenanceContext {
  flagSources: FlagSourceIndex;
  achievementInfo: AchievementInfoIndex;
  maps: readonly ReferenceOption[];
  links: EditorLinks;
}

export interface CutsceneReferenceIndex {
  usages: CutsceneUsageIndex;
  flagSources: FlagSourceIndex;
  achievementInfo: AchievementInfoIndex;
  triggerProvenance: TriggerProvenanceIndex;
  issues: CutsceneIssue[];
}

export interface CutsceneArtifactEntry {
  /** 用于 issue/效果路径的键名 */
  pathKey: string;
  def: CutsceneDef;
}

export interface BuildReferenceIndexOptions {
  content: RpgContentPack;
  cutscenes: Record<string, CutsceneDef>;
  links: EditorLinks;
  mapChests?: readonly MapChestSource[];
}

export type EffectReferenceKind =
  | 'flag'
  | 'item'
  | 'quest'
  | 'map'
  | 'cutscene'
  | 'character'
  | 'encounter'
  | 'shop'
  | 'puzzle';

export const EFFECT_REFERENCE_KIND_ORDER: readonly EffectReferenceKind[] = [
  'flag',
  'item',
  'quest',
  'map',
  'cutscene',
  'character',
  'encounter',
  'shop',
  'puzzle',
];

const EFFECT_REFERENCE_KIND_LABELS: Record<EffectReferenceKind, string> = {
  flag: '旗帜',
  item: '物品',
  quest: '任务',
  map: '地图',
  cutscene: '演出',
  character: '角色',
  encounter: '遭遇',
  shop: '商店',
  puzzle: '机关',
};

export interface CutsceneEffectReference {
  kind: EffectReferenceKind;
  kindLabel: string;
  id: string;
  label: string;
  detail?: string;
  /** 出现该引用的步骤下标（0 起，升序去重） */
  stepIndexes: number[];
  editor?: 'data' | 'quest' | 'map' | 'cutscene';
  href?: string;
}

export interface CutsceneOtherEffect {
  type: string;
  label: string;
  count: number;
  stepIndexes: number[];
}

export interface CutsceneEffectSummary {
  entries: CutsceneEffectReference[];
  otherEffects: CutsceneOtherEffect[];
  totalEffects: number;
  stepsWithEffects: number;
}

export interface EffectSummaryOptions {
  references: CutsceneReferences;
  links: EditorLinks;
}

/* ------------------------------------------------------------------ */
/* 通用辅助                                                             */
/* ------------------------------------------------------------------ */

function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function excerpt(value: string, max = 48): string {
  const compact = value.replace(/\s+/g, ' ').trim();
  return compact.length > max ? `${compact.slice(0, max)}…` : compact;
}

function setRecordEntry<T>(
  target: Record<string, T>,
  key: string,
  value: T,
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

function eachEffect(
  effects: unknown,
  visit: (effect: Record<string, unknown>, index: number) => void,
): void {
  if (!Array.isArray(effects)) {
    return;
  }
  effects.forEach((effect, index) => {
    if (isRecord(effect)) {
      visit(effect, index);
    }
  });
}

function collectEffectSetFlags(
  effects: unknown,
): { flag: string; value: boolean }[] {
  const flags: { flag: string; value: boolean }[] = [];
  eachEffect(effects, (effect) => {
    if (effect.type === 'setFlag') {
      const flag = trimmed(effect.flag);
      if (flag) {
        flags.push({
          flag,
          value: typeof effect.value === 'boolean' ? effect.value : true,
        });
      }
    }
  });
  return flags;
}

function normalizeCutsceneEntries(
  cutscenes: Record<string, CutsceneDef>,
): CutsceneArtifactEntry[] {
  return Object.entries(cutscenes).map(([key, def]) => ({
    pathKey: key.trim() || '(未命名)',
    def,
  }));
}

export function listCutsceneEntries(
  cutscenes: readonly CutsceneDef[],
): CutsceneArtifactEntry[] {
  return cutscenes.map((def, index) => ({
    pathKey: def.id?.trim() || `(未命名 ${index + 1})`,
    def,
  }));
}

export function dedupeCutsceneIssues(
  issues: readonly CutsceneIssue[],
): CutsceneIssue[] {
  const seen = new Set<string>();
  const result: CutsceneIssue[] = [];
  for (const issue of issues) {
    const key = `${issue.severity}|${issue.path ?? ''}|${issue.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(issue);
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* 对话与演出步骤遍历                                                   */
/* ------------------------------------------------------------------ */

interface DialogueEffectContext {
  dialogueId: string;
  dialogue: DialogueDef;
  nodeId: string;
  node: DialogueNodeDef;
  nodeLabel: string;
  nodeExcerpt: string;
  effect: Record<string, unknown>;
  effectIndex: number;
  path: string;
  choiceIndex?: number;
  choiceLabel?: string;
  displayLabel: string;
  slotLabel: string;
}

function walkDialogueEffects(
  dialogues: Record<string, DialogueDef>,
  visit: (context: DialogueEffectContext) => void,
): void {
  for (const [dialogueId, dialogue] of Object.entries(dialogues)) {
    if (!isRecord(dialogue)) {
      continue;
    }
    const nodes = dialogue.nodes;
    if (!isRecord(nodes)) {
      continue;
    }
    for (const [nodeId, node] of Object.entries(nodes)) {
      if (!isRecord(node)) {
        continue;
      }
      const speaker =
        trimmed(node.speaker) ||
        trimmed(dialogue.speaker) ||
        trimmed(dialogue.id) ||
        dialogueId;
      const nodeLabel = `对话「${speaker}」节点 ${nodeId}`;
      const nodeExcerpt =
        typeof node.text === 'string' ? excerpt(node.text) : '';
      const basePath = `dialogues.${dialogueId}.nodes.${nodeId}`;
      eachEffect(node.effects, (effect, effectIndex) => {
        visit({
          dialogueId,
          dialogue,
          nodeId,
          node,
          nodeLabel,
          nodeExcerpt,
          effect,
          effectIndex,
          path: `${basePath}.effects[${effectIndex}]`,
          displayLabel: nodeLabel,
          slotLabel: '节点效果',
        });
      });
      if (Array.isArray(node.choices)) {
        node.choices.forEach((choice, choiceIndex) => {
          if (!isRecord(choice)) {
            return;
          }
          const choiceText = trimmed(choice.label);
          const choiceLabel = `${nodeLabel} 选项 #${choiceIndex + 1}${
            choiceText ? `「${excerpt(choiceText, 20)}」` : ''
          }`;
          eachEffect(choice.effects, (effect, effectIndex) => {
            visit({
              dialogueId,
              dialogue,
              nodeId,
              node,
              nodeLabel,
              nodeExcerpt,
              effect,
              effectIndex,
              path: `${basePath}.choices[${choiceIndex}].effects[${effectIndex}]`,
              choiceIndex,
              choiceLabel: choiceText || undefined,
              displayLabel: choiceLabel,
              slotLabel: '选项效果',
            });
          });
        });
      }
    }
  }
}

interface CutsceneStepEffectContext {
  pathKey: string;
  def: CutsceneDef;
  cutsceneId: string;
  title: string;
  stepIndex: number;
  effectIndex: number;
  effect: Record<string, unknown>;
  path: string;
  label: string;
  href?: string;
}

function walkCutsceneStepEffects(
  entries: readonly CutsceneArtifactEntry[],
  links: EditorLinks,
  visit: (context: CutsceneStepEffectContext) => void,
): void {
  for (const { pathKey, def } of entries) {
    if (!isRecord(def)) {
      continue;
    }
    const id = trimmed(def.id);
    const title = trimmed(def.title) || id || '未命名';
    const href = id ? cutsceneHref(links, id) : undefined;
    const steps = Array.isArray(def.steps) ? def.steps : [];
    steps.forEach((step, stepIndex) => {
      if (!isRecord(step)) {
        return;
      }
      const stepRecord = step as unknown as Record<string, unknown>;
      eachEffect(stepRecord.effects, (effect, effectIndex) => {
        visit({
          pathKey,
          def,
          cutsceneId: id,
          title,
          stepIndex,
          effectIndex,
          effect,
          path: `cutscenes.${pathKey}.steps[${stepIndex}].effects[${effectIndex}]`,
          label: `演出「${title}」第 ${stepIndex + 1} 步`,
          ...(href ? { href } : {}),
        });
      });
    });
  }
}

/* ------------------------------------------------------------------ */
/* playCutscene 引用索引                                                */
/* ------------------------------------------------------------------ */

const USAGE_KIND_ORDER: Record<CutsceneUsageKind, number> = {
  'dialogue-node': 0,
  'dialogue-choice': 1,
  'cutscene-step': 2,
  'encounter-victory': 3,
};

function sortUsages(list: CutsceneUsage[]): CutsceneUsage[] {
  return [...list].sort((left, right) => {
    const kindDiff = USAGE_KIND_ORDER[left.kind] - USAGE_KIND_ORDER[right.kind];
    if (kindDiff !== 0) {
      return kindDiff;
    }
    return (
      left.label.localeCompare(right.label, 'zh-CN') ||
      left.path.localeCompare(right.path)
    );
  });
}

function usageIndexFromMap(
  map: Map<string, CutsceneUsage[]>,
): CutsceneUsageIndex {
  const result: CutsceneUsageIndex = {};
  for (const [targetId, list] of map) {
    if (list.length > 0) {
      setRecordEntry(result, targetId, sortUsages(list));
    }
  }
  return result;
}

function buildDialogueUsageMap(
  dialogues: Record<string, DialogueDef>,
  links: EditorLinks,
): Map<string, CutsceneUsage[]> {
  const map = new Map<string, CutsceneUsage[]>();
  const push = (targetId: string, usage: CutsceneUsage): void => {
    const bucket = map.get(targetId) ?? [];
    bucket.push(usage);
    map.set(targetId, bucket);
  };
  walkDialogueEffects(dialogues, (context) => {
    if (context.effect.type !== 'playCutscene') {
      return;
    }
    const targetId = trimmed(context.effect.cutsceneId);
    if (!targetId) {
      return;
    }
    const isChoice = context.choiceIndex !== undefined;
    push(targetId, {
      kind: isChoice ? 'dialogue-choice' : 'dialogue-node',
      kindLabel: isChoice ? '对话选项' : '对话节点',
      label: context.displayLabel,
      detail:
        context.slotLabel +
        ` #${context.effectIndex + 1}` +
        (context.nodeExcerpt ? ` · ${context.nodeExcerpt}` : ''),
      dialogueId: context.dialogueId,
      nodeId: context.nodeId,
      ...(context.choiceIndex !== undefined
        ? { choiceIndex: context.choiceIndex }
        : {}),
      ...(context.choiceLabel ? { choiceLabel: context.choiceLabel } : {}),
      path: context.path,
      editor: 'dialogue',
      href: dialogueHref(links, context.dialogueId, context.nodeId),
    });
  });
  return map;
}

function buildEncounterUsageMap(
  encounters: Record<string, EncounterDef>,
): Map<string, CutsceneUsage[]> {
  const map = new Map<string, CutsceneUsage[]>();
  for (const [key, encounter] of Object.entries(encounters)) {
    if (!isRecord(encounter)) {
      continue;
    }
    const id = trimmed(encounter.id) || key;
    const effects = encounter.victoryEffects;
    eachEffect(effects, (effect, effectIndex) => {
      if (effect.type !== 'playCutscene') {
        return;
      }
      const targetId = trimmed(effect.cutsceneId);
      if (!targetId) {
        return;
      }
      const bucket = map.get(targetId) ?? [];
      bucket.push({
        kind: 'encounter-victory',
        kindLabel: '遭遇胜利',
        label: `遭遇「${id}」胜利效果`,
        detail:
          (encounter.boss === true ? 'BOSS ' : '') +
          `胜利后播放 · 效果 #${effectIndex + 1}`,
        encounterId: id,
        path: `encounters.${key}.victoryEffects[${effectIndex}]`,
      });
      map.set(targetId, bucket);
    });
  }
  return map;
}

function buildStepUsageMap(
  entries: readonly CutsceneArtifactEntry[],
  links: EditorLinks,
): Map<string, CutsceneUsage[]> {
  const map = new Map<string, CutsceneUsage[]>();
  walkCutsceneStepEffects(entries, links, (context) => {
    if (context.effect.type !== 'playCutscene') {
      return;
    }
    const targetId = trimmed(context.effect.cutsceneId);
    if (!targetId) {
      return;
    }
    const bucket = map.get(targetId) ?? [];
    bucket.push({
      kind: 'cutscene-step',
      kindLabel: '演出步骤',
      label: context.label,
      detail: `进入步骤效果 playCutscene（效果 #${context.effectIndex + 1}）`,
      ...(context.cutsceneId ? { sourceCutsceneId: context.cutsceneId } : {}),
      stepIndex: context.stepIndex,
      path: context.path,
      editor: 'cutscene',
      ...(context.href ? { href: context.href } : {}),
    });
    map.set(targetId, bucket);
  });
  return map;
}

/** 汇总所有 playCutscene 引用：对话节点/选项、其它演出步骤与遭遇胜利效果 */
export function buildCutsceneUsageIndex(
  content: RpgContentPack,
  entries: readonly CutsceneArtifactEntry[],
  links: EditorLinks,
): CutsceneUsageIndex {
  const merged = new Map<string, CutsceneUsage[]>();
  const addMap = (source: Map<string, CutsceneUsage[]>): void => {
    for (const [targetId, list] of source) {
      const bucket = merged.get(targetId) ?? [];
      bucket.push(...list);
      merged.set(targetId, bucket);
    }
  };
  addMap(buildDialogueUsageMap(content.dialogues, links));
  addMap(buildEncounterUsageMap(content.encounters));
  addMap(buildStepUsageMap(entries, links));
  return usageIndexFromMap(merged);
}

/* ------------------------------------------------------------------ */
/* 旗帜生产来源                                                         */
/* ------------------------------------------------------------------ */

const FLAG_SOURCE_KIND_ORDER: Record<FlagSourceKind, number> = {
  initial: 0,
  dialogue: 1,
  cutscene: 2,
  encounter: 3,
  puzzle: 4,
  quest: 5,
  'map-chest': 6,
  system: 7,
};

function flagSourceDedupeKey(source: FlagSource): string {
  return [
    source.kind,
    source.kindLabel,
    source.label,
    source.value ? 'true' : 'false',
    source.href ?? '',
  ].join('|');
}

function addFlagSource(
  map: Map<string, FlagSource[]>,
  flag: string,
  source: FlagSource,
): void {
  const key = flag.trim();
  if (!key) {
    return;
  }
  const bucket = map.get(key) ?? [];
  const dedupe = flagSourceDedupeKey(source);
  if (!bucket.some((existing) => flagSourceDedupeKey(existing) === dedupe)) {
    bucket.push(source);
  }
  map.set(key, bucket);
}

function sortFlagSources(list: FlagSource[]): FlagSource[] {
  return [...list].sort((left, right) => {
    const kindDiff =
      FLAG_SOURCE_KIND_ORDER[left.kind] - FLAG_SOURCE_KIND_ORDER[right.kind];
    if (kindDiff !== 0) {
      return kindDiff;
    }
    return (
      left.label.localeCompare(right.label, 'zh-CN') ||
      (left.path ?? '').localeCompare(right.path ?? '')
    );
  });
}

function flagSourceIndexFromMap(
  map: Map<string, FlagSource[]>,
): FlagSourceIndex {
  const result: FlagSourceIndex = {};
  for (const flag of [...map.keys()].sort((left, right) => left.localeCompare(right))) {
    const list = map.get(flag) ?? [];
    if (list.length > 0) {
      setRecordEntry(result, flag, sortFlagSources(list));
    }
  }
  return result;
}

function addDialogueFlagSources(
  map: Map<string, FlagSource[]>,
  dialogues: Record<string, DialogueDef>,
  links: EditorLinks,
): void {
  walkDialogueEffects(dialogues, (context) => {
    const href = dialogueHref(links, context.dialogueId, context.nodeId);
    const base = {
      kind: 'dialogue' as const,
      kindLabel: '对话',
      label: context.displayLabel,
      editor: 'dialogue' as const,
      href,
      path: context.path,
    };
    if (context.effect.type === 'setFlag') {
      const flag = trimmed(context.effect.flag);
      const value =
        typeof context.effect.value === 'boolean' ? context.effect.value : true;
      if (flag) {
        addFlagSource(map, flag, {
          ...base,
          detail: `${context.slotLabel} setFlag = ${value ? 'true' : 'false'}`,
          value,
        });
      }
    } else if (context.effect.type === 'joinParty') {
      const memberId = trimmed(context.effect.memberId);
      if (memberId) {
        addFlagSource(map, `joined_${memberId}`, {
          ...base,
          detail: `${context.slotLabel} joinParty（自动写入 joined_${memberId}）`,
          value: true,
        });
      }
    }
  });
}

function addEncounterFlagSources(
  map: Map<string, FlagSource[]>,
  encounters: Record<string, EncounterDef>,
): void {
  for (const [key, encounter] of Object.entries(encounters)) {
    if (!isRecord(encounter)) {
      continue;
    }
    const id = trimmed(encounter.id) || key;
    const victoryFlag = trimmed(encounter.victoryFlag);
    const setFlags: { flag: string; value: boolean; effectIndex: number }[] = [];
    eachEffect(encounter.victoryEffects, (effect, effectIndex) => {
      if (effect.type !== 'setFlag') {
        return;
      }
      const flag = trimmed(effect.flag);
      if (flag) {
        setFlags.push({
          flag,
          value: typeof effect.value === 'boolean' ? effect.value : true,
          effectIndex,
        });
      }
    });
    const matched = victoryFlag
      ? setFlags.find((entry) => entry.flag === victoryFlag && entry.value)
      : undefined;
    if (victoryFlag) {
      addFlagSource(map, victoryFlag, {
        kind: 'encounter',
        kindLabel: '遭遇',
        label: `遭遇「${id}」胜利旗帜${matched ? ' / 效果' : ''}`,
        detail:
          (encounter.boss === true ? 'BOSS ' : '') +
          (matched ? '战斗胜利后写入' : '战斗胜利后写入 victoryFlag'),
        value: true,
        path: `encounters.${key}.victoryFlag`,
      });
    }
    for (const entry of setFlags) {
      if (victoryFlag && entry.flag === victoryFlag && matched) {
        continue;
      }
      addFlagSource(map, entry.flag, {
        kind: 'encounter',
        kindLabel: '遭遇',
        label: `遭遇「${id}」胜利效果`,
        detail: `胜利后执行 setFlag = ${entry.value ? 'true' : 'false'}`,
        value: entry.value,
        path: `encounters.${key}.victoryEffects[${entry.effectIndex}]`,
      });
    }
  }
}

function addCutsceneStepFlagSources(
  map: Map<string, FlagSource[]>,
  entries: readonly CutsceneArtifactEntry[],
  links: EditorLinks,
): void {
  walkCutsceneStepEffects(entries, links, (context) => {
    const base = {
      kind: 'cutscene' as const,
      kindLabel: '演出步骤',
      label: context.label,
      editor: 'cutscene' as const,
      ...(context.href ? { href: context.href } : {}),
      path: context.path,
      stepIndex: context.stepIndex,
    };
    if (context.effect.type === 'setFlag') {
      const flag = trimmed(context.effect.flag);
      const value =
        typeof context.effect.value === 'boolean' ? context.effect.value : true;
      if (flag) {
        addFlagSource(map, flag, {
          ...base,
          detail: `进入步骤效果 setFlag = ${value ? 'true' : 'false'}`,
          value,
        });
      }
    } else if (context.effect.type === 'joinParty') {
      const memberId = trimmed(context.effect.memberId);
      if (memberId) {
        addFlagSource(map, `joined_${memberId}`, {
          ...base,
          detail: `进入步骤效果 joinParty（自动写入 joined_${memberId}）`,
          value: true,
        });
      }
    }
  });
}

/** 仅构建演出步骤 effects 产生的旗帜来源，供客户端合并本地编辑状态 */
export function buildCutsceneStepFlagSources(
  entries: readonly CutsceneArtifactEntry[],
  links: EditorLinks,
): FlagSourceIndex {
  const map = new Map<string, FlagSource[]>();
  addCutsceneStepFlagSources(map, entries, links);
  return flagSourceIndexFromMap(map);
}

export interface BuildFlagSourcesOptions {
  content: RpgContentPack;
  entries: readonly CutsceneArtifactEntry[];
  links: EditorLinks;
  mapChests?: readonly MapChestSource[];
}

/**
 * 汇总旗帜在所有内容中的生产来源：
 * 初始状态、对话效果、演出步骤效果、遭遇胜利、机关 solvedFlag、
 * 任务完成（quest_completed:*）、地图宝箱（chest:*）与二周目规则（new_game_plus）。
 * 条件引用（任务阶段/成就条件/配方解锁等）不计入生产来源。
 */
export function buildFlagSources(
  options: BuildFlagSourcesOptions,
): FlagSourceIndex {
  const map = new Map<string, FlagSource[]>();
  const { content, entries, links, mapChests = [] } = options;

  for (const [flag, value] of Object.entries(content.initial?.flags ?? {})) {
    const key = flag.trim();
    if (!key) {
      continue;
    }
    addFlagSource(map, key, {
      kind: 'initial',
      kindLabel: '初始状态',
      label: `初始状态 flags.${key}`,
      detail: `新游戏初始值 = ${value ? 'true' : 'false'}`,
      value: Boolean(value),
      path: `initial.flags.${key}`,
    });
  }

  addDialogueFlagSources(map, content.dialogues, links);
  addCutsceneStepFlagSources(map, entries, links);
  addEncounterFlagSources(map, content.encounters);

  for (const [key, puzzle] of Object.entries(content.puzzles ?? {})) {
    if (!isRecord(puzzle)) {
      continue;
    }
    const solvedFlag = trimmed(puzzle.solvedFlag);
    if (!solvedFlag) {
      continue;
    }
    addFlagSource(map, solvedFlag, {
      kind: 'puzzle',
      kindLabel: '机关',
      label: `机关「${trimmed(puzzle.name) || trimmed(puzzle.id) || key}」完成`,
      detail: '全部开关开启后写入',
      value: true,
      path: `puzzles.${key}.solvedFlag`,
    });
  }

  for (const [key, quest] of Object.entries(content.quests ?? {})) {
    if (!isRecord(quest)) {
      continue;
    }
    const questId = key.trim();
    if (!questId) {
      continue;
    }
    addFlagSource(map, `quest_completed:${questId}`, {
      kind: 'quest',
      kindLabel: '任务',
      label: `任务「${trimmed(quest.title) || trimmed(quest.id) || questId}」完成`,
      detail: '完成任务时自动写入',
      value: true,
      editor: 'quest',
      href: questHref(links, questId),
      path: `quests.${questId}`,
    });
  }

  if (content.rules?.newGamePlus) {
    addFlagSource(map, 'new_game_plus', {
      kind: 'system',
      kindLabel: '规则',
      label: '二周目继承（rules.newGamePlus）',
      detail: '二周目开始时自动写入',
      value: true,
      path: 'rules.newGamePlus',
    });
  }

  for (const chest of mapChests) {
    const objectName = chest.objectName.trim();
    if (!objectName) {
      continue;
    }
    const itemName = chest.itemId
      ? trimmed(content.items[chest.itemId]?.name) || chest.itemId
      : '';
    addFlagSource(map, `chest:${objectName}`, {
      kind: 'map-chest',
      kindLabel: '地图宝箱',
      label: `地图「${chest.mapName || chest.mapId}」宝箱 ${objectName}`,
      detail: chest.itemId
        ? `打开获得「${itemName}」×${chest.count ?? 1}`
        : '打开宝箱后写入',
      value: true,
      editor: 'map',
      href: mapObjectHref(links, chest.mapId, objectName),
      path: `maps.${chest.mapId}.objects.${objectName}`,
    });
  }

  return flagSourceIndexFromMap(map);
}

/* ------------------------------------------------------------------ */
/* 成就信息与条件摘要                                                   */
/* ------------------------------------------------------------------ */

export function describeAchievementCondition(
  condition: AchievementCondition | undefined,
  depth = 0,
): string {
  if (!condition || typeof condition !== 'object' || depth > 24) {
    return '无效条件';
  }
  switch (condition.type) {
    case 'flag':
      return `旗帜 ${trimmed(condition.flag) || '?'}${
        condition.value === false ? ' = false' : ''
      }`;
    case 'kill':
      return `击败 ${trimmed(condition.enemyId) || '?'} ×${condition.count}`;
    case 'item':
      return `持有 ${trimmed(condition.itemId) || '?'} ×${condition.count}`;
    case 'quest':
      return `任务 ${trimmed(condition.questId) || '?'}${
        condition.status === 'completed'
          ? ' 已完成'
          : condition.status === 'active'
            ? ' 进行中'
            : ''
      }`;
    case 'all':
    case 'any': {
      const children = Array.isArray(condition.conditions)
        ? condition.conditions.map((child) =>
            describeAchievementCondition(child, depth + 1),
          )
        : [];
      if (children.length === 0) {
        return condition.type === 'all' ? '同时满足（空）' : '任一满足（空）';
      }
      return `${condition.type === 'all' ? '同时满足' : '任一满足'}：${children.join(
        condition.type === 'all' ? ' 且 ' : ' 或 ',
      )}`;
    }
    case 'custom':
      return `自定义条件 ${trimmed(condition.key) || '?'}`;
    default:
      return '未知条件';
  }
}

function collectAchievementConditionFlags(
  condition: AchievementCondition | undefined,
  flags: Set<string>,
  depth = 0,
): void {
  if (!condition || typeof condition !== 'object' || depth > 24) {
    return;
  }
  switch (condition.type) {
    case 'flag': {
      const flag = trimmed(condition.flag);
      if (flag) {
        flags.add(flag);
      }
      break;
    }
    case 'all':
    case 'any':
      if (Array.isArray(condition.conditions)) {
        for (const child of condition.conditions) {
          collectAchievementConditionFlags(child, flags, depth + 1);
        }
      }
      break;
    default:
      break;
  }
}

/** 构建成就条件摘要与条件旗帜，供触发来源分析与客户端 bootstrap 使用 */
export function buildAchievementInfoIndex(
  achievements: readonly AchievementDef[],
  links: EditorLinks,
): AchievementInfoIndex {
  const result: AchievementInfoIndex = {};
  for (const achievement of achievements) {
    if (!isRecord(achievement)) {
      continue;
    }
    const id = trimmed(achievement.id);
    if (!id) {
      continue;
    }
    const flags = new Set<string>();
    collectAchievementConditionFlags(achievement.condition, flags);
    const info: AchievementInfo = {
      id,
      ...(trimmed(achievement.title) ? { title: trimmed(achievement.title) } : {}),
      conditionSummary: describeAchievementCondition(achievement.condition),
      flags: [...flags],
      href: achievementHref(links, id),
    };
    setRecordEntry(result, id, info);
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* 触发器来源分析                                                       */
/* ------------------------------------------------------------------ */

function provenanceBasePath(
  def: CutsceneDef,
  cutsceneKey?: string,
): string {
  const key = cutsceneKey?.trim() || def.id?.trim() || '(未命名)';
  return `cutscenes.${key}`;
}

export function buildTriggerProvenance(
  def: CutsceneDef,
  context: TriggerProvenanceContext,
  options: { cutsceneKey?: string } = {},
): TriggerProvenance[] {
  const triggers = Array.isArray(def.triggers) ? def.triggers : [];
  const base = provenanceBasePath(def, options.cutsceneKey);
  return triggers.map((trigger, index) => {
    const triggerPath = `${base}.triggers[${index}]`;
    const label = describeTrigger(trigger);
    const issues: TriggerProvenanceIssue[] = [];
    const sources: FlagSource[] = [];
    const type = trigger.type;

    switch (type) {
      case 'manual':
        return {
          index,
          trigger,
          label,
          type,
          status: 'manual',
          summary: '手动触发，仅通过 playCutscene / 调试钩子播放',
          sources,
          issues,
        } satisfies TriggerProvenance;
      case 'flag': {
        const flag = trimmed(trigger.flag);
        const hasValueError =
          trigger.value !== undefined && typeof trigger.value !== 'boolean';
        if (!flag) {
          issues.push({
            severity: 'error',
            path: `${triggerPath}.flag`,
            message: '旗帜触发器缺少 flag',
          });
        }
        if (hasValueError) {
          issues.push({
            severity: 'error',
            path: `${triggerPath}.value`,
            message: '旗帜触发器的 value 必须是布尔值',
          });
        }
        const expected = trigger.value === false ? false : true;
        if (flag) {
          const list = context.flagSources[flag] ?? [];
          sources.push(...list);
          if (list.length === 0) {
            issues.push({
              severity: 'warning',
              path: `${triggerPath}.flag`,
              message: `旗帜触发器未找到设置来源：${flag}（对话 / 演出步骤 / 遭遇 / 机关 / 宝箱 / 初始状态均未设置）`,
            });
          } else if (!list.some((source) => source.value === expected)) {
            issues.push({
              severity: 'warning',
              path: `${triggerPath}.flag`,
              message: `旗帜触发器「${flag}」的设置来源均不会写入期望值 ${
                expected ? 'true' : 'false'
              }`,
            });
          }
        }
        const hasError = issues.some((issue) => issue.severity === 'error');
        const hasWarning = issues.some((issue) => issue.severity === 'warning');
        let summary = `找到 ${sources.length} 处设置来源`;
        if (hasError) {
          summary = '触发器配置有误';
        } else if (hasWarning) {
          summary = issues[0]?.message ?? '设置来源有警告';
        }
        return {
          index,
          trigger,
          label,
          type,
          status: hasError ? 'error' : hasWarning ? 'warning' : 'ok',
          summary,
          sources,
          issues,
        } satisfies TriggerProvenance;
      }
      case 'achievement': {
        const id = trimmed(trigger.achievementId);
        if (!id) {
          issues.push({
            severity: 'error',
            path: `${triggerPath}.achievementId`,
            message: '成就触发器缺少 achievementId',
          });
          return {
            index,
            trigger,
            label,
            type,
            status: 'error',
            summary: '缺少成就 ID',
            sources,
            achievement: {
              id: '',
              exists: false,
              dependencyFlags: [],
            },
            issues,
          } satisfies TriggerProvenance;
        }
        const info = context.achievementInfo[id];
        if (!info) {
          issues.push({
            severity: 'error',
            path: `${triggerPath}.achievementId`,
            message: `成就触发器引用了不存在的成就：${id}`,
          });
          return {
            index,
            trigger,
            label,
            type,
            status: 'error',
            summary: '成就不存在',
            sources,
            achievement: {
              id,
              exists: false,
              dependencyFlags: [],
            },
            issues,
          } satisfies TriggerProvenance;
        }
        const dependencyFlags = info.flags.map((flag) => ({
          flag,
          sources: context.flagSources[flag] ?? [],
        }));
        return {
          index,
          trigger,
          label,
          type,
          status: 'ok',
          summary: `成就存在：${info.title ?? id}`,
          sources,
          achievement: {
            id,
            ...(info.title ? { title: info.title } : {}),
            exists: true,
            conditionSummary: info.conditionSummary,
            dependencyFlags,
            href: info.href ?? achievementHref(context.links, id),
          },
          issues,
        } satisfies TriggerProvenance;
      }
      case 'enter-map': {
        const id = trimmed(trigger.mapId);
        if (!id) {
          issues.push({
            severity: 'error',
            path: `${triggerPath}.mapId`,
            message: '地图触发器缺少 mapId',
          });
          return {
            index,
            trigger,
            label,
            type,
            status: 'error',
            summary: '缺少地图 ID',
            sources,
            map: { id: '', exists: false },
            issues,
          } satisfies TriggerProvenance;
        }
        const map = context.maps.find((option) => option.id === id);
        if (!map) {
          issues.push({
            severity: 'error',
            path: `${triggerPath}.mapId`,
            message: `地图触发器引用了不存在的地图：${id}`,
          });
          return {
            index,
            trigger,
            label,
            type,
            status: 'error',
            summary: '地图不存在',
            sources,
            map: { id, exists: false },
            issues,
          } satisfies TriggerProvenance;
        }
        return {
          index,
          trigger,
          label,
          type,
          status: 'ok',
          summary: `地图存在：${map.name}`,
          sources,
          map: {
            id,
            name: map.name,
            exists: true,
            href: mapHref(context.links, id),
          },
          issues,
        } satisfies TriggerProvenance;
      }
      default: {
        issues.push({
          severity: 'error',
          path: `${triggerPath}.type`,
          message: '未知的剧情演出触发器类型',
        });
        return {
          index,
          trigger,
          label: '未知触发器',
          type,
          status: 'error',
          summary: '未知触发器类型',
          sources,
          issues,
        } satisfies TriggerProvenance;
      }
    }
  });
}

export function collectTriggerProvenanceIssues(
  provenance: readonly TriggerProvenance[],
): CutsceneIssue[] {
  const issues: CutsceneIssue[] = [];
  for (const item of provenance) {
    for (const issue of item.issues) {
      issues.push({
        severity: issue.severity,
        message: issue.message,
        ...(issue.path ? { path: issue.path } : {}),
      });
    }
  }
  return issues;
}

/* ------------------------------------------------------------------ */
/* 引用与来源总索引                                                     */
/* ------------------------------------------------------------------ */

function mapOptionsFromContent(
  maps: Record<string, MapMeta>,
): ReferenceOption[] {
  return Object.values(maps)
    .map((map) => ({ id: map.id, name: map.name || map.id }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

export function buildUnresolvedUsageIssues(
  usages: CutsceneUsageIndex,
  knownCutsceneIds: Iterable<string>,
): CutsceneIssue[] {
  const known = new Set<string>();
  for (const id of knownCutsceneIds) {
    const trimmedId = id.trim();
    if (trimmedId) {
      known.add(trimmedId);
    }
  }
  const issues: CutsceneIssue[] = [];
  for (const [targetId, list] of Object.entries(usages)) {
    if (known.has(targetId)) {
      continue;
    }
    for (const usage of list) {
      issues.push({
        severity: 'warning',
        path: usage.path,
        message: `playCutscene 引用了不存在的剧情演出：${targetId}`,
      });
    }
  }
  return dedupeCutsceneIssues(issues);
}

export function buildCutsceneReferenceIndex(
  options: BuildReferenceIndexOptions,
): CutsceneReferenceIndex {
  const entries = normalizeCutsceneEntries(options.cutscenes);
  const usages = buildCutsceneUsageIndex(options.content, entries, options.links);
  const flagSources = buildFlagSources({
    content: options.content,
    entries,
    links: options.links,
    mapChests: options.mapChests ?? [],
  });
  const achievementInfo = buildAchievementInfoIndex(
    options.content.achievements,
    options.links,
  );
  const maps = mapOptionsFromContent(options.content.maps);
  const context: TriggerProvenanceContext = {
    flagSources,
    achievementInfo,
    maps,
    links: options.links,
  };

  const triggerProvenance: TriggerProvenanceIndex = {};
  const issues: CutsceneIssue[] = [];
  const knownIds = new Set<string>();
  for (const [key, def] of Object.entries(options.cutscenes)) {
    if (!isRecord(def)) {
      continue;
    }
    const id = trimmed(def.id) || key.trim();
    if (id) {
      knownIds.add(id);
    }
    if (key.trim()) {
      knownIds.add(key.trim());
    }
    const provenance = buildTriggerProvenance(def, context, {
      cutsceneKey: key.trim() || id || '(未命名)',
    });
    setRecordEntry(triggerProvenance, key.trim() || id || '(未命名)', provenance);
    issues.push(...collectTriggerProvenanceIssues(provenance));
  }
  issues.push(...buildUnresolvedUsageIssues(usages, knownIds));

  return {
    usages,
    flagSources,
    achievementInfo,
    triggerProvenance,
    issues: dedupeCutsceneIssues(issues),
  };
}

/* ------------------------------------------------------------------ */
/* 本地编辑状态合并                                                     */
/* ------------------------------------------------------------------ */

export function buildCutsceneOptions(
  cutscenes: readonly CutsceneDef[],
): ReferenceOption[] {
  const options = new Map<string, ReferenceOption>();
  for (const def of cutscenes) {
    const id = trimmed(def.id);
    if (!id) {
      continue;
    }
    const name = trimmed(def.title) || id;
    if (!options.has(id)) {
      options.set(id, { id, name });
    }
  }
  return [...options.values()].sort((left, right) =>
    left.id.localeCompare(right.id),
  );
}

/** 用本地编辑中的演出步骤来源替换服务端旧来源，保留其它内容来源 */
export function mergeLocalCutsceneFlagSources(
  base: FlagSourceIndex,
  cutscenes: readonly CutsceneDef[],
  links: EditorLinks,
): FlagSourceIndex {
  const merged = new Map<string, FlagSource[]>();
  for (const [flag, list] of Object.entries(base)) {
    const filtered = list.filter((source) => source.kind !== 'cutscene');
    if (filtered.length > 0) {
      merged.set(flag, [...filtered]);
    }
  }
  const local = buildCutsceneStepFlagSources(
    listCutsceneEntries(cutscenes),
    links,
  );
  for (const [flag, list] of Object.entries(local)) {
    const bucket = merged.get(flag) ?? [];
    for (const source of list) {
      const dedupe = flagSourceDedupeKey(source);
      if (!bucket.some((existing) => flagSourceDedupeKey(existing) === dedupe)) {
        bucket.push(source);
      }
    }
    merged.set(flag, bucket);
  }
  return flagSourceIndexFromMap(merged);
}

/** 用本地编辑中的演出步骤引用替换服务端旧引用（保持对话/遭遇引用） */
export function mergeLocalCutsceneUsages(
  base: CutsceneUsageIndex,
  cutscenes: readonly CutsceneDef[],
  links: EditorLinks,
): CutsceneUsageIndex {
  const merged = new Map<string, CutsceneUsage[]>();
  for (const [targetId, list] of Object.entries(base)) {
    const filtered = list.filter((usage) => usage.kind !== 'cutscene-step');
    if (filtered.length > 0) {
      merged.set(targetId, [...filtered]);
    }
  }
  const local = buildStepUsageMap(listCutsceneEntries(cutscenes), links);
  for (const [targetId, list] of local) {
    const bucket = merged.get(targetId) ?? [];
    bucket.push(...list);
    merged.set(targetId, bucket);
  }
  return usageIndexFromMap(merged);
}

export function augmentCutsceneReferences(
  references: CutsceneReferences,
  cutscenes: readonly CutsceneDef[],
): CutsceneReferences {
  const flags = new Set(references.flags);
  for (const def of cutscenes) {
    const steps = Array.isArray(def.steps) ? def.steps : [];
    for (const step of steps) {
      if (!isRecord(step)) {
        continue;
      }
      const record = step as unknown as Record<string, unknown>;
      for (const entry of collectEffectSetFlags(record.effects)) {
        flags.add(entry.flag);
      }
      eachEffect(record.effects, (effect) => {
        if (effect.type === 'joinParty') {
          const memberId = trimmed(effect.memberId);
          if (memberId) {
            flags.add(`joined_${memberId}`);
          }
        }
      });
    }
  }
  return {
    ...references,
    flags: [...flags].sort((left, right) => left.localeCompare(right)),
    cutscenes: buildCutsceneOptions(cutscenes),
  };
}

/* ------------------------------------------------------------------ */
/* 步骤 effects 引用摘要                                                */
/* ------------------------------------------------------------------ */

const OTHER_EFFECT_LABELS: Record<string, string> = {
  giveGold: '给予金币',
  takeGold: '扣除金币',
  healParty: '全队回复',
  rest: '旅店休息',
  notify: '提示消息',
  ending: '触发结局',
  startMiniGame: '开启小游戏',
  openCustomScreen: '打开自定义界面',
};

function optionName(
  options: readonly ReferenceOption[] | undefined,
  id: string,
): string {
  return options?.find((option) => option.id === id)?.name ?? id;
}

function formatNamed(
  options: readonly ReferenceOption[] | undefined,
  id: string,
): string {
  const name = optionName(options, id);
  return name && name !== id ? `${name}（${id}）` : id;
}

interface EffectAggregate {
  kind: EffectReferenceKind;
  id: string;
  label: string;
  details: string[];
  steps: Set<number>;
  editor?: 'data' | 'quest' | 'map' | 'cutscene';
  href?: string;
}

/**
 * 汇总当前演出步骤 effects 引用的物品 / 任务 / 地图 / 演出 / 旗帜等，
 * 按类型聚合去重并附带步骤序号与编辑器深链。
 */
export function summarizeCutsceneEffects(
  def: CutsceneDef | undefined,
  options: EffectSummaryOptions,
): CutsceneEffectSummary {
  const { references, links } = options;
  const aggregates = new Map<string, EffectAggregate>();
  const otherMap = new Map<
    string,
    { type: string; label: string; count: number; steps: Set<number> }
  >();
  let totalEffects = 0;
  const stepsWithEffects = new Set<number>();

  const addReference = (
    kind: EffectReferenceKind,
    id: string,
    stepIndex: number,
    data: {
      label?: string;
      detail: string;
      editor?: EffectAggregate['editor'];
      href?: string;
    },
  ): void => {
    if (!id) {
      return;
    }
    const key = `${kind}:${id}`;
    const existing = aggregates.get(key);
    if (existing) {
      if (!existing.details.includes(data.detail)) {
        existing.details.push(data.detail);
      }
      existing.steps.add(stepIndex);
      return;
    }
    aggregates.set(key, {
      kind,
      id,
      label: data.label ?? id,
      details: [data.detail],
      steps: new Set([stepIndex]),
      ...(data.editor ? { editor: data.editor } : {}),
      ...(data.href ? { href: data.href } : {}),
    });
  };

  const addOther = (type: string, stepIndex: number): void => {
    const existing = otherMap.get(type);
    if (existing) {
      existing.count += 1;
      existing.steps.add(stepIndex);
      return;
    }
    otherMap.set(type, {
      type,
      label: OTHER_EFFECT_LABELS[type] ?? type,
      count: 1,
      steps: new Set([stepIndex]),
    });
  };

  const steps = Array.isArray(def?.steps) ? def.steps : [];
  steps.forEach((step, stepIndex) => {
    if (!isRecord(step)) {
      return;
    }
    const record = step as unknown as Record<string, unknown>;
    let stepEffectCount = 0;
    eachEffect(record.effects, (effect) => {
      stepEffectCount += 1;
      totalEffects += 1;
      const type = trimmed(effect.type);
      switch (type) {
        case 'giveItem':
        case 'takeItem': {
          const itemId = trimmed(effect.itemId);
          const count = finiteNumber(effect.count) ?? 0;
          addReference('item', itemId, stepIndex, {
            label: formatNamed(references.items, itemId),
            detail: `${type === 'giveItem' ? '给予' : '收取'} ×${count}`,
            editor: 'data',
            href: itemHref(links, itemId),
          });
          break;
        }
        case 'setFlag': {
          const flag = trimmed(effect.flag);
          const value =
            typeof effect.value === 'boolean' ? effect.value : true;
          addReference('flag', flag, stepIndex, {
            label: flag,
            detail: `= ${value ? 'true' : 'false'}`,
          });
          break;
        }
        case 'startQuest':
        case 'advanceQuest':
        case 'completeQuest': {
          const questId = trimmed(effect.questId);
          const action =
            type === 'startQuest'
              ? '开始任务'
              : type === 'advanceQuest'
                ? '推进任务'
                : '完成任务';
          addReference('quest', questId, stepIndex, {
            label: formatNamed(references.quests, questId),
            detail: action,
            editor: 'quest',
            href: questHref(links, questId),
          });
          break;
        }
        case 'warp': {
          const mapId = trimmed(effect.mapId);
          const spawn = trimmed(effect.spawn);
          addReference('map', mapId, stepIndex, {
            label: formatNamed(references.maps, mapId),
            detail: spawn ? `出生点 ${spawn}` : '切换地图',
            editor: 'map',
            href: mapHref(links, mapId),
          });
          break;
        }
        case 'playCutscene': {
          const cutsceneId = trimmed(effect.cutsceneId);
          addReference('cutscene', cutsceneId, stepIndex, {
            label: formatNamed(references.cutscenes, cutsceneId),
            detail: '播放剧情演出',
            editor: 'cutscene',
            href: cutsceneHref(links, cutsceneId),
          });
          break;
        }
        case 'startMiniGame':
          addOther('startMiniGame', stepIndex);
          break;
        case 'openCustomScreen':
          addOther('openCustomScreen', stepIndex);
          break;
        case 'joinParty':
        case 'affinity': {
          const memberId = trimmed(effect.memberId);
          const detail =
            type === 'joinParty'
              ? '加入队伍'
              : `羁绊 ${(() => {
                  const amount = finiteNumber(effect.amount) ?? 0;
                  return amount >= 0 ? `+${amount}` : String(amount);
                })()}`;
          addReference('character', memberId, stepIndex, {
            label: formatNamed(references.characters, memberId),
            detail,
          });
          break;
        }
        case 'startBattle': {
          const encounterId = trimmed(effect.encounterId);
          addReference('encounter', encounterId, stepIndex, {
            label: formatNamed(references.encounters, encounterId),
            detail: '进入战斗',
          });
          break;
        }
        case 'openShop': {
          const shopId = trimmed(effect.shopId);
          addReference('shop', shopId, stepIndex, {
            label: formatNamed(references.shops, shopId),
            detail: '打开商店',
            editor: 'data',
            href: shopHref(links, shopId),
          });
          break;
        }
        case 'puzzleSwitch': {
          const puzzleId = trimmed(effect.puzzleId);
          const switchId = trimmed(effect.switchId);
          const puzzleName = optionName(references.puzzles, puzzleId);
          addReference('puzzle', `${puzzleId}:${switchId}`, stepIndex, {
            label: `机关「${puzzleName}」/ 开关 ${switchId || '?'}`,
            detail: `切换开关 ${switchId || '?'}`,
          });
          break;
        }
        default:
          if (type) {
            addOther(type, stepIndex);
          }
          break;
      }
    });
    if (stepEffectCount > 0) {
      stepsWithEffects.add(stepIndex);
    }
  });

  const kindOrder = new Map(
    EFFECT_REFERENCE_KIND_ORDER.map((kind, index) => [kind, index]),
  );
  const entries: CutsceneEffectReference[] = [...aggregates.values()]
    .map((aggregate) => ({
      kind: aggregate.kind,
      kindLabel: EFFECT_REFERENCE_KIND_LABELS[aggregate.kind],
      id: aggregate.id,
      label: aggregate.label,
      ...(aggregate.details.length > 0
        ? { detail: aggregate.details.join(' / ') }
        : {}),
      stepIndexes: [...aggregate.steps].sort((left, right) => left - right),
      ...(aggregate.editor ? { editor: aggregate.editor } : {}),
      ...(aggregate.href ? { href: aggregate.href } : {}),
    }))
    .sort((left, right) => {
      const kindDiff =
        (kindOrder.get(left.kind) ?? 0) - (kindOrder.get(right.kind) ?? 0);
      if (kindDiff !== 0) {
        return kindDiff;
      }
      return (
        left.label.localeCompare(right.label, 'zh-CN') ||
        left.id.localeCompare(right.id)
      );
    });

  const otherEffects: CutsceneOtherEffect[] = [...otherMap.values()]
    .map((entry) => ({
      type: entry.type,
      label: entry.label,
      count: entry.count,
      stepIndexes: [...entry.steps].sort((left, right) => left - right),
    }))
    .sort((left, right) => left.type.localeCompare(right.type));

  return {
    entries,
    otherEffects,
    totalEffects,
    stepsWithEffects: stepsWithEffects.size,
  };
}
