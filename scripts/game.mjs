#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(here, '..', 'rpg-monorepo');
const contentsDir = path.join(monorepoRoot, 'contents');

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
        // ignore
      }
      return { slug, name: meta.name ?? slug, meta };
    });
}

function resolveGame(explicit) {
  const envGame = process.env.SYLVIE_GAME?.trim();
  if (explicit) return explicit;
  if (envGame) return envGame;
  const games = listGames();
  if (games.some((game) => game.slug === 'moonlit')) return 'moonlit';
  if (games.length === 1) return games[0].slug;
  return null;
}

function contentPackageName(slug) {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(contentsDir, slug, 'content', 'package.json'), 'utf8'),
    );
    if (typeof pkg.name === 'string' && pkg.name) return pkg.name;
  } catch {
    // ignore
  }
  return `@sylvie/content-${slug}`;
}

function runPnpm(args, env = process.env) {
  const result = spawnSync(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    args,
    { cwd: monorepoRoot, env, stdio: 'inherit', shell: process.platform === 'win32' },
  );
  return result.status ?? 1;
}

function usage() {
  console.log('用法：pnpm game <command> [游戏目录名]');
  console.log('');
  console.log('命令：');
  console.log('  list                    列出所有游戏项目');
  console.log('  info [game]             显示项目配置与路径');
  console.log('  dev [game]              启动桌面游戏（开发模式）');
  console.log('  build [game]            打包桌面游戏（electron-forge package）');
  console.log('  make [game]             生成安装包（electron-forge make）');
  console.log('  validate [game]         校验内容与资源');
  console.log('  test [game]             运行内容包测试');
  console.log('  typecheck [game]        类型检查内容包');
  console.log('  assets:check [game]     检查内容引用的图片资源是否存在');
  console.log('  assets:placeholders [game] 为缺失图片生成占位 PNG');
  console.log('');
  console.log('未提供 game 时默认使用 SYLVIE_GAME，否则使用 moonlit。');
}

const [command = 'list', explicitGame] = process.argv.slice(2);

if (command === 'list') {
  const games = listGames();
  if (games.length === 0) {
    console.log('contents/ 下暂无游戏项目');
  } else {
    for (const game of games) {
      console.log(`${game.slug}\t${game.name}`);
    }
  }
  process.exit(0);
}

const slug = resolveGame(explicitGame);
if (!slug) {
  console.error('存在多个游戏项目，请指定游戏目录名，例如：pnpm game dev my-rpg');
  console.error('可用项目：', listGames().map((g) => g.slug).join('、'));
  process.exit(1);
}
if (!fs.existsSync(path.join(contentsDir, slug, 'content'))) {
  console.error(`找不到游戏项目：contents/${slug}`);
  console.error('可用项目：', listGames().map((g) => g.slug).join('、') || '（无）');
  process.exit(1);
}

const env = { ...process.env, SYLVIE_GAME: slug };
const pkgName = contentPackageName(slug);
const rootMetaPath = path.join(contentsDir, slug, 'game.config.json');
let meta = {};
try {
  meta = JSON.parse(fs.readFileSync(rootMetaPath, 'utf8'));
} catch {
  // ignore
}

switch (command) {
  case 'info': {
    console.log(`游戏：${meta.name ?? slug} (${slug})`);
    console.log(`内容包：${pkgName}`);
    console.log(`目录：contents/${slug}`);
    console.log(`配置：contents/${slug}/game.config.json`);
    break;
  }
  case 'dev': {
    process.exit(runPnpm(['--filter', '@sylvie/desktop', 'start'], env));
    break;
  }
  case 'build':
  case 'package': {
    process.exit(runPnpm(['--filter', '@sylvie/desktop', 'package'], env));
    break;
  }
  case 'make': {
    process.exit(runPnpm(['--filter', '@sylvie/desktop', 'make'], env));
    break;
  }
  case 'validate': {
    process.exit(runPnpm(['--filter', pkgName, 'validate'], env));
    break;
  }
  case 'test': {
    process.exit(runPnpm(['--filter', pkgName, 'test'], env));
    break;
  }
  case 'typecheck': {
    process.exit(runPnpm(['--filter', pkgName, 'typecheck'], env));
    break;
  }
  case 'assets:check': {
    process.exit(runPnpm(['--filter', pkgName, 'assets:check'], env));
    break;
  }
  case 'assets:placeholders': {
    process.exit(runPnpm(['--filter', pkgName, 'assets:placeholders'], env));
    break;
  }
  default: {
    console.error(`未知命令：${command}`);
    usage();
    process.exit(1);
  }
}
