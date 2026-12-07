import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateContentPack } from '@sylvie/rpg-content-tools';

import { MOONLIT_CONTENT } from '../src';

const here = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(here, '../../..');
const iconDir = path.join(monorepoRoot, 'packages/ui/assets/icons');
const portraitDir = path.join(monorepoRoot, 'packages/ui/assets/portraits');
const gameAssets = path.join(monorepoRoot, 'packages/game/assets');

function exists(file: string): boolean {
  return fs.existsSync(file);
}

const issues = validateContentPack(MOONLIT_CONTENT, {
  assets: {
    iconExists: (name) => exists(path.join(iconDir, `${name}.png`)),
    portraitExists: (name) => exists(path.join(portraitDir, `${name}.png`)),
    characterSpriteExists: (name) =>
      exists(path.join(gameAssets, 'characters', `${name}.png`)),
    enemySpriteExists: (name) => exists(path.join(gameAssets, 'enemies', `${name}.png`)),
    mapExists: (id) => exists(path.join(gameAssets, 'maps', `${id}.json`)),
    backgroundExists: (name) => exists(path.join(gameAssets, 'backgrounds', `${name}.png`)),
  },
});

// 初始出生点是否存在
const initialMapFile = path.join(
  gameAssets,
  'maps',
  `${MOONLIT_CONTENT.initial.mapId}.json`,
);
if (exists(initialMapFile)) {
  try {
    const map = JSON.parse(fs.readFileSync(initialMapFile, 'utf8')) as {
      layers?: { type?: string; objects?: { name?: string; type?: string }[] }[];
    };
    const objectLayer = map.layers?.find((layer) => layer.type === 'objectgroup');
    const spawn = objectLayer?.objects?.find(
      (object) =>
        object.type === 'spawn' && object.name === MOONLIT_CONTENT.initial.spawn,
    );
    if (!spawn) {
      issues.push({
        severity: 'error',
        code: 'initial.spawn',
        path: 'initial.spawn',
        message: `地图 ${MOONLIT_CONTENT.initial.mapId} 中不存在出生点：${MOONLIT_CONTENT.initial.spawn}`,
      });
    }
  } catch {
    issues.push({
      severity: 'error',
      code: 'map.parse',
      path: `maps.${MOONLIT_CONTENT.initial.mapId}`,
      message: '地图 JSON 解析失败',
    });
  }
}

const errors = issues.filter((issue) => issue.severity === 'error');
const warnings = issues.filter((issue) => issue.severity === 'warning');

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ errors, warnings }, null, 2));
} else {
  for (const issue of issues) {
    console.log(`[${issue.severity}] ${issue.code} ${issue.path}: ${issue.message}`);
  }
  console.log('');
  console.log(
    `内容包「${MOONLIT_CONTENT.name}」校验完成：${errors.length} 个错误，${warnings.length} 个警告。`,
  );
}

if (errors.length > 0) {
  process.exitCode = 1;
}
