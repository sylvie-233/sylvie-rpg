import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateContentPack } from '@sylvie/rpg-content-tools';
import type { ContentIssue, ContentValidationOptions } from '@sylvie/rpg-content-tools';
import { parseContentPack } from '@sylvie/rpg-content-tools/schema';
import type { RpgContentPack } from '@sylvie/types';

import { MOONLIT_CONTENT } from '../src';

const here = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(here, '../../../..');
const iconDir = path.join(monorepoRoot, 'contents/moonlit/ui/assets/icons');
const portraitDir = path.join(monorepoRoot, 'contents/moonlit/ui/assets/portraits');
const gameAssets = path.join(monorepoRoot, 'contents/moonlit/game/assets');

function exists(file: string): boolean {
  return fs.existsSync(file);
}

const assetChecks: NonNullable<ContentValidationOptions['assets']> = {
  iconExists: (name) => exists(path.join(iconDir, `${name}.png`)),
  portraitExists: (name) => exists(path.join(portraitDir, `${name}.png`)),
  characterSpriteExists: (name) =>
    exists(path.join(gameAssets, 'characters', `${name}.png`)),
  enemySpriteExists: (name) => exists(path.join(gameAssets, 'enemies', `${name}.png`)),
  mapExists: (id) => exists(path.join(gameAssets, 'maps', `${id}.json`)),
  backgroundExists: (name) => exists(path.join(gameAssets, 'backgrounds', `${name}.png`)),
};

function checkInitialSpawn(content: RpgContentPack): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const initialMapFile = path.join(gameAssets, 'maps', `${content.initial.mapId}.json`);
  if (!exists(initialMapFile)) {
    return issues;
  }
  try {
    const map = JSON.parse(fs.readFileSync(initialMapFile, 'utf8')) as {
      layers?: { type?: string; objects?: { name?: string; type?: string }[] }[];
    };
    const objectLayer = map.layers?.find((layer) => layer.type === 'objectgroup');
    const spawn = objectLayer?.objects?.find(
      (object) => object.type === 'spawn' && object.name === content.initial.spawn,
    );
    if (!spawn) {
      issues.push({
        severity: 'error',
        code: 'initial.spawn',
        path: 'initial.spawn',
        message: `地图 ${content.initial.mapId} 中不存在出生点：${content.initial.spawn}`,
      });
    }
  } catch {
    issues.push({
      severity: 'error',
      code: 'map.parse',
      path: `maps.${content.initial.mapId}`,
      message: '地图 JSON 解析失败',
    });
  }
  return issues;
}

const fileIndex = process.argv.indexOf('--file');
const jsonFile = fileIndex >= 0 ? process.argv[fileIndex + 1] : undefined;
let content: RpgContentPack | null = null;
let issues: ContentIssue[] = [];
let label = '';

if (jsonFile) {
  label = jsonFile;
  try {
    const input = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), jsonFile), 'utf8'),
    ) as unknown;
    const parsed = parseContentPack(input, { assets: assetChecks });
    content = parsed.content;
    issues = parsed.issues;
  } catch (error) {
    issues.push({
      severity: 'error',
      code: 'file',
      path: jsonFile,
      message: `无法读取或解析 JSON 内容包：${error instanceof Error ? error.message : String(error)}`,
    });
  }
} else {
  content = MOONLIT_CONTENT;
  label = MOONLIT_CONTENT.name;
  issues = validateContentPack(MOONLIT_CONTENT, { assets: assetChecks });
}

if (content) {
  issues.push(...checkInitialSpawn(content));
}

const errors = issues.filter((issue) => issue.severity === 'error');
const warnings = issues.filter((issue) => issue.severity === 'warning');

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ source: label, errors, warnings }, null, 2));
} else {
  for (const issue of issues) {
    console.log(`[${issue.severity}] ${issue.code} ${issue.path}: ${issue.message}`);
  }
  console.log('');
  console.log(`内容包「${label}」校验完成：${errors.length} 个错误，${warnings.length} 个警告。`);
}

if (errors.length > 0) {
  process.exitCode = 1;
}
