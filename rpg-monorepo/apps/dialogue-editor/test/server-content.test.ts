import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { resolveEditorProject } from '@sylvie/rpg-content-tools/editor-project';

import {
  loadDialogueBootstrap,
  loadDialoguesVersioned,
  saveDialogues,
} from '../src/lib/server-content';

const PROBE_CONTENT_TS = `export const CONTENT = {
  id: 'probe',
  name: 'Probe Game',
  characters: { hero: { id: 'hero', name: 'Hero' } },
  skills: { slash: { id: 'slash', name: 'Slash' } },
  items: { herb: { id: 'herb', name: 'Herb' } },
  enemies: { slime: { id: 'slime', name: 'Slime' } },
  encounters: {},
  quests: { main: { id: 'main', title: 'Main Quest', stages: [{ id: 's1' }] } },
  dialogues: { intro: { id: 'intro', entry: 'start', nodes: { start: { text: 'hi' } } } },
  shops: {},
  maps: { village: { id: 'village', name: 'Village' } },
  achievements: [],
  initial: {},
  rules: {},
};
`;

async function createProbeRepo(): Promise<{ root: string; dataDir: string }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sylvie-dialogue-test-'));
  const dataDir = path.join(root, 'contents', 'probe', 'content', 'src', 'data');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(
    path.join(root, 'contents', 'probe', 'content', 'src', 'content.ts'),
    PROBE_CONTENT_TS,
    'utf8',
  );
  return { root, dataDir };
}

describe('对话编辑器服务端内容', () => {
  it('默认项目可加载对话、引用、预览定义与地图用法', async () => {
    const bootstrap = await loadDialogueBootstrap();
    expect(Object.keys(bootstrap.dialogues).length).toBeGreaterThan(0);
    expect(bootstrap.version.length).toBeGreaterThan(0);
    expect(bootstrap.contentReferences.maps.length).toBeGreaterThan(0);
    expect(Array.isArray(bootstrap.contentReferences.items)).toBe(true);
    expect(bootstrap.contentSets.items).toEqual(bootstrap.contentReferences.items);
    expect(Object.keys(bootstrap.previewDefinitions.quests ?? {}).length).toBeGreaterThan(0);
    expect(typeof bootstrap.usages).toBe('object');
    const versioned = await loadDialoguesVersioned();
    expect(versioned.version).toBe(bootstrap.version);
    expect(versioned.dialogues).toEqual(bootstrap.dialogues);
  });

  it('新项目缺少 dialogues.json 时回退基础内容包，首次保存创建文件并支持 JSON 覆盖', async () => {
    const { root, dataDir } = await createProbeRepo();
    const previousRepoRoot = process.env.SYLVIE_REPO_ROOT;
    const previousGame = process.env.SYLVIE_GAME;
    try {
      const project = resolveEditorProject('probe', { repoRoot: root });
      const initial = await loadDialoguesVersioned(project);
      expect(initial.version).toBe('missing');
      expect(initial.dialogues.intro?.nodes.start?.text).toBe('hi');

      const bootstrap = await loadDialogueBootstrap(project);
      expect(bootstrap.previewDefinitions.quests?.main?.title).toBe('Main Quest');
      expect(bootstrap.contentReferences.maps).toContain('village');
      expect(bootstrap.usages).toEqual({});

      const saved = await saveDialogues(
        {
          intro: {
            id: 'intro',
            entry: 'start',
            nodes: { start: { text: '保存后的对话' } },
          },
        },
        { expectedVersion: 'missing' },
        project,
      );
      expect(saved.version).not.toBe('missing');
      const reloaded = await loadDialoguesVersioned(project);
      expect(reloaded.version).toBe(saved.version);
      expect(reloaded.dialogues.intro?.nodes.start?.text).toBe('保存后的对话');

      await expect(
        saveDialogues(
          {
            intro: {
              id: 'intro',
              entry: 'start',
              nodes: { start: { text: '过期写入' } },
            },
          },
          { expectedVersion: 'missing' },
          project,
        ),
      ).rejects.toThrowError(/修改/);

      await fs.writeFile(
        path.join(dataDir, 'items.json'),
        JSON.stringify({
          herb: { id: 'herb', name: 'Herb Overlay' },
          gem: { id: 'gem', name: 'Gem' },
        }),
        'utf8',
      );

      process.env.SYLVIE_REPO_ROOT = root;
      process.env.SYLVIE_GAME = 'probe';
      const envBootstrap = await loadDialogueBootstrap();
      expect(envBootstrap.dialogues.intro?.nodes.start?.text).toBe('保存后的对话');
      expect(envBootstrap.contentReferences.items).toContain('gem');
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
  }, 20000);
});
