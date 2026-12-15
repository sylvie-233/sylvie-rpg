import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  clearEditorContentCache,
  findMonorepoRoot,
  listEditorProjects,
  loadEditorContent,
  resolveEditorProject,
} from '../src/editor-project';

const tempDirs: string[] = [];

function makeTempRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sylvie-editor-project-'));
  tempDirs.push(root);
  const dataDir = path.join(root, 'contents', 'demo', 'content', 'src', 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    path.join(root, 'contents', 'demo', 'content', 'src', 'index.ts'),
    `export const CONTENT = {
  id: 'demo',
  name: '演示游戏',
  characters: {},
  skills: {},
  items: {},
  enemies: {},
  encounters: {},
  quests: {},
  dialogues: {},
  shops: {},
  maps: {},
  achievements: [],
  initial: { party: [], inventory: [], gold: 0, mapId: 'village', spawn: 'start', quests: [] },
  rules: {
    maxParty: 1,
    maxLevel: 5,
    saveVersion: 1,
    expCurve: { base: 10, exponent: 1.5, maxLevel: 5 },
    display: { width: 320, height: 180, tileSize: 16 },
  },
};
`,
    'utf8',
  );
  fs.writeFileSync(
    path.join(root, 'contents', 'demo', 'game.config.json'),
    JSON.stringify({ id: 'demo', name: '演示游戏', title: '演示 · Demo' }),
    'utf8',
  );
  fs.writeFileSync(
    path.join(dataDir, 'items.json'),
    JSON.stringify({
      herb: {
        id: 'herb',
        name: '药草',
        description: '回复 HP',
        kind: 'consumable',
        icon: 'herb',
        price: 10,
      },
    }),
    'utf8',
  );
  fs.writeFileSync(
    path.join(dataDir, 'maps.json'),
    JSON.stringify([{ id: 'village', name: '村庄', width: 10, height: 10, safe: true, encounterRate: 0, encounters: [] }]),
    'utf8',
  );
  return root;
}

afterEach(() => {
  clearEditorContentCache();
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('editor-project 项目解析与内容加载', () => {
  it('在仓库中找到 moonlit 项目及 manifest', () => {
    const root = findMonorepoRoot(process.cwd());
    expect(fs.existsSync(path.join(root, 'contents', 'moonlit'))).toBe(true);
    const project = resolveEditorProject('moonlit', { repoRoot: root, env: {} });
    expect(project.game).toBe('moonlit');
    expect(project.meta.name).toBe('月影物语');
    expect(fs.existsSync(project.contentEntry)).toBe(true);
    expect(listEditorProjects(root).some((entry) => entry.game === 'moonlit')).toBe(true);
  });

  it('解析任意新项目并按覆盖顺序加载 JSON 表', async () => {
    const repoRoot = makeTempRepo();
    const project = resolveEditorProject('demo', { repoRoot, env: {} });
    expect(project.meta).toMatchObject({ id: 'demo', name: '演示游戏', title: '演示 · Demo' });
    expect(listEditorProjects(repoRoot).map((entry) => entry.game)).toEqual(['demo']);

    const loaded = await loadEditorContent(project);
    expect(loaded.content.name).toBe('演示游戏');
    expect(loaded.content.items.herb?.name).toBe('药草');
    expect(loaded.content.maps.village?.name).toBe('村庄');
    expect(loaded.overlaidFiles).toEqual(expect.arrayContaining(['items.json', 'maps.json']));
    expect(loaded.warnings).toEqual([]);
  });

  it('支持 SYLVIE_GAME 环境变量并报告未知项目', () => {
    const repoRoot = makeTempRepo();
    const project = resolveEditorProject(undefined, {
      repoRoot,
      env: { SYLVIE_GAME: 'demo' },
    });
    expect(project.game).toBe('demo');
    expect(() =>
      resolveEditorProject('missing', { repoRoot, env: {} }),
    ).toThrow(/找不到游戏项目/);
    expect(() =>
      resolveEditorProject('../escape', { repoRoot, env: {} }),
    ).toThrow(/不合法/);
  });

  it('忽略损坏的 JSON 表并记录警告', async () => {
    const repoRoot = makeTempRepo();
    const dataDir = path.join(repoRoot, 'contents', 'demo', 'content', 'src', 'data');
    fs.writeFileSync(path.join(dataDir, 'skills.json'), '{broken', 'utf8');
    const project = resolveEditorProject('demo', { repoRoot, env: {} });
    const loaded = await loadEditorContent(project);
    expect(loaded.content.skills).toEqual({});
    expect(loaded.warnings.some((warning) => warning.includes('skills.json'))).toBe(true);
  });
});
