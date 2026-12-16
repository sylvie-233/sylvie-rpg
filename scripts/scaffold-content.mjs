#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const monorepoRoot = path.join(repoRoot, 'rpg-monorepo');
const templateDir = path.join(monorepoRoot, 'templates', 'content-pack');
const starterDir = path.join(monorepoRoot, 'templates', 'game-starter');
const contentsDir = path.join(monorepoRoot, 'contents');
const shellSourceRoot = path.join(contentsDir, 'moonlit');

const rawArgs = process.argv.slice(2);
const flags = new Set(rawArgs.filter((arg) => arg.startsWith('--')));
const positional = rawArgs.filter((arg) => !arg.startsWith('--'));
const [name, displayNameArg] = positional;
const displayName = displayNameArg ?? name ?? '';
const contentOnly = flags.has('--content-only');
const skipInstall = flags.has('--no-install');

if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error('用法：pnpm new:game <kebab-case-name> ["显示名称"] [--content-only] [--no-install]');
  console.error('示例：pnpm new:game my-rpg "我的 RPG"');
  process.exit(1);
}

const targetRoot = path.join(contentsDir, name);
const targetContent = path.join(targetRoot, 'content');
if (fs.existsSync(targetRoot)) {
  console.error(`游戏项目已存在：${targetRoot}`);
  process.exit(1);
}
if (!fs.existsSync(templateDir)) {
  console.error(`找不到内容包模板：${templateDir}`);
  process.exit(1);
}

const upperName = displayName
  .replace(/[-_]+/g, ' ')
  .toUpperCase();

const replacements = [
  ['__NAME_UPPER__', upperName],
  ['__DISPLAY_NAME__', displayName],
  ['__NAME__', name],
  ['__ID__', name],
];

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

function replaceInFile(file, extra = []) {
  const ext = path.extname(file);
  if (!TEXT_EXTENSIONS.has(ext)) {
    return;
  }
  let content = fs.readFileSync(file, 'utf8');
  for (const [from, to] of [...replacements, ...extra]) {
    content = content.replaceAll(from, to);
  }
  fs.writeFileSync(file, content, 'utf8');
}

function walk(dir, extra = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, extra);
    } else if (entry.isFile()) {
      replaceInFile(full, extra);
    }
  }
}

function copyDir(source, target) {
  if (!fs.existsSync(source)) {
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, { recursive: true });
}

fs.mkdirSync(targetRoot, { recursive: true });
copyDir(templateDir, targetContent);
walk(targetContent);

const gameConfig = {
  id: name,
  name: displayName,
  title: displayName,
  windowTitle: displayName,
  productName: displayName,
  executableName: `sylvie-${name}`,
  appId: `com.sylvie.${name.replace(/-/g, '')}`,
  description: `${displayName} 游戏项目（由 pnpm new:game 生成）`,
  contentPackage: `@sylvie/content-${name}`,
  version: '1.1.0',
};
fs.writeFileSync(
  path.join(targetRoot, 'game.config.json'),
  `${JSON.stringify(gameConfig, null, 2)}\n`,
  'utf8',
);

if (!contentOnly) {
  const gameTarget = path.join(targetRoot, 'game');
  const uiTarget = path.join(targetRoot, 'ui');
  const shellTransform = [
    ['@sylvie/content-moonlit', `@sylvie/content-${name}`],
    ['MOONLIT_CONTENT', 'CONTENT'],
    ["'plains_slimes'", "'slime1'"],
  ];

  for (const [sourceDir, targetDir] of [
    [path.join(shellSourceRoot, 'game', 'src'), path.join(gameTarget, 'src')],
    [path.join(shellSourceRoot, 'ui', 'src'), path.join(uiTarget, 'src')],
  ]) {
    if (!fs.existsSync(sourceDir)) {
      console.error(`找不到游戏模板层：${sourceDir}`);
      process.exit(1);
    }
    copyDir(sourceDir, targetDir);
    walk(targetDir, shellTransform);
  }

  for (const [sourceFile, targetFile] of [
    ['game/package.json', 'game/package.json'],
    ['game/tsconfig.json', 'game/tsconfig.json'],
    ['game/eslint.config.js', 'game/eslint.config.js'],
    ['ui/package.json', 'ui/package.json'],
    ['ui/tsconfig.json', 'ui/tsconfig.json'],
    ['ui/eslint.config.js', 'ui/eslint.config.js'],
  ]) {
    const from = path.join(shellSourceRoot, sourceFile);
    const to = path.join(targetRoot, targetFile);
    if (!fs.existsSync(from)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }

  const gamePkgPath = path.join(gameTarget, 'package.json');
  const gamePkg = JSON.parse(fs.readFileSync(gamePkgPath, 'utf8'));
  gamePkg.name = `@sylvie/game-${name}`;
  gamePkg.description = `${displayName} 游戏表现层（Phaser 场景与 RpgBridge，可自由定制）`;
  gamePkg.dependencies = Object.fromEntries(
    Object.entries(gamePkg.dependencies ?? {}).map(([key, value]) => [
      key === '@sylvie/content-moonlit' ? `@sylvie/content-${name}` : key,
      value,
    ]),
  );
  if (gamePkg.scripts) {
    gamePkg.scripts.test = 'vitest run --passWithNoTests';
  }
  fs.writeFileSync(gamePkgPath, `${JSON.stringify(gamePkg, null, 2)}\n`, 'utf8');

  const uiPkgPath = path.join(uiTarget, 'package.json');
  const uiPkg = JSON.parse(fs.readFileSync(uiPkgPath, 'utf8'));
  uiPkg.name = `@sylvie/ui-${name}`;
  uiPkg.description = `${displayName} React 覆盖层（可自由定制主题、布局与组件）`;
  uiPkg.dependencies = Object.fromEntries(
    Object.entries(uiPkg.dependencies ?? {}).map(([key, value]) => [
      key === '@sylvie/content-moonlit' ? `@sylvie/content-${name}` : key,
      value,
    ]),
  );
  fs.writeFileSync(uiPkgPath, `${JSON.stringify(uiPkg, null, 2)}\n`, 'utf8');

  // 复用示例游戏的通用素材子集作为起步占位，避免新项目首次启动缺图
  const gameAssetsTarget = path.join(gameTarget, 'assets');
  const uiAssetsTarget = path.join(uiTarget, 'assets');
  const gameAssetSubdirs = [
    'atlases',
    'backgrounds',
    'battle',
    'characters',
    'enemies',
    'tilesets',
    'ui',
  ];
  for (const dir of gameAssetSubdirs) {
    copyDir(
      path.join(shellSourceRoot, 'game', 'assets', dir),
      path.join(gameAssetsTarget, dir),
    );
  }
  copyDir(
    path.join(shellSourceRoot, 'game', 'assets', 'audio', 'sfx'),
    path.join(gameAssetsTarget, 'audio', 'sfx'),
  );
  fs.mkdirSync(path.join(gameAssetsTarget, 'maps'), { recursive: true });
  fs.copyFileSync(
    path.join(starterDir, 'village.json'),
    path.join(gameAssetsTarget, 'maps', 'village.json'),
  );

  for (const dir of ['icons', 'portraits', 'minigames']) {
    copyDir(
      path.join(shellSourceRoot, 'ui', 'assets', dir),
      path.join(uiAssetsTarget, dir),
    );
  }
  fs.mkdirSync(path.join(uiAssetsTarget, 'minimaps'), { recursive: true });
  fs.copyFileSync(
    path.join(starterDir, 'village-minimap.png'),
    path.join(uiAssetsTarget, 'minimaps', 'village.png'),
  );
  fs.mkdirSync(path.join(uiAssetsTarget, 'cutscenes'), { recursive: true });

  fs.writeFileSync(
    path.join(targetRoot, 'README.md'),
    `# ${displayName}

由 \`pnpm new:game ${name} "${displayName}"\` 生成的完整可运行游戏项目。

## 快速开始

\`\`\`bash
pnpm install
pnpm editor dev map ${name}      # 地图编辑器（可换成 dialogue / sprite / quest / data / achievement / cutscene / minigame）
pnpm game dev ${name}            # 启动桌面游戏
pnpm game validate ${name}       # 内容 + 资源校验
pnpm game build ${name}          # 打包桌面端
\`\`\`

- \`content/src/data/*.json\`：内容数据，可直接用 Web 编辑器维护
- \`content/src/data/content-config.json\`：规则、初始状态、品牌与结局
- \`game/\` 与 \`ui/\`：本作表现层（可自由定制，无需修改 \`packages/\`）
- 详细流程见仓库根目录的 \`docs/内容创作指南.md\`
`,
    'utf8',
  );
}

console.log(`游戏项目已生成：contents/${name}`);
console.log(`  - 内容包：contents/${name}/content`);
if (!contentOnly) {
  console.log(`  - 游戏层：contents/${name}/game`);
  console.log(`  - UI 层 ：contents/${name}/ui`);
  console.log(`  - 配置  ：contents/${name}/game.config.json`);
}
console.log('');

if (!skipInstall) {
  console.log('正在同步 pnpm workspace 依赖 ...');
  const result = spawnSync(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    ['install', '--prefer-offline'],
    { cwd: monorepoRoot, stdio: 'inherit', shell: process.platform === 'win32' },
  );
  if (result.status !== 0) {
    console.warn('pnpm install 未成功完成，请手动在 rpg-monorepo 下执行 pnpm install。');
  }
  console.log('');
}

console.log('下一步：');
console.log(`  pnpm editor dev map ${name}      # 打开地图编辑器（可选 dialogue / sprite / quest / data / achievement / cutscene / minigame）`);
console.log(`  pnpm game dev ${name}            # 启动桌面游戏`);
console.log(`  pnpm game validate ${name}       # 校验内容与资源`);
console.log(`  pnpm game build ${name}          # 打包桌面端`);
