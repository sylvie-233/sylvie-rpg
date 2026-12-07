import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildContentReferences,
  validateContentPack,
} from '@sylvie/rpg-content-tools';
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

interface TiledObjectLike {
  name?: string;
  type?: string;
  properties?: { name?: string; value?: unknown }[];
}

function propertyValue(object: TiledObjectLike, name: string): string {
  const value = object.properties?.find((entry) => entry.name === name)?.value;
  return typeof value === 'string' ? value : '';
}

function checkMapObjects(content: RpgContentPack): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const mapsDir = path.join(gameAssets, 'maps');
  if (!exists(mapsDir)) {
    return issues;
  }
  const references = buildContentReferences(content);
  const flags = new Set(references.flags);
  const dialogueIds = new Set(Object.keys(content.dialogues));
  const itemIds = new Set(Object.keys(content.items));
  const spawnsByMap = new Map<string, Set<string>>();
  const maps = new Map<string, { layers?: { type?: string; objects?: TiledObjectLike[] }[] }>();

  for (const fileName of fs.readdirSync(mapsDir)) {
    if (!fileName.endsWith('.json')) {
      continue;
    }
    const mapId = fileName.replace(/\.json$/i, '');
    try {
      const map = JSON.parse(
        fs.readFileSync(path.join(mapsDir, fileName), 'utf8'),
      ) as { layers?: { type?: string; objects?: TiledObjectLike[] }[] };
      maps.set(mapId, map);
      const spawns = new Set<string>();
      for (const layer of map.layers ?? []) {
        if (layer.type !== 'objectgroup') {
          continue;
        }
        for (const object of layer.objects ?? []) {
          if (object.type === 'spawn' && object.name) {
            spawns.add(object.name);
          }
        }
      }
      spawnsByMap.set(mapId, spawns);
    } catch {
      issues.push({
        severity: 'error',
        code: 'map.parse',
        path: `maps.${mapId}`,
        message: `地图 JSON 解析失败：${fileName}`,
      });
    }
  }

  const add = (
    severity: 'error' | 'warning',
    code: string,
    mapId: string,
    objectName: string,
    message: string,
  ): void => {
    issues.push({
      severity,
      code,
      path: `maps.${mapId}.objects.${objectName || '(未命名)'}`,
      message,
    });
  };

  for (const [mapId, map] of maps) {
    const names = new Map<string, number>();
    for (const layer of map.layers ?? []) {
      if (layer.type !== 'objectgroup') {
        continue;
      }
      for (const object of layer.objects ?? []) {
        const objectName = object.name ?? '';
        names.set(objectName, (names.get(objectName) ?? 0) + 1);
        if (!objectName) {
          add('error', 'map.object.name', mapId, objectName, '对象名不能为空');
        }
        if (object.type === 'npc') {
          const dialogue = propertyValue(object, 'dialogue');
          if (dialogue && !dialogueIds.has(dialogue)) {
            add('error', 'map.npc.dialogue', mapId, objectName, `NPC 对话不存在：${dialogue}`);
          }
          const hideFlag = propertyValue(object, 'hideFlag');
          if (hideFlag && !flags.has(hideFlag)) {
            add(
              'warning',
              'map.npc.flag',
              mapId,
              objectName,
              `hideFlag 未在内容包中出现：${hideFlag}`,
            );
          }
        } else if (object.type === 'chest') {
          const itemId = propertyValue(object, 'itemId');
          if (!itemId) {
            add('error', 'map.chest.item', mapId, objectName, '宝箱未设置 itemId');
          } else if (!itemIds.has(itemId)) {
            add('error', 'map.chest.item', mapId, objectName, `宝箱物品不存在：${itemId}`);
          }
        } else if (object.type === 'transition') {
          const targetMap = propertyValue(object, 'targetMap');
          const targetSpawn = propertyValue(object, 'targetSpawn');
          if (!targetMap) {
            add('error', 'map.transition.target', mapId, objectName, '传送区域未设置 targetMap');
          } else if (!content.maps[targetMap]) {
            add(
              'error',
              'map.transition.target',
              mapId,
              objectName,
              `目标地图不存在：${targetMap}`,
            );
          } else if (!targetSpawn) {
            add(
              'error',
              'map.transition.spawn',
              mapId,
              objectName,
              `未设置目标出生点：${targetMap}`,
            );
          } else if (!spawnsByMap.get(targetMap)?.has(targetSpawn)) {
            add(
              'error',
              'map.transition.spawn',
              mapId,
              objectName,
              `目标地图 ${targetMap} 没有出生点：${targetSpawn}`,
            );
          }
          const requiresFlag = propertyValue(object, 'requiresFlag');
          if (requiresFlag && !flags.has(requiresFlag)) {
            add(
              'warning',
              'map.transition.flag',
              mapId,
              objectName,
              `requiresFlag 未在内容包中出现：${requiresFlag}`,
            );
          }
        }
      }
    }
    for (const [name, count] of names) {
      if (name && count > 1) {
        add('error', 'map.object.duplicate', mapId, name, `对象名重复 ${count} 次`);
      }
    }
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
  issues.push(...checkMapObjects(content));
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
