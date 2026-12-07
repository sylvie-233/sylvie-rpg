#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const templateDir = path.join(repoRoot, 'rpg-monorepo', 'templates', 'content-pack');
const contentsDir = path.join(repoRoot, 'rpg-monorepo', 'contents');

const [name, displayNameArg] = process.argv.slice(2);
const displayName = displayNameArg ?? name ?? '';

if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error('用法：pnpm new:content <kebab-case-name> ["显示名称"]');
  console.error('示例：pnpm new:content my-rpg "我的 RPG"');
  process.exit(1);
}

const targetDir = path.join(contentsDir, name, 'content');
if (fs.existsSync(targetDir)) {
  console.error(`内容包已存在：${targetDir}`);
  process.exit(1);
}

if (!fs.existsSync(templateDir)) {
  console.error(`找不到内容包模板：${templateDir}`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(targetDir), { recursive: true });
fs.cpSync(templateDir, targetDir, { recursive: true });

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.json',
  '.md',
  '.css',
  '.html',
  '.yml',
  '.yaml',
]);

function replaceInFile(file) {
  const ext = path.extname(file);
  if (!TEXT_EXTENSIONS.has(ext)) {
    return;
  }
  let content = fs.readFileSync(file, 'utf8');
  content = content
    .replaceAll('__NAME__', name)
    .replaceAll('__DISPLAY_NAME__', displayName)
    .replaceAll('__ID__', name);
  fs.writeFileSync(file, content, 'utf8');
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile()) {
      replaceInFile(full);
    }
  }
}

walk(targetDir);

console.log(`内容包已生成：contents/${name}/content`);
console.log('');
console.log('下一步：');
console.log('  cd rpg-monorepo');
console.log('  pnpm install');
console.log(`  pnpm --filter @sylvie/content-${name} typecheck`);
console.log(`  pnpm --filter @sylvie/content-${name} validate`);
console.log(`  pnpm --filter @sylvie/content-${name} test`);
console.log('');
console.log('然后编辑 src/content.ts，补充角色/物品/敌人/任务/对话/地图与规则。');
