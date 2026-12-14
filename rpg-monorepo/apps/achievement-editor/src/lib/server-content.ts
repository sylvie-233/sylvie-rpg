import { existsSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import {
  readVersionedJson,
  VersionConflictError,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import type { AchievementCondition, AchievementDef, EnemyDef, Stats } from '@sylvie/types';

import {
  buildEnemyVictoryFlags,
  isRecord,
  normalizeAchievements,
  safeNormalizeAchievements,
  validateAchievements,
} from './achievement-model';
import type { AchievementReferences } from './achievement-model';
import type { AchievementSimState } from './achievement-simulator';

function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'contents/moonlit/content/src/data/achievements.json'))) {
      return candidate;
    }
  }
  throw new Error('无法定位仓库根目录（缺少 achievements.json）');
}

const REPO_ROOT = findRepoRoot();
const DATA_DIR = path.join(REPO_ROOT, 'contents/moonlit/content/src/data');
const ACHIEVEMENTS_PATH = path.join(DATA_DIR, 'achievements.json');
const ICONS_DIR = path.join(REPO_ROOT, 'contents/moonlit/ui/assets/icons');

interface ReferenceOption {
  id: string;
  name: string;
}

interface DiskRecords {
  items: Record<string, unknown> | null;
  skills: Record<string, unknown> | null;
  enemies: Record<string, unknown> | null;
  quests: Record<string, unknown> | null;
  dialogues: Record<string, unknown> | null;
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
}

export type SaveAchievementsResult =
  | { ok: true; version: string }
  | { ok: false; conflict: false; issues: string[] }
  | { ok: false; conflict: true; issues: string[]; currentVersion: string };

function readIconNames(): string[] {
  if (!existsSync(ICONS_DIR)) {
    return [];
  }
  return readdirSync(ICONS_DIR)
    .filter((file) => file.toLowerCase().endsWith('.png'))
    .map((file) => file.replace(/\.png$/i, ''))
    .sort();
}

async function readJsonRecord(fileName: string): Promise<Record<string, unknown> | null> {
  try {
    const text = await fs.readFile(path.join(DATA_DIR, fileName), 'utf8');
    const parsed = JSON.parse(text) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    // 单个引用数据文件缺失或损坏时回退到内容包静态数据，避免编辑页整体不可用
    return null;
  }
}

async function readDiskRecords(): Promise<DiskRecords> {
  const [items, skills, enemies, quests, dialogues] = await Promise.all([
    readJsonRecord('items.json'),
    readJsonRecord('skills.json'),
    readJsonRecord('enemies.json'),
    readJsonRecord('quests.json'),
    readJsonRecord('dialogues.json'),
  ]);
  return { items, skills, enemies, quests, dialogues };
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

function collectStaticFlags(): Set<string> {
  const flags = new Set<string>();
  for (const encounter of Object.values(MOONLIT_CONTENT.encounters)) {
    collectFlag(encounter.victoryFlag, flags);
    for (const effect of encounter.victoryEffects ?? []) {
      if (effect.type === 'setFlag') {
        collectFlag(effect.flag, flags);
      }
    }
  }
  for (const puzzle of Object.values(MOONLIT_CONTENT.puzzles ?? {})) {
    collectFlag(puzzle.solvedFlag, flags);
  }
  for (const companion of Object.values(MOONLIT_CONTENT.companions ?? {})) {
    collectFlag(companion.unlockFlag, flags);
  }
  for (const recipe of Object.values(MOONLIT_CONTENT.recipes ?? {})) {
    collectFlag(recipe.unlockFlag, flags);
  }
  for (const flag of Object.keys(MOONLIT_CONTENT.initial.flags ?? {})) {
    collectFlag(flag, flags);
  }
  return flags;
}

function collectEditorFlags(
  records: DiskRecords,
  achievements: AchievementDef[],
): string[] {
  const flags = collectStaticFlags();
  if (records.dialogues) {
    collectDialogueFlags(records.dialogues, flags);
  } else {
    collectDialogueFlags(
      MOONLIT_CONTENT.dialogues as unknown as Record<string, unknown>,
      flags,
    );
  }
  if (records.quests) {
    collectQuestFlags(records.quests, flags);
  } else {
    collectQuestFlags(
      MOONLIT_CONTENT.quests as unknown as Record<string, unknown>,
      flags,
    );
  }
  for (const achievement of achievements) {
    collectAchievementFlags(achievement.condition, flags);
  }
  return [...flags].sort();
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

function buildBestiary(raw: Record<string, unknown> | null): EnemyDef[] {
  if (!raw) {
    return Object.values(MOONLIT_CONTENT.enemies).sort((left, right) =>
      left.id.localeCompare(right.id),
    );
  }
  const enemies: EnemyDef[] = [];
  for (const [key, value] of Object.entries(raw)) {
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
  records: DiskRecords,
  achievements: AchievementDef[],
): BuiltEditorContent {
  const enemies = buildBestiary(records.enemies);
  const baseEnemyOptions = fallbackOptions(
    records.enemies
      ? enemies.map(({ id, name }) => ({ id, name }))
      : Object.values(MOONLIT_CONTENT.enemies).map(({ id, name }) => ({ id, name })),
  );
  const references: AchievementReferences = {
    quests:
      optionsFromRecord(records.quests, ['title', 'name']) ??
      fallbackOptions(
        Object.values(MOONLIT_CONTENT.quests).map(({ id, title }) => ({
          id,
          name: title,
        })),
      ),
    items:
      optionsFromRecord(records.items, ['name']) ??
      fallbackOptions(
        Object.values(MOONLIT_CONTENT.items).map(({ id, name }) => ({ id, name })),
      ),
    enemies: baseEnemyOptions,
    skills:
      optionsFromRecord(records.skills, ['name']) ??
      fallbackOptions(
        Object.values(MOONLIT_CONTENT.skills).map(({ id, name }) => ({ id, name })),
      ),
    flags: collectEditorFlags(records, achievements),
    icons: readIconNames(),
  };
  return { references, enemies };
}

function buildInitialSimState(): AchievementSimState {
  const items: Record<string, number> = {};
  for (const entry of MOONLIT_CONTENT.initial.inventory ?? []) {
    items[entry.itemId] = (items[entry.itemId] ?? 0) + entry.count;
  }
  const quests: Record<string, 'active' | 'completed' | undefined> = {};
  for (const questId of MOONLIT_CONTENT.initial.quests ?? []) {
    quests[questId] = 'active';
  }
  return {
    flags: { ...(MOONLIT_CONTENT.initial.flags ?? {}) },
    items,
    kills: {},
    quests,
    custom: {},
  };
}

export const ENEMY_VICTORY_FLAGS: Record<string, string[]> =
  buildEnemyVictoryFlags(MOONLIT_CONTENT.encounters);

export async function loadAchievementsState(): Promise<AchievementsState> {
  let data: unknown;
  let version: string;
  try {
    const loaded = await readVersionedJson<unknown>(ACHIEVEMENTS_PATH);
    data = loaded.data;
    version = loaded.version;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`achievements.json 不是有效的 JSON：${error.message}`);
    }
    throw error;
  }
  if (!Array.isArray(data)) {
    throw new Error('achievements.json 必须是数组');
  }
  const { achievements, issues } = safeNormalizeAchievements(data);
  return { achievements, version, issues };
}

export async function loadAchievements(): Promise<AchievementDef[]> {
  return (await loadAchievementsState()).achievements;
}

export async function loadAchievementReferences(): Promise<AchievementReferences> {
  const [records, state] = await Promise.all([
    readDiskRecords(),
    loadAchievementsState().catch(() => null),
  ]);
  return buildEditorContent(
    records,
    state ? state.achievements : MOONLIT_CONTENT.achievements,
  ).references;
}

export async function loadEnemyVictoryFlags(): Promise<Record<string, string[]>> {
  return buildEnemyVictoryFlags(MOONLIT_CONTENT.encounters);
}

export async function loadEditorData(): Promise<AchievementEditorData> {
  const [state, records] = await Promise.all([
    loadAchievementsState(),
    readDiskRecords(),
  ]);
  const { references, enemies } = buildEditorContent(
    records,
    state.achievements,
  );
  return {
    ...state,
    references,
    enemies,
    enemyVictoryFlags: buildEnemyVictoryFlags(MOONLIT_CONTENT.encounters),
    initialSimState: buildInitialSimState(),
  };
}

export async function saveAchievements(
  input: unknown,
  baseVersion: unknown,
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
  const normalizedResult = safeNormalizeAchievements(input);
  const records = await readDiskRecords();
  const { references } = buildEditorContent(
    records,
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
    const result = await writeJsonAtomic(ACHIEVEMENTS_PATH, normalized, {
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
