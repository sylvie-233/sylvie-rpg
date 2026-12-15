#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(here, '..', 'rpg-monorepo');
const contentsDir = path.join(monorepoRoot, 'contents');

const EDITORS = {
  map: { pkg: '@sylvie/map-editor', label: '地图编辑器', port: 5175 },
  dialogue: { pkg: '@sylvie/dialogue-editor', label: '对话编辑器', port: 5176 },
  sprite: { pkg: '@sylvie/sprite-editor', label: '精灵表编辑器', port: 5177 },
  quest: { pkg: '@sylvie/quest-editor', label: '任务编辑器', port: 5178 },
  data: { pkg: '@sylvie/data-editor', label: '数据表编辑器', port: 5179 },
  achievement: { pkg: '@sylvie/achievement-editor', label: '图鉴/成就编辑器', port: 5180 },
  cutscene: { pkg: '@sylvie/cutscene-editor', label: '剧情演出编辑器', port: 5181 },
  minigame: { pkg: '@sylvie/minigame-editor', label: '小游戏编辑器', port: 5182 },
};

const ACTIONS = new Set(['dev', 'build', 'start', 'list']);

function listGames() {
  if (!fs.existsSync(contentsDir)) {
    return [];
  }
  return fs
    .readdirSync(contentsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => {
      const content = path.join(contentsDir, name, 'content', 'src');
      return (
        fs.existsSync(path.join(content, 'index.ts')) ||
        fs.existsSync(path.join(content, 'content.ts'))
      );
    })
    .sort()
    .map((slug) => {
      let meta = {};
      try {
        meta = JSON.parse(
          fs.readFileSync(path.join(contentsDir, slug, 'game.config.json'), 'utf8'),
        );
      } catch {
        // ignore missing config
      }
      return { slug, name: meta.name ?? slug };
    });
}

function resolveGame(explicit) {
  if (explicit) {
    if (!fs.existsSync(path.join(contentsDir, explicit, 'content'))) {
      console.error(`找不到游戏项目：contents/${explicit}`);
      console.error('可用项目：', listGames().map((g) => g.slug).join('、') || '（无）');
      process.exit(1);
    }
    return explicit;
  }
  const envGame = process.env.SYLVIE_GAME?.trim();
  if (envGame) {
    return envGame;
  }
  return null;
}

function usage() {
  console.log('用法：pnpm editor <dev|build|start|list> [编辑器] [游戏目录名]');
  console.log('编辑器：' + Object.keys(EDITORS).join(' / '));
  console.log('');
  console.log('示例：');
  console.log('  pnpm editor dev map                 # 编辑默认游戏（moonlit）');
  console.log('  pnpm editor dev map my-rpg          # 编辑 contents/my-rpg');
  console.log('  pnpm editor build data my-rpg');
  console.log('  pnpm editor list');
}

const [action, target, gameArg] = process.argv.slice(2);

if (!action || !ACTIONS.has(action)) {
  usage();
  process.exit(action ? 1 : 0);
}

if (action === 'list') {
  const games = listGames();
  if (games.length === 0) {
    console.log('contents/ 下暂无游戏项目');
  } else {
    for (const game of games) {
      console.log(`${game.slug}\t${game.name}`);
    }
  }
  console.log('');
  console.log('编辑器：');
  for (const [key, editor] of Object.entries(EDITORS)) {
    console.log(`  ${key.padEnd(12)} ${editor.label.padEnd(10)} http://localhost:${editor.port}`);
  }
  process.exit(0);
}

if (!target || !EDITORS[target]) {
  console.error(`未知编辑器：${target ?? '(空)'}`);
  usage();
  process.exit(1);
}

const editor = EDITORS[target];
const editorDir = path.join(monorepoRoot, 'apps', editor.pkg.replace('@sylvie/', ''));
if (!fs.existsSync(path.join(editorDir, 'package.json'))) {
  console.error(`编辑器尚未安装：${editor.pkg}（${editorDir}）`);
  process.exit(1);
}

const game = resolveGame(gameArg);
const env = { ...process.env };
if (game) {
  env.SYLVIE_GAME = game;
}

console.log(
  `[${editor.label}] action=${action}${game ? ` game=${game}` : ''}${action === 'dev' ? ` → http://localhost:${editor.port}` : ''}`,
);

const result = spawnSync(
  process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
  ['--filter', editor.pkg, action],
  { cwd: monorepoRoot, env, stdio: 'inherit', shell: process.platform === 'win32' },
);
process.exit(result.status ?? 1);
