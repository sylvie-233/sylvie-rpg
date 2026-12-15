import { existsSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
  getFileVersion,
  readVersionedJson,
  VersionConflictError,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import {
  loadEditorContent,
  projectDataFile,
  resolveEditorProject,
} from '@sylvie/rpg-content-tools/editor-project';
import type { EditorProject } from '@sylvie/rpg-content-tools/editor-project';
import type {
  AchievementCondition,
  AchievementDef,
  EnemyDef,
  RpgContentPack,
  Stats,
} from '@sylvie/types';

import {
  buildAchievementProvenance,
  extractMapObjectSources,
  serializeAchievementProvenance,
} from './achievement-provenance';
import type {
  AchievementProvenanceData,
  AchievementProvenanceInput,
  MapObjectSource,
} from './achievement-provenance';
import {
  buildEnemyVictoryFlags,
  isRecord,
  normalizeAchievements,
  safeNormalizeAchievements,
  validateAchievements,
} from './achievement-model';
import type { AchievementReferences } from './achievement-model';
import type { AchievementSimState } from './achievement-simulator';

function resolveProject(project?: EditorProject): EditorProject {
  return project ?? resolveEditorProject();
}

function achievementsFile(project: EditorProject): string {
  return projectDataFile(project, 'achievements.json');
}

/** 按请求读取项目内容包（TS 基础包 + data/ 下 JSON 覆盖），用于引用与来源分析 */
async function loadProjectContent(project: EditorProject): Promise<RpgContentPack> {
  const { content } = await loadEditorContent(project);
  return content;
}

interface ReferenceOption {
  id: string;
  name: string;
}

export interface AchievementsState {
  achievements: AchievementDef[];
  version: string;
  issues: string[];
}

export interface AchievementEditorData extends AchievementsState {
  references: AchievementReferences;
  enemies: EnemyDef[];
  /** enemyId -> 击败该敌人的遭遇会写入的旗帜（victoryFlag / victoryEffects） */
  enemyVictoryFlags: Record<string, string[]>;
  /** 内容包初始状态，用于模拟器的「初始状态」预设 */
  initialSimState: AchievementSimState;
  /** 请求级来源/可达性索引，用于条件来源面板 */
  provenance: AchievementProvenanceData;
}

export type SaveAchievementsResult =
  | { ok: true; version: string }
  | { ok: false; conflict: false; issues: string[] }
  | { ok: false; conflict: true; issues: string[]; currentVersion: string };

function readIconNames(project: EditorProject): string[] {
  const iconsDir = path.join(project.uiAssetsDir, 'icons');
  if (!existsSync(iconsDir)) {
    return [];
  }
  return readdirSync(iconsDir)
    .filter((file) => file.toLowerCase().endsWith('.png'))
    .map((file) => file.replace(/\.png$/i, ''))
    .sort();
}

async function scanMapObjects(project: EditorProject): Promise<MapObjectSource[]> {
  const mapsDir = project.mapsDir;
  let files: string[];
  try {
    files = (await fs.readdir(mapsDir))
      .filter((fileName) => fileName.endsWith('.json'))
      .sort();
  } catch {
    return [];
  }
  const results = await Promise.all(
    files.map(async (fileName) => {
      const mapId = fileName.replace(/\.json$/i, '');
      try {
        const raw = JSON.parse(
          await fs.readFile(path.join(mapsDir, fileName), 'utf8'),
        ) as unknown;
        return extractMapObjectSources(raw, mapId);
      } catch {
        // 损坏地图由 validate:content 报告，这里跳过
        return [];
      }
    }),
  );
  return results.flat();
}

function buildProvenanceInput(
  content: RpgContentPack,
  achievements: AchievementDef[],
  mapObjects: MapObjectSource[],
): AchievementProvenanceInput {
  return {
    dialogues: content.dialogues,
    quests: content.quests,
    achievements,
    enemies: content.enemies,
    items: content.items,
    skills: content.skills,
    shops: content.shops,
    recipes: content.recipes,
    encounters: content.encounters,
    puzzles: content.puzzles,
    companions: content.companions,
    cutscenes: content.cutscenes ?? {},
    maps: content.maps,
    mapObjects,
    initial: content.initial,
    mainQuestId: content.rules.mainQuestId ?? null,
  };
}

function optionsFromRecord(
  raw: Record<string, unknown> | null,
  nameKeys: readonly string[],
): ReferenceOption[] | null {
  if (!raw) {
    return null;
  }
  const options: ReferenceOption[] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!isRecord(value)) {
      continue;
    }
    const id =
      typeof value.id === 'string' && value.id.trim()
        ? value.id.trim()
        : key.trim();
    if (!id) {
      continue;
    }
    let name = id;
    for (const nameKey of nameKeys) {
      const candidate = value[nameKey];
      if (typeof candidate === 'string' && candidate.trim()) {
        name = candidate.trim();
        break;
      }
    }
    options.push({ id, name });
  }
  return options.sort((left, right) => left.id.localeCompare(right.id));
}

function fallbackOptions(
  values: { id: string; name: string }[],
): ReferenceOption[] {
  return values
    .map(({ id, name }) => ({ id, name: name || id }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

function collectFlag(value: unknown, flags: Set<string>): void {
  if (typeof value === 'string' && value.trim()) {
    flags.add(value.trim());
  }
}

function addDialogueConditionFlags(
  condition: unknown,
  flags: Set<string>,
): void {
  if (!isRecord(condition)) {
    return;
  }
  collectFlag(condition.flag, flags);
  collectFlag(condition.notFlag, flags);
  if (Array.isArray(condition.anyOf)) {
    for (const child of condition.anyOf) {
      addDialogueConditionFlags(child, flags);
    }
  }
}

function addEffectFlags(effects: unknown, flags: Set<string>): void {
  if (!Array.isArray(effects)) {
    return;
  }
  for (const effect of effects) {
    if (isRecord(effect) && effect.type === 'setFlag') {
      collectFlag(effect.flag, flags);
    }
  }
}

function collectDialogueFlags(
  raw: Record<string, unknown> | null,
  flags: Set<string>,
): void {
  if (!raw) {
    return;
  }
  for (const dialogue of Object.values(raw)) {
    if (!isRecord(dialogue) || !isRecord(dialogue.nodes)) {
      continue;
    }
    for (const node of Object.values(dialogue.nodes)) {
      if (!isRecord(node)) {
        continue;
      }
      addDialogueConditionFlags(node.condition, flags);
      addEffectFlags(node.effects, flags);
      if (!Array.isArray(node.choices)) {
        continue;
      }
      for (const choice of node.choices) {
        if (!isRecord(choice)) {
          continue;
        }
        addDialogueConditionFlags(choice.condition, flags);
        addEffectFlags(choice.effects, flags);
      }
    }
  }
}

function collectQuestFlags(
  raw: Record<string, unknown> | null,
  flags: Set<string>,
): void {
  if (!raw) {
    return;
  }
  for (const quest of Object.values(raw)) {
    if (!isRecord(quest) || !Array.isArray(quest.stages)) {
      continue;
    }
    for (const stage of quest.stages) {
      if (!isRecord(stage) || !isRecord(stage.requirement)) {
        continue;
      }
      if (stage.requirement.type === 'flag') {
        collectFlag(stage.requirement.flag, flags);
      }
    }
  }
}

function collectAchievementFlags(
  condition: AchievementCondition,
  flags: Set<string>,
): void {
  if (!isRecord(condition)) {
    return;
  }
  switch (condition.type) {
    case 'flag':
      collectFlag(condition.flag, flags);
      return;
    case 'all':
    case 'any':
      for (const child of condition.conditions) {
        collectAchievementFlags(child, flags);
      }
      return;
    default:
      return;
  }
}

function collectStaticFlags(content: RpgContentPack): Set<string> {
  const flags = new Set<string>();
  for (const encounter of Object.values(content.encounters ?? {})) {
    collectFlag(encounter.victoryFlag, flags);
    for (const effect of encounter.victoryEffects ?? []) {
      if (effect.type === 'setFlag') {
        collectFlag(effect.flag, flags);
      }
    }
  }
  for (const puzzle of Object.values(content.puzzles ?? {})) {
    collectFlag(puzzle.solvedFlag, flags);
  }
  for (const companion of Object.values(content.companions ?? {})) {
    collectFlag(companion.unlockFlag, flags);
  }
  for (const recipe of Object.values(content.recipes ?? {})) {
    collectFlag(recipe.unlockFlag, flags);
  }
  for (const flag of Object.keys(content.initial.flags ?? {})) {
    collectFlag(flag, flags);
  }
  return flags;
}

function collectEditorFlags(
  content: RpgContentPack,
  achievements: AchievementDef[],
): string[] {
  const flags = collectStaticFlags(content);
  collectDialogueFlags(asRecord(content.dialogues), flags);
  collectQuestFlags(asRecord(content.quests), flags);
  for (const achievement of achievements) {
    collectAchievementFlags(achievement.condition, flags);
  }
  return [...flags].sort();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeStats(raw: unknown): Stats {
  const stats = isRecord(raw) ? raw : {};
  return {
    maxHp: finiteNumber(stats.maxHp),
    maxMp: finiteNumber(stats.maxMp),
    attack: finiteNumber(stats.attack),
    defense: finiteNumber(stats.defense),
    magic: finiteNumber(stats.magic),
    spirit: finiteNumber(stats.spirit),
    speed: finiteNumber(stats.speed),
    luck: finiteNumber(stats.luck),
  };
}

function normalizeElement(
  value: unknown,
): EnemyDef['element'] | undefined {
  return typeof value === 'string' && value.trim()
    ? (value.trim() as EnemyDef['element'])
    : undefined;
}

function normalizeActions(raw: unknown): EnemyDef['actions'] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const actions: EnemyDef['actions'] = [];
  for (const action of raw) {
    if (!isRecord(action) || typeof action.skillId !== 'string' || !action.skillId.trim()) {
      continue;
    }
    actions.push({
      skillId: action.skillId.trim(),
      weight: finiteNumber(action.weight, 1),
    });
  }
  return actions;
}

function normalizeDrops(raw: unknown): EnemyDef['drops'] {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const drops: NonNullable<EnemyDef['drops']> = [];
  for (const drop of raw) {
    if (!isRecord(drop) || typeof drop.itemId !== 'string' || !drop.itemId.trim()) {
      continue;
    }
    drops.push({
      itemId: drop.itemId.trim(),
      chance: finiteNumber(drop.chance),
    });
  }
  return drops;
}

function normalizePhases(raw: unknown): EnemyDef['phases'] {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const phases: NonNullable<EnemyDef['phases']> = [];
  raw.forEach((phase, index) => {
    if (!isRecord(phase)) {
      return;
    }
    const id =
      typeof phase.id === 'string' && phase.id.trim()
        ? phase.id.trim()
        : `phase_${index + 1}`;
    const weakness = normalizeElement(phase.weakness);
    const resist = normalizeElement(phase.resist);
    phases.push({
      id,
      ...(typeof phase.name === 'string' && phase.name.trim()
        ? { name: phase.name.trim() }
        : {}),
      ...(typeof phase.hpBelow === 'number' && Number.isFinite(phase.hpBelow)
        ? { hpBelow: phase.hpBelow }
        : {}),
      ...(typeof phase.message === 'string' ? { message: phase.message } : {}),
      ...(phase.actions !== undefined
        ? { actions: normalizeActions(phase.actions) }
        : {}),
      ...(weakness ? { weakness } : {}),
      ...(resist ? { resist } : {}),
    });
  });
  return phases;
}

function normalizeEnemy(raw: unknown, fallbackId: string): EnemyDef | null {
  if (!isRecord(raw)) {
    return null;
  }
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : fallbackId.trim();
  if (!id) {
    return null;
  }
  const name =
    typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id;
  const description = typeof raw.description === 'string' ? raw.description : '';
  const sprite =
    typeof raw.sprite === 'string' && raw.sprite.trim() ? raw.sprite.trim() : id;
  const weakness = normalizeElement(raw.weakness);
  const resist = normalizeElement(raw.resist);
  const drops = normalizeDrops(raw.drops);
  const phases = normalizePhases(raw.phases);
  return {
    id,
    name,
    description,
    sprite,
    stats: normalizeStats(raw.stats),
    element: normalizeElement(raw.element) ?? 'physical',
    ...(weakness ? { weakness } : {}),
    ...(resist ? { resist } : {}),
    exp: finiteNumber(raw.exp),
    gold: finiteNumber(raw.gold),
    actions: normalizeActions(raw.actions),
    ...(drops !== undefined ? { drops } : {}),
    ...(raw.boss === true ? { boss: true } : {}),
    ...(phases !== undefined ? { phases } : {}),
  };
}

function buildBestiary(content: RpgContentPack): EnemyDef[] {
  const enemies: EnemyDef[] = [];
  for (const [key, value] of Object.entries(content.enemies ?? {})) {
    const enemy = normalizeEnemy(value, key);
    if (enemy) {
      enemies.push(enemy);
    }
  }
  return enemies.sort((left, right) => left.id.localeCompare(right.id));
}

interface BuiltEditorContent {
  references: AchievementReferences;
  enemies: EnemyDef[];
}

function buildEditorContent(
  project: EditorProject,
  content: RpgContentPack,
  achievements: AchievementDef[],
  extraFlags: readonly string[] = [],
): BuiltEditorContent {
  const enemies = buildBestiary(content);
  const flags = [
    ...new Set([...collectEditorFlags(content, achievements), ...extraFlags]),
  ].sort();
  const references: AchievementReferences = {
    quests:
      optionsFromRecord(asRecord(content.quests), ['title', 'name']) ??
      fallbackOptions(
        Object.values(content.quests ?? {}).map(({ id, title }) => ({
          id,
          name: title,
        })),
      ),
    items:
      optionsFromRecord(asRecord(content.items), ['name']) ??
      fallbackOptions(
        Object.values(content.items ?? {}).map(({ id, name }) => ({ id, name })),
      ),
    enemies: fallbackOptions(enemies.map(({ id, name }) => ({ id, name }))),
    skills:
      optionsFromRecord(asRecord(content.skills), ['name']) ??
      fallbackOptions(
        Object.values(content.skills ?? {}).map(({ id, name }) => ({ id, name })),
      ),
    flags,
    icons: readIconNames(project),
  };
  return { references, enemies };
}

function buildInitialSimState(content: RpgContentPack): AchievementSimState {
  const items: Record<string, number> = {};
  for (const entry of content.initial?.inventory ?? []) {
    items[entry.itemId] = (items[entry.itemId] ?? 0) + entry.count;
  }
  const quests: Record<string, 'active' | 'completed' | undefined> = {};
  for (const questId of content.initial?.quests ?? []) {
    quests[questId] = 'active';
  }
  return {
    flags: { ...(content.initial?.flags ?? {}) },
    items,
    kills: {},
    quests,
    custom: {},
  };
}

export async function loadAchievementsState(
  projectArg?: EditorProject,
): Promise<AchievementsState> {
  const project = resolveProject(projectArg);
  const file = achievementsFile(project);
  let data: unknown;
  let version: string;
  if (existsSync(file)) {
    try {
      const loaded = await readVersionedJson<unknown>(file);
      data = loaded.data;
      version = loaded.version;
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error(`achievements.json 不是有效的 JSON：${error.message}`);
      }
      throw error;
    }
  } else {
    // 新建内容包可能只有 TS 内容包、尚未生成 achievements.json：回退到内容包基础成就，
    // 版本为 missing，首次保存时会原子写入 data/achievements.json。
    version = await getFileVersion(file);
    const content = await loadProjectContent(project);
    data = content.achievements;
  }
  if (!Array.isArray(data)) {
    throw new Error('achievements.json 必须是数组');
  }
  const { achievements, issues } = safeNormalizeAchievements(data);
  return { achievements, version, issues };
}

export async function loadAchievements(
  projectArg?: EditorProject,
): Promise<AchievementDef[]> {
  return (await loadAchievementsState(projectArg)).achievements;
}

export async function loadAchievementReferences(
  projectArg?: EditorProject,
): Promise<AchievementReferences> {
  const project = resolveProject(projectArg);
  const [content, state] = await Promise.all([
    loadProjectContent(project),
    loadAchievementsState(project).catch(() => null),
  ]);
  return buildEditorContent(
    project,
    content,
    state ? state.achievements : content.achievements,
  ).references;
}

export async function loadEnemyVictoryFlags(
  projectArg?: EditorProject,
): Promise<Record<string, string[]>> {
  const project = resolveProject(projectArg);
  const content = await loadProjectContent(project);
  return buildEnemyVictoryFlags(content.encounters ?? {});
}

export async function loadEditorData(
  projectArg?: EditorProject,
): Promise<AchievementEditorData> {
  const project = resolveProject(projectArg);
  const [state, content, mapObjects] = await Promise.all([
    loadAchievementsState(project),
    loadProjectContent(project),
    scanMapObjects(project),
  ]);
  const provenance = buildAchievementProvenance(
    buildProvenanceInput(content, state.achievements, mapObjects),
  );
  const { references, enemies } = buildEditorContent(
    project,
    content,
    state.achievements,
    [...provenance.flagSources.keys()],
  );
  return {
    ...state,
    references,
    enemies,
    enemyVictoryFlags: buildEnemyVictoryFlags(content.encounters ?? {}),
    initialSimState: buildInitialSimState(content),
    provenance: serializeAchievementProvenance(provenance),
  };
}

export async function saveAchievements(
  input: unknown,
  baseVersion: unknown,
  projectArg?: EditorProject,
): Promise<SaveAchievementsResult> {
  if (!Array.isArray(input)) {
    return { ok: false, conflict: false, issues: ['成就数据必须是数组'] };
  }
  if (typeof baseVersion !== 'string' || !baseVersion) {
    return {
      ok: false,
      conflict: false,
      issues: ['缺少版本标识 baseVersion，请刷新页面后重试'],
    };
  }
  const project = resolveProject(projectArg);
  const normalizedResult = safeNormalizeAchievements(input);
  const content = await loadProjectContent(project);
  const { references } = buildEditorContent(
    project,
    content,
    normalizedResult.achievements,
  );
  const validationIssues = validateAchievements(input, references);
  if (validationIssues.length > 0) {
    return { ok: false, conflict: false, issues: validationIssues };
  }
  if (normalizedResult.issues.length > 0) {
    return {
      ok: false,
      conflict: false,
      issues: normalizedResult.issues,
    };
  }
  const normalized = normalizeAchievements(input);
  try {
    const result = await writeJsonAtomic(achievementsFile(project), normalized, {
      expectedVersion: baseVersion,
    });
    return { ok: true, version: result.version };
  } catch (error) {
    if (error instanceof VersionConflictError) {
      return {
        ok: false,
        conflict: true,
        issues: [error.message],
        currentVersion: error.currentVersion,
      };
    }
    throw error;
  }
}
