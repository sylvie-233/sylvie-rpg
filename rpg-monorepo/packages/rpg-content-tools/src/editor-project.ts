import { existsSync, readFileSync, readdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { RpgContentPack } from '@sylvie/types';

/** 默认游戏目录（历史项目 moonlit）；可通过 SYLVIE_GAME 覆盖 */
export const DEFAULT_GAME_SLUG = 'moonlit';
export const GAME_ENV_KEY = 'SYLVIE_GAME';
export const REPO_ROOT_ENV_KEY = 'SYLVIE_REPO_ROOT';

export interface GameProjectMeta {
  /** 目录 slug（contents/<slug>） */
  id: string;
  /** 显示名称 */
  name: string;
  /** 窗口/页面标题 */
  title?: string;
  description?: string;
  /** 内容包 npm 包名，例如 @sylvie/content-moonlit */
  contentPackage?: string;
  version?: string;
}

export interface EditorProject {
  game: string;
  /** 包含 contents/ 的 monorepo 根目录 */
  repoRoot: string;
  /** contents/<game> */
  gameRoot: string;
  contentRoot: string;
  dataDir: string;
  contentEntry: string;
  gameSrcDir: string;
  gameAssetsDir: string;
  uiSrcDir: string;
  uiAssetsDir: string;
  mapsDir: string;
  meta: GameProjectMeta;
}

export interface LoadEditorContentOptions {
  /** 是否忽略单个损坏的 JSON 文件并回退到基础内容包（默认 true） */
  ignoreInvalidJson?: boolean;
}

export interface LoadedEditorContent {
  content: RpgContentPack;
  project: EditorProject;
  /** 从磁盘成功覆盖的表文件名 */
  overlaidFiles: string[];
  /** 被忽略的损坏文件 */
  warnings: string[];
}

const GAME_SLUG_PATTERN = /^[a-z][a-z0-9-]*$/;
const ENTRY_CANDIDATES = ['src/index.ts', 'src/content.ts'];
const JSON_TABLE_MAP: Array<{
  file: string;
  key: keyof RpgContentPack;
  shape: 'record' | 'array' | 'maps';
}> = [
  { file: 'items.json', key: 'items', shape: 'record' },
  { file: 'skills.json', key: 'skills', shape: 'record' },
  { file: 'enemies.json', key: 'enemies', shape: 'record' },
  { file: 'encounters.json', key: 'encounters', shape: 'record' },
  { file: 'characters.json', key: 'characters', shape: 'record' },
  { file: 'quests.json', key: 'quests', shape: 'record' },
  { file: 'dialogues.json', key: 'dialogues', shape: 'record' },
  { file: 'shops.json', key: 'shops', shape: 'record' },
  { file: 'recipes.json', key: 'recipes', shape: 'record' },
  { file: 'cutscenes.json', key: 'cutscenes', shape: 'record' },
  { file: 'minigames.json', key: 'miniGames', shape: 'record' },
  { file: 'enhancements.json', key: 'enhancements', shape: 'record' },
  { file: 'itemSets.json', key: 'itemSets', shape: 'record' },
  { file: 'puzzles.json', key: 'puzzles', shape: 'record' },
  { file: 'statusEffects.json', key: 'statusEffects', shape: 'record' },
  { file: 'skillTrees.json', key: 'skillTrees', shape: 'record' },
  { file: 'companions.json', key: 'companions', shape: 'record' },
  { file: 'achievements.json', key: 'achievements', shape: 'array' },
  { file: 'maps.json', key: 'maps', shape: 'maps' },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isContentPackLike(value: unknown): value is RpgContentPack {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isRecord(value.items) &&
    isRecord(value.characters) &&
    isRecord(value.rules) &&
    isRecord(value.initial)
  );
}

function findContentEntry(contentRoot: string): string | null {
  for (const candidate of ENTRY_CANDIDATES) {
    const file = path.join(contentRoot, candidate);
    if (existsSync(file)) {
      return file;
    }
  }
  return null;
}

function isGameDir(dir: string): boolean {
  return findContentEntry(path.join(dir, 'content')) !== null;
}

/** 定位包含 contents/ 的 monorepo 根目录；支持在 apps/*、仓根或 Docker /app 下运行 */
export function findMonorepoRoot(start = process.cwd()): string {
  const envRoot = process.env[REPO_ROOT_ENV_KEY]?.trim();
  const seeds = [envRoot, start].filter((value): value is string => Boolean(value));
  const visited = new Set<string>();
  for (const seed of seeds) {
    let current = path.resolve(seed);
    for (let depth = 0; depth < 8; depth += 1) {
      if (visited.has(current)) {
        break;
      }
      visited.add(current);
      if (existsSync(path.join(current, 'contents'))) {
        return current;
      }
      if (existsSync(path.join(current, 'rpg-monorepo', 'contents'))) {
        return path.join(current, 'rpg-monorepo');
      }
      const parent = path.dirname(current);
      if (parent === current) {
        break;
      }
      current = parent;
    }
  }
  throw new Error(
    '无法定位仓库根目录（未找到 contents/ 目录）。请在 rpg-monorepo 或编辑器应用目录下运行，或设置 SYLVIE_REPO_ROOT。',
  );
}

function readMeta(game: string, gameRoot: string, contentRoot: string): GameProjectMeta {
  const configPath = path.join(gameRoot, 'game.config.json');
  let fileMeta: Record<string, unknown> = {};
  if (existsSync(configPath)) {
    try {
      const raw = JSON.parse(readFileSyncText(configPath)) as unknown;
      if (isRecord(raw)) {
        fileMeta = raw;
      }
    } catch {
      // 损坏的 game.config.json 不阻塞编辑器，回退到目录名
    }
  }
  let packageName: string | undefined;
  let packageDescription: string | undefined;
  let version: string | undefined;
  const packagePath = path.join(contentRoot, 'package.json');
  if (existsSync(packagePath)) {
    try {
      const pkg = JSON.parse(readFileSyncText(packagePath)) as unknown;
      if (isRecord(pkg)) {
        if (typeof pkg.name === 'string') packageName = pkg.name;
        if (typeof pkg.description === 'string') packageDescription = pkg.description;
        if (typeof pkg.version === 'string') version = pkg.version;
      }
    } catch {
      // ignore
    }
  }
  const name =
    typeof fileMeta.name === 'string' && fileMeta.name.trim()
      ? fileMeta.name.trim()
      : (packageDescription?.replace(/\s*内容包\s*$/, '').trim() || game);
  return {
    id: game,
    name,
    ...(typeof fileMeta.title === 'string' && fileMeta.title.trim()
      ? { title: fileMeta.title.trim() }
      : {}),
    ...(typeof fileMeta.description === 'string' && fileMeta.description.trim()
      ? { description: fileMeta.description.trim() }
      : packageDescription
        ? { description: packageDescription }
        : {}),
    ...(typeof fileMeta.contentPackage === 'string' && fileMeta.contentPackage.trim()
      ? { contentPackage: fileMeta.contentPackage.trim() }
      : packageName
        ? { contentPackage: packageName }
        : {}),
    ...(typeof fileMeta.version === 'string' && fileMeta.version.trim()
      ? { version: fileMeta.version.trim() }
      : version
        ? { version }
        : {}),
  };
}

function readFileSyncText(file: string): string {
  return readFileSync(file, 'utf8');
}

function buildEditorProject(repoRoot: string, game: string): EditorProject {
  const gameRoot = path.join(repoRoot, 'contents', game);
  const contentRoot = path.join(gameRoot, 'content');
  const contentEntry = findContentEntry(contentRoot);
  if (!contentEntry) {
    throw new Error(
      `游戏目录 contents/${game} 缺少内容包入口（content/src/index.ts 或 content/src/content.ts）`,
    );
  }
  const dataDir = path.join(contentRoot, 'src', 'data');
  const gameSrcDir = path.join(gameRoot, 'game', 'src');
  const gameAssetsDir = path.join(gameRoot, 'game', 'assets');
  const uiSrcDir = path.join(gameRoot, 'ui', 'src');
  const uiAssetsDir = path.join(gameRoot, 'ui', 'assets');
  return {
    game,
    repoRoot,
    gameRoot,
    contentRoot,
    dataDir,
    contentEntry,
    gameSrcDir,
    gameAssetsDir,
    uiSrcDir,
    uiAssetsDir,
    mapsDir: path.join(gameAssetsDir, 'maps'),
    meta: readMeta(game, gameRoot, contentRoot),
  };
}

/** 列出仓库内所有可编辑的游戏项目 */
export function listEditorProjects(repoRoot = findMonorepoRoot()): EditorProject[] {
  const contentsDir = path.join(repoRoot, 'contents');
  let entries: string[];
  try {
    entries = readdirSync(contentsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && GAME_SLUG_PATTERN.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
  return entries
    .filter((game) => isGameDir(path.join(contentsDir, game)))
    .map((game) => buildEditorProject(repoRoot, game));
}

/**
 * 解析编辑器当前操作的游戏目录。
 * 优先级：显式参数 > SYLVIE_GAME > moonlit（若存在）> 唯一项目。
 */
export function resolveEditorProject(
  gameArg?: string,
  options: { repoRoot?: string; env?: NodeJS.ProcessEnv } = {},
): EditorProject {
  const repoRoot = options.repoRoot ?? findMonorepoRoot();
  const env = options.env ?? process.env;
  const requested =
    gameArg?.trim() || env[GAME_ENV_KEY]?.trim() || env.SYLVIE_CONTENT_GAME?.trim() || '';
  if (requested) {
    if (!GAME_SLUG_PATTERN.test(requested)) {
      throw new Error(`游戏标识不合法：${requested}（仅允许小写字母、数字和短横线）`);
    }
    const gameRoot = path.join(repoRoot, 'contents', requested);
    if (!isGameDir(gameRoot)) {
      const available = listEditorProjects(repoRoot).map((entry) => entry.game);
      throw new Error(
        `找不到游戏项目 contents/${requested}。可用项目：${available.join('、') || '（无）'}。可通过 ${GAME_ENV_KEY}=<名称> 指定。`,
      );
    }
    return buildEditorProject(repoRoot, requested);
  }
  const projects = listEditorProjects(repoRoot);
  const moonlit = projects.find((entry) => entry.game === DEFAULT_GAME_SLUG);
  if (moonlit) {
    return moonlit;
  }
  if (projects.length === 1 && projects[0]) {
    return projects[0];
  }
  if (projects.length === 0) {
    throw new Error('contents/ 下没有找到可编辑的游戏内容包');
  }
  throw new Error(
    `检测到多个游戏项目，请通过 ${GAME_ENV_KEY}=<名称> 指定。可用项目：${projects
      .map((entry) => entry.game)
      .join('、')}`,
  );
}

const contentCache = new Map<string, Promise<RpgContentPack>>();

/** 清空基础内容包缓存（测试或 TS 内容热更新时使用） */
export function clearEditorContentCache(): void {
  contentCache.clear();
}

async function importBaseContent(project: EditorProject): Promise<RpgContentPack> {
  const cached = contentCache.get(project.contentEntry);
  if (cached) {
    return cached;
  }
  const loading = (async () => {
    const { tsImport } = await import('tsx/esm/api');
    const module = (await tsImport(
      pathToFileURL(project.contentEntry).href,
      import.meta.url,
    )) as Record<string, unknown>;
    const candidates = [
      module.CONTENT,
      module.MOONLIT_CONTENT,
      module.default,
      ...Object.values(module),
    ];
    const found = candidates.find((value) => isContentPackLike(value));
    if (!found) {
      throw new Error(
        `无法从 ${path.relative(project.repoRoot, project.contentEntry)} 读取 RpgContentPack（请导出 CONTENT 或 MOONLIT_CONTENT）`,
      );
    }
    return found as RpgContentPack;
  })();
  contentCache.set(project.contentEntry, loading);
  try {
    return await loading;
  } catch (error) {
    contentCache.delete(project.contentEntry);
    throw error;
  }
}

/**
 * 读取某个游戏的内容包：先加载 TypeScript 内容包基础数据，再用 data/ 下的 JSON 表覆盖。
 * 这样所有编辑器读写同一份 JSON 数据，且不依赖具体游戏包静态导入。
 */
export async function loadEditorContent(
  project: EditorProject = resolveEditorProject(),
  options: LoadEditorContentOptions = {},
): Promise<LoadedEditorContent> {
  const ignoreInvalid = options.ignoreInvalidJson ?? true;
  const base = await importBaseContent(project);
  const overlaidFiles: string[] = [];
  const warnings: string[] = [];
  const merged: Record<string, unknown> = { ...base };

  for (const mapping of JSON_TABLE_MAP) {
    const filePath = path.join(project.dataDir, mapping.file);
    if (!existsSync(filePath)) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await fs.readFile(filePath, 'utf8')) as unknown;
    } catch (error) {
      const message = `读取 ${mapping.file} 失败：${
        error instanceof Error ? error.message : '未知错误'
      }`;
      if (!ignoreInvalid) {
        throw new Error(message);
      }
      warnings.push(message);
      continue;
    }
    let value: unknown;
    if (mapping.shape === 'record') {
      if (!isRecord(parsed)) {
        const message = `${mapping.file} 必须是对象映射`;
        if (!ignoreInvalid) throw new Error(message);
        warnings.push(message);
        continue;
      }
      value = parsed;
    } else if (mapping.shape === 'array') {
      if (!Array.isArray(parsed)) {
        const message = `${mapping.file} 必须是数组`;
        if (!ignoreInvalid) throw new Error(message);
        warnings.push(message);
        continue;
      }
      value = parsed;
    } else {
      if (Array.isArray(parsed)) {
        const maps = parsed.filter(
          (entry): entry is Record<string, unknown> =>
            isRecord(entry) && typeof entry.id === 'string',
        );
        value = Object.fromEntries(maps.map((map) => [String(map.id), map]));
      } else if (isRecord(parsed)) {
        value = parsed;
      } else {
        const message = `${mapping.file} 必须是数组或对象映射`;
        if (!ignoreInvalid) throw new Error(message);
        warnings.push(message);
        continue;
      }
    }
    merged[mapping.key] = value;
    overlaidFiles.push(mapping.file);
  }

  return {
    content: merged as unknown as RpgContentPack,
    project,
    overlaidFiles,
    warnings,
  };
}

/** 读取当前项目内容包（常用简写） */
export async function loadCurrentEditorContent(
  options: LoadEditorContentOptions = {},
): Promise<LoadedEditorContent> {
  return loadEditorContent(resolveEditorProject(), options);
}

/** 生成一个项目内的数据文件绝对路径 */
export function projectDataFile(project: EditorProject, fileName: string): string {
  return path.join(project.dataDir, fileName);
}
