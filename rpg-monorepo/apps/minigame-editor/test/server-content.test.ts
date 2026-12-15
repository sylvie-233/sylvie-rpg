import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { getFileVersion } from '@sylvie/rpg-content-tools/editor-io';
import {
  projectDataFile,
  resolveEditorProject,
} from '@sylvie/rpg-content-tools/editor-project';
import type { MiniGameDef } from '@sylvie/types';

import {
  loadEditorData,
  loadMinigamesState,
  saveMinigames,
} from '../src/lib/server-content';

const PROBE_CONTENT_TS = `export const CONTENT = {
  id: 'probe',
  name: 'Probe Game',
  characters: {},
  skills: {},
  items: {
    trout: {
      id: 'trout',
      name: 'Probe Trout',
      description: '',
      kind: 'fish',
      icon: 'fish',
      price: 80,
      sellable: true,
    },
    herb: {
      id: 'herb',
      name: 'Probe Herb',
      description: '',
      kind: 'material',
      icon: 'herb',
      price: 10,
    },
  },
  enemies: {},
  encounters: {},
  quests: {},
  dialogues: {},
  shops: {},
  maps: {
    village: {
      id: 'village',
      name: 'Village',
      width: 10,
      height: 10,
      safe: true,
      encounterRate: 0,
      encounters: [],
    },
  },
  achievements: [],
  miniGames: {
    pond: {
      id: 'pond',
      name: 'Probe Pond',
      kind: 'fishing',
      config: {
        maxCasts: 2,
        fish: [
          { itemId: 'trout', weight: 1, difficulty: 1, minSize: 5, maxSize: 10 },
        ],
      },
      requiresFlag: 'probe_flag',
    },
  },
  initial: {
    party: [],
    inventory: [],
    gold: 0,
    mapId: 'village',
    spawn: 'start',
    quests: [],
  },
  rules: {
    maxParty: 3,
    maxLevel: 10,
    saveVersion: 1,
    expCurve: { base: 100, exponent: 1, maxLevel: 10 },
    display: { width: 960, height: 540, tileSize: 32 },
  },
};
`;

const VALID_PROBE_FISHING_CONFIG = {
  maxCasts: 3,
  waitMinMs: 700,
  waitMaxMs: 1800,
  biteWindowMs: 1200,
  reelDurationMs: 10000,
  fish: [
    { itemId: 'trout', weight: 10, difficulty: 2, minSize: 10, maxSize: 30 },
  ],
};

async function createProbeRepo(): Promise<{ root: string; dataDir: string }> {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), 'sylvie-minigame-test-'),
  );
  const dataDir = path.join(root, 'contents', 'probe', 'content', 'src', 'data');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(
    path.join(root, 'contents', 'probe', 'content', 'src', 'content.ts'),
    PROBE_CONTENT_TS,
    'utf8',
  );
  return { root, dataDir };
}

describe('小游戏编辑器服务端内容', () => {
  it('默认项目读取 minigames.json、物品、旗帜与项目元信息', async () => {
    const project = resolveEditorProject();
    const data = await loadEditorData();
    const filePath = projectDataFile(project, 'minigames.json');
    const state = await loadMinigamesState(project);

    expect(data.version).toBe(state.version);
    expect(data.version).toBe(await getFileVersion(filePath));
    expect(data.version).toMatch(/^[a-f0-9]{64}$/);
    expect(data.minigames.lake_fishing?.name).toBe('星落湖垂钓');
    expect(data.minigames.lake_fishing?.kind).toBe('fishing');
    const fish = (
      data.minigames.lake_fishing?.config as { fish?: unknown[] } | undefined
    )?.fish;
    expect(Array.isArray(fish)).toBe(true);
    expect(fish).toHaveLength(5);

    expect(data.items.find((item) => item.id === 'lake_minnow')).toMatchObject({
      id: 'lake_minnow',
      name: '湖畔银鱼',
      kind: 'fish',
      price: 40,
      icon: 'fish-minnow',
    });
    expect(data.flags).toEqual(expect.arrayContaining(['star_echo_cleared']));
    expect(data.project.id).toBe('moonlit');
    expect(data.project.name.length).toBeGreaterThan(0);
    expect(data.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('临时项目缺少 minigames.json 时回退内容包内置数据，并支持环境变量解析、原子写入与冲突检测', async () => {
    const { root, dataDir } = await createProbeRepo();
    const previousRepoRoot = process.env.SYLVIE_REPO_ROOT;
    const previousGame = process.env.SYLVIE_GAME;
    try {
      const project = resolveEditorProject('probe', { repoRoot: root });
      const filePath = projectDataFile(project, 'minigames.json');

      const initial = await loadMinigamesState(project);
      expect(initial.version).toBe('missing');
      expect(initial.minigames.pond?.name).toBe('Probe Pond');
      expect(initial.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
      expect(await getFileVersion(filePath)).toBe('missing');

      const data = await loadEditorData(project);
      expect(data.version).toBe('missing');
      expect(data.project).toEqual({ id: 'probe', name: 'probe' });
      expect(data.items.map((item) => item.id)).toEqual(['herb', 'trout']);
      expect(data.items.find((item) => item.id === 'trout')).toMatchObject({
        id: 'trout',
        name: 'Probe Trout',
        kind: 'fish',
        price: 80,
        icon: 'fish',
      });
      expect(data.flags).toEqual(expect.arrayContaining(['probe_flag']));

      const updated: Record<string, MiniGameDef> = {
        ...initial.minigames,
        pond: {
          ...(initial.minigames.pond as MiniGameDef),
          name: 'Updated Pond',
        },
        river: {
          id: 'river',
          name: 'River Fishing',
          kind: 'fishing',
          config: {
            fish: [{ itemId: 'trout', weight: 10 }],
          },
          cost: { itemId: 'herb', count: 1 },
        },
      };

      const saved = await saveMinigames(updated, { baseVersion: 'missing' }, project);
      expect(saved.ok).toBe(true);
      if (!saved.ok) {
        throw new Error('expected save to succeed');
      }
      expect(saved.version).toMatch(/^[a-f0-9]{64}$/);
      expect(saved.version).toBe(await getFileVersion(filePath));
      expect(saved.minigames.pond?.name).toBe('Updated Pond');
      expect(saved.minigames.pond?.id).toBe('pond');
      expect(saved.minigames.river?.config).toMatchObject({
        maxCasts: 3,
        waitMinMs: 700,
        waitMaxMs: 1800,
        biteWindowMs: 1200,
        reelDurationMs: 10000,
      });
      const savedFish = (
        saved.minigames.river?.config as { fish?: unknown[] }
      ).fish;
      expect(savedFish).toEqual([
        {
          itemId: 'trout',
          weight: 10,
          difficulty: 2,
          minSize: 10,
          maxSize: 30,
        },
      ]);
      expect(saved.warnings).toEqual([]);

      const fileText = await fs.readFile(filePath, 'utf8');
      expect(fileText.endsWith('\n')).toBe(true);
      expect(fileText.startsWith('{\n  "pond": {')).toBe(true);
      expect(JSON.parse(fileText)).toEqual(saved.minigames);
      expect(await fs.readdir(dataDir)).toEqual(['minigames.json']);

      const reloaded = await loadMinigamesState(project);
      expect(reloaded.version).toBe(saved.version);
      expect(reloaded.minigames.pond?.name).toBe('Updated Pond');
      expect(reloaded.minigames.river?.name).toBe('River Fishing');
      expect(reloaded.issues.filter((issue) => issue.severity === 'error')).toEqual([]);

      // 过期版本返回 conflict 与 currentVersion，不覆盖磁盘
      const stale = await saveMinigames(initial.minigames, { baseVersion: 'missing' }, project);
      expect(stale.ok).toBe(false);
      if (!stale.ok) {
        expect(stale.conflict).toBe(true);
        if (stale.conflict) {
          expect(stale.currentVersion).toBe(saved.version);
          expect(stale.issues.some((issue) => issue.includes('修改'))).toBe(true);
        }
      }
      expect(await getFileVersion(filePath)).toBe(saved.version);

      // 使用最新版本可继续保存
      const savedAgain = await saveMinigames(
        { ...saved.minigames, river: { ...(saved.minigames.river as MiniGameDef), name: 'River 2' } },
        { baseVersion: saved.version },
        project,
      );
      expect(savedAgain.ok).toBe(true);
      if (savedAgain.ok) {
        expect(savedAgain.version).not.toBe(saved.version);
        expect(await getFileVersion(filePath)).toBe(savedAgain.version);
      }

      // 通过 SYLVIE_REPO_ROOT / SYLVIE_GAME 解析默认项目
      process.env.SYLVIE_REPO_ROOT = root;
      process.env.SYLVIE_GAME = 'probe';
      const envData = await loadEditorData();
      expect(envData.project.id).toBe('probe');
      expect(envData.minigames.river?.name).toBe('River 2');
      expect(Object.keys(envData.minigames)).toEqual(['pond', 'river']);

      // 文件存在时不再回退内容包
      const fileExists = await loadMinigamesState(project);
      expect(fileExists.version).not.toBe('missing');
      expect(fileExists.minigames.river?.name).toBe('River 2');
    } finally {
      if (previousRepoRoot === undefined) {
        delete process.env.SYLVIE_REPO_ROOT;
      } else {
        process.env.SYLVIE_REPO_ROOT = previousRepoRoot;
      }
      if (previousGame === undefined) {
        delete process.env.SYLVIE_GAME;
      } else {
        process.env.SYLVIE_GAME = previousGame;
      }
      await fs.rm(root, { recursive: true, force: true });
    }
  }, 30000);

  it('拒绝畸形载荷、缺失版本与校验错误，且不写入磁盘', async () => {
    const { root } = await createProbeRepo();
    try {
      const project = resolveEditorProject('probe', { repoRoot: root });
      const filePath = projectDataFile(project, 'minigames.json');

      for (const input of [null, [], 'x', 42, {}]) {
        const result = await saveMinigames(input, { baseVersion: 'missing' }, project);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.conflict).toBe(false);
          expect(result.issues.length).toBeGreaterThan(0);
        }
      }

      const validMap: Record<string, unknown> = {
        pond: {
          id: 'pond',
          name: 'Pond',
          kind: 'fishing',
          config: VALID_PROBE_FISHING_CONFIG,
        },
      };
      const missingVersion = await saveMinigames(validMap, {}, project);
      expect(missingVersion.ok).toBe(false);
      if (!missingVersion.ok) {
        expect(missingVersion.conflict).toBe(false);
        expect(
          missingVersion.issues.some((issue) => issue.includes('baseVersion')),
        ).toBe(true);
      }

      const emptyFish = await saveMinigames(
        {
          pond: {
            id: 'pond',
            name: 'Pond',
            kind: 'fishing',
            config: { maxCasts: 2, fish: [] },
          },
        },
        { baseVersion: 'missing' },
        project,
      );
      expect(emptyFish.ok).toBe(false);
      if (!emptyFish.ok) {
        expect(
          emptyFish.issues.some((issue) => issue.includes('至少需要配置一种鱼类')),
        ).toBe(true);
      }

      const badWeight = await saveMinigames(
        {
          pond: {
            id: 'pond',
            name: 'Pond',
            kind: 'fishing',
            config: {
              ...VALID_PROBE_FISHING_CONFIG,
              fish: [{ itemId: 'trout', weight: -1, difficulty: 9 }],
            },
          },
        },
        { baseVersion: 'missing' },
        project,
      );
      expect(badWeight.ok).toBe(false);
      if (!badWeight.ok) {
        expect(
          badWeight.issues.some((issue) => issue.includes('权重必须是大于 0 的数字')),
        ).toBe(true);
        expect(badWeight.issues.some((issue) => issue.includes('难度必须是 1-5'))).toBe(
          true,
        );
      }

      const missingFishItem = await saveMinigames(
        {
          pond: {
            id: 'pond',
            name: 'Pond',
            kind: 'fishing',
            config: {
              ...VALID_PROBE_FISHING_CONFIG,
              fish: [{ itemId: '__missing__', weight: 5 }],
            },
          },
        },
        { baseVersion: 'missing' },
        project,
      );
      expect(missingFishItem.ok).toBe(false);
      if (!missingFishItem.ok) {
        expect(
          missingFishItem.issues.some((issue) =>
            issue.includes('鱼类物品不存在：__missing__'),
          ),
        ).toBe(true);
      }

      const missingCostItem = await saveMinigames(
        {
          pond: {
            id: 'pond',
            name: '',
            kind: 'fishing',
            config: VALID_PROBE_FISHING_CONFIG,
            cost: { itemId: '__ghost__', count: 0 },
          },
        },
        { baseVersion: 'missing' },
        project,
      );
      expect(missingCostItem.ok).toBe(false);
      if (!missingCostItem.ok) {
        expect(missingCostItem.issues.some((issue) => issue.includes('名称不能为空'))).toBe(
          true,
        );
        expect(
          missingCostItem.issues.some((issue) =>
            issue.includes('消耗物品不存在：__ghost__'),
          ),
        ).toBe(true);
        expect(
          missingCostItem.issues.some((issue) => issue.includes('正整数')),
        ).toBe(true);
      }

      expect(await getFileVersion(filePath)).toBe('missing');

      // 重复鱼类物品仅产生 warning，保存成功且写入 warnings
      const duplicate = await saveMinigames(
        {
          pond: {
            id: 'legacy-id',
            name: 'Pond',
            kind: 'fishing',
            config: {
              ...VALID_PROBE_FISHING_CONFIG,
              fish: [
                { itemId: 'trout', weight: 5, difficulty: 1 },
                { itemId: 'trout', weight: 5, difficulty: 1 },
              ],
            },
          },
        },
        { baseVersion: 'missing' },
        project,
      );
      expect(duplicate.ok).toBe(true);
      if (duplicate.ok) {
        expect(duplicate.minigames.pond?.id).toBe('pond');
        expect(
          duplicate.warnings.some((warning) => warning.includes('重复出现')),
        ).toBe(true);
        expect(
          duplicate.warnings.some((warning) => warning.includes('id 不一致')),
        ).toBe(true);
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  }, 30000);

  it('处理损坏 JSON 与非对象顶层并支持清理后重新回退', async () => {
    const { root, dataDir } = await createProbeRepo();
    try {
      const project = resolveEditorProject('probe', { repoRoot: root });
      const filePath = path.join(dataDir, 'minigames.json');

      await fs.writeFile(filePath, '{ not json', 'utf8');
      await expect(loadMinigamesState(project)).rejects.toThrow(
        /minigames\.json 不是有效的 JSON/,
      );

      await fs.writeFile(filePath, JSON.stringify([]), 'utf8');
      const arrayState = await loadMinigamesState(project);
      expect(arrayState.minigames).toEqual({});
      expect(arrayState.version).not.toBe('missing');
      expect(arrayState.issues[0]?.severity).toBe('error');
      expect(arrayState.issues[0]?.message).toContain('对象');

      await fs.rm(filePath, { force: true });
      const reloaded = await loadMinigamesState(project);
      expect(reloaded.version).toBe('missing');
      expect(reloaded.minigames.pond?.name).toBe('Probe Pond');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  }, 30000);
});
