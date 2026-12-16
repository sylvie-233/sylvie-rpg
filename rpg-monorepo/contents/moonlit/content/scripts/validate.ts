import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildContentReferences,
  isValidAtlasKey,
  readPngDimensions,
  validateAtlasDocument,
  validateContentPack,
} from '@sylvie/rpg-content-tools';
import type {
  AtlasDocument,
  ContentIssue,
  ContentValidationOptions,
} from '@sylvie/rpg-content-tools';
import { parseContentPack } from '@sylvie/rpg-content-tools/schema';
import { validateDiceConfig } from '@sylvie/rpg-minigame-dice';
import { validateFishingConfig } from '@sylvie/rpg-minigame-fishing';
import type { RpgContentPack } from '@sylvie/types';

import { MOONLIT_CONTENT } from '../src';

const here = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(here, '../../../..');
const iconDir = path.join(monorepoRoot, 'contents/moonlit/ui/assets/icons');
const portraitDir = path.join(monorepoRoot, 'contents/moonlit/ui/assets/portraits');
const gameAssets = path.join(monorepoRoot, 'contents/moonlit/game/assets');
const cutsceneAssets = path.join(monorepoRoot, 'contents/moonlit/ui/assets/cutscenes');

function exists(file: string): boolean {
  return fs.existsSync(file);
}

function cutsceneMediaExists(
  kind: 'video' | 'image',
  name: string,
): boolean {
  if (/^(data:|blob:|https?:)/i.test(name)) {
    return true;
  }
  const base = path.basename(name);
  if (base !== name) {
    return false;
  }
  const videoExts = ['.webm', '.mp4'];
  const imageExts = ['.png', '.jpg', '.jpeg', '.webp'];
  const extensions = kind === 'video' ? videoExts : imageExts;
  if (extensions.some((extension) => base.toLowerCase().endsWith(extension))) {
    return exists(path.join(cutsceneAssets, base));
  }
  return extensions.some((extension) => exists(path.join(cutsceneAssets, `${base}${extension}`)));
}

const assetChecks: NonNullable<ContentValidationOptions['assets']> = {
  iconExists: (name) => exists(path.join(iconDir, `${name}.png`)),
  portraitExists: (name) => exists(path.join(portraitDir, `${name}.png`)),
  characterSpriteExists: (name) =>
    exists(path.join(gameAssets, 'characters', `${name}.png`)),
  enemySpriteExists: (name) => exists(path.join(gameAssets, 'enemies', `${name}.png`)),
  mapExists: (id) => exists(path.join(gameAssets, 'maps', `${id}.json`)),
  backgroundExists: (name) => exists(path.join(gameAssets, 'backgrounds', `${name}.png`)),
  cutsceneVideoExists: (name) => cutsceneMediaExists('video', name),
  cutsceneImageExists: (name) => cutsceneMediaExists('image', name),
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
  const miniGameIds = new Set(Object.keys(content.miniGames ?? {}));
  const encounterIds = new Set(Object.keys(content.encounters));
  const cutsceneIds = new Set(Object.keys(content.cutscenes ?? {}));
  const weatherIds = new Set(Object.keys(content.rules.weather?.weathers ?? {}));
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
        } else if (object.type === 'minigame') {
          const minigameId = propertyValue(object, 'minigameId');
          if (!minigameId) {
            add('error', 'map.minigame.id', mapId, objectName, '小游戏对象未设置 minigameId');
          } else if (!miniGameIds.has(minigameId)) {
            add(
              'error',
              'map.minigame.id',
              mapId,
              objectName,
              `小游戏不存在：${minigameId}`,
            );
          }
          const hideFlag = propertyValue(object, 'hideFlag');
          if (hideFlag && !flags.has(hideFlag)) {
            add(
              'warning',
              'map.minigame.flag',
              mapId,
              objectName,
              `hideFlag 未在内容包中出现：${hideFlag}`,
            );
          }
        } else if (object.type === 'gather' || object.type === 'breakable') {
          const itemId = propertyValue(object, 'itemId');
          const label = object.type === 'gather' ? '采集点' : '可破坏物';
          if (!itemId) {
            add('error', 'map.resource.item', mapId, objectName, `${label}未设置 itemId`);
          } else if (!itemIds.has(itemId)) {
            add('error', 'map.resource.item', mapId, objectName, `${label}物品不存在：${itemId}`);
          }
          const weather = propertyValue(object, 'requiresWeather').trim();
          if (weather) {
            for (const weatherId of weather.split(',').map((entry) => entry.trim()).filter(Boolean)) {
              if (!weatherIds.has(weatherId)) {
                add('warning', 'map.weather', mapId, objectName, `${label}限定天气不存在：${weatherId}`);
              }
            }
          }
        } else if (object.type === 'waystone') {
          const weather = propertyValue(object, 'requiresWeather').trim();
          if (weather) {
            for (const weatherId of weather.split(',').map((entry) => entry.trim()).filter(Boolean)) {
              if (!weatherIds.has(weatherId)) {
                add('warning', 'map.weather', mapId, objectName, `传送石限定天气不存在：${weatherId}`);
              }
            }
          }
        } else if (object.type === 'secret') {
          const itemId = propertyValue(object, 'itemId').trim();
          if (itemId && !itemIds.has(itemId)) {
            add('error', 'map.secret.item', mapId, objectName, `隐藏之处奖励物品不存在：${itemId}`);
          }
        } else if (object.type === 'field_enemy') {
          const encounterId = propertyValue(object, 'encounterId').trim();
          if (!encounterId) {
            add('error', 'map.enemy.encounter', mapId, objectName, '明雷敌人未设置 encounterId');
          } else if (!encounterIds.has(encounterId)) {
            add('error', 'map.enemy.encounter', mapId, objectName, `明雷敌人遭遇不存在：${encounterId}`);
          }
          const weather = propertyValue(object, 'requiresWeather').trim();
          if (weather) {
            for (const weatherId of weather.split(',').map((entry) => entry.trim()).filter(Boolean)) {
              if (!weatherIds.has(weatherId)) {
                add('warning', 'map.weather', mapId, objectName, `明雷敌人限定天气不存在：${weatherId}`);
              }
            }
          }
        } else if (object.type === 'area_trigger') {
          const cutsceneId = propertyValue(object, 'cutsceneId').trim();
          const encounterId = propertyValue(object, 'encounterId').trim();
          if (cutsceneId && !cutsceneIds.has(cutsceneId)) {
            add('error', 'map.area.cutscene', mapId, objectName, `区域事件演出不存在：${cutsceneId}`);
          }
          if (encounterId && !encounterIds.has(encounterId)) {
            add('error', 'map.area.encounter', mapId, objectName, `区域事件遭遇不存在：${encounterId}`);
          }
          const weather = propertyValue(object, 'requiresWeather').trim();
          if (weather) {
            for (const weatherId of weather.split(',').map((entry) => entry.trim()).filter(Boolean)) {
              if (!weatherIds.has(weatherId)) {
                add('warning', 'map.weather', mapId, objectName, `区域事件限定天气不存在：${weatherId}`);
              }
            }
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

interface AtlasAssetInfo {
  name: string;
  doc: AtlasDocument | null;
  frameNames: Set<string>;
  runtimeAnimationKeys: Set<string>;
}

function baseNamesIn(dir: string, extension: string): Set<string> {
  const result = new Set<string>();
  if (!exists(dir)) {
    return result;
  }
  for (const fileName of fs.readdirSync(dir)) {
    if (fileName.endsWith(extension)) {
      result.add(fileName.slice(0, -extension.length));
    }
  }
  return result;
}

function checkAtlasAssets(): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const atlasDir = path.join(gameAssets, 'atlases');
  const add = (
    severity: 'error' | 'warning',
    code: string,
    atlasName: string,
    message: string,
  ): void => {
    issues.push({
      severity,
      code,
      path: `assets.atlases.${atlasName || '(未命名)'}`,
      message,
    });
  };
  const jsonNames = baseNamesIn(atlasDir, '.json');
  const pngNames = baseNamesIn(atlasDir, '.png');
  const atlasNames = [...new Set([...jsonNames, ...pngNames])].sort();
  const atlasInfos = new Map<string, AtlasAssetInfo>();

  for (const name of atlasNames) {
    const hasJson = jsonNames.has(name);
    const hasPng = pngNames.has(name);
    if (!isValidAtlasKey(name)) {
      add(
        'error',
        'atlas.name',
        name,
        `图集文件名不合法：${name}（仅允许字母、数字、下划线和短横线）`,
      );
    }
    if (!hasJson) {
      add('error', 'atlas.pair', name, `图集缺少同名 JSON 文件：${name}.json`);
    }
    if (!hasPng) {
      add('error', 'atlas.pair', name, `图集缺少同名 PNG 文件：${name}.png`);
    }

    let doc: AtlasDocument | null = null;
    const frameNames = new Set<string>();
    const runtimeAnimationKeys = new Set<string>();
    if (hasJson) {
      try {
        const raw = JSON.parse(
          fs.readFileSync(path.join(atlasDir, `${name}.json`), 'utf8'),
        ) as unknown;
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          doc = raw as AtlasDocument;
          for (const issue of validateAtlasDocument(doc)) {
            add(
              issue.severity,
              issue.code ? `atlas.${issue.code}` : 'atlas.document',
              name,
              issue.message,
            );
          }
          const frames = doc.frames && typeof doc.frames === 'object' ? doc.frames : {};
          for (const frameName of Object.keys(frames)) {
            frameNames.add(frameName);
          }
          const animations =
            doc.animations && typeof doc.animations === 'object' ? doc.animations : {};
          for (const animationName of Object.keys(animations)) {
            const runtimeKey = `${name}-${animationName}`;
            runtimeAnimationKeys.add(runtimeKey);
            if (!isValidAtlasKey(runtimeKey)) {
              add(
                'error',
                'atlas.animationKey',
                name,
                `动画运行时 key 不合法：${runtimeKey}`,
              );
            }
          }
          const metaImage =
            doc.meta && typeof doc.meta.image === 'string' ? doc.meta.image.trim() : '';
          if (metaImage && metaImage !== `${name}.png`) {
            add(
              'error',
              'atlas.image',
              name,
              `meta.image 应为 ${name}.png，实际为 ${metaImage}`,
            );
          }
        } else {
          add('error', 'atlas.parse', name, '图集 JSON 顶层必须是对象');
        }
      } catch (error) {
        add(
          'error',
          'atlas.parse',
          name,
          `图集 JSON 解析失败：${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    if (hasPng) {
      try {
        const bytes = fs.readFileSync(path.join(atlasDir, `${name}.png`));
        const dimensions = readPngDimensions(bytes);
        if (!dimensions) {
          add('error', 'atlas.png', name, 'PNG 签名或 IHDR 头无效');
        } else if (
          doc &&
          doc.meta &&
          doc.meta.size &&
          (doc.meta.size.w !== dimensions.width ||
            doc.meta.size.h !== dimensions.height)
        ) {
          add(
            'error',
            'atlas.size',
            name,
            `PNG 尺寸 ${dimensions.width}×${dimensions.height} 与 meta.size ${doc.meta.size.w}×${doc.meta.size.h} 不一致`,
          );
        }
      } catch (error) {
        add(
          'error',
          'atlas.png',
          name,
          `无法读取 PNG：${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    atlasInfos.set(name, { name, doc, frameNames, runtimeAnimationKeys });
  }

  const mapsDir = path.join(gameAssets, 'maps');
  const characterSprites = baseNamesIn(path.join(gameAssets, 'characters'), '.png');
  const enemySprites = baseNamesIn(path.join(gameAssets, 'enemies'), '.png');
  if (!exists(mapsDir)) {
    return issues;
  }
  for (const fileName of fs.readdirSync(mapsDir)) {
    if (!fileName.endsWith('.json')) {
      continue;
    }
    const mapId = fileName.replace(/\.json$/i, '');
    let map: { layers?: { type?: string; objects?: TiledObjectLike[] }[] };
    try {
      map = JSON.parse(
        fs.readFileSync(path.join(mapsDir, fileName), 'utf8'),
      ) as typeof map;
    } catch {
      // 地图 JSON 解析错误已由 checkMapObjects 报告
      continue;
    }
    for (const layer of map.layers ?? []) {
      if (layer.type !== 'objectgroup') {
        continue;
      }
      for (const object of layer.objects ?? []) {
        if (object.type !== 'npc') {
          continue;
        }
        const objectName = object.name ?? '(未命名)';
        const sprite = propertyValue(object, 'sprite') || 'villager';
        const animation = propertyValue(object, 'animation');
        const frame = propertyValue(object, 'frame');
        const push = (
          code: string,
          message: string,
          severity: 'error' | 'warning' = 'error',
        ): void => {
          issues.push({
            severity,
            code,
            path: `maps.${mapId}.objects.${objectName}`,
            message,
          });
        };
        if (sprite.startsWith('enemy:')) {
          const enemyName = sprite.slice('enemy:'.length);
          if (!enemySprites.has(enemyName)) {
            push('map.npc.sprite', `NPC 敌人贴图不存在：${sprite}`);
          }
          continue;
        }
        const atlas = atlasInfos.get(sprite);
        if (atlas) {
          if (frame && atlas.doc && !atlas.frameNames.has(frame)) {
            push('map.npc.frame', `NPC 帧不存在于图集 ${sprite}：${frame}`);
          }
          if (
            animation &&
            atlas.doc &&
            !atlas.runtimeAnimationKeys.has(animation)
          ) {
            push(
              'map.npc.animation',
              `NPC 动画 key 不存在于图集 ${sprite}：${animation}（应为 ${sprite}-<动画名>）`,
            );
          }
          continue;
        }
        if (!characterSprites.has(sprite)) {
          push(
            'map.npc.sprite',
            `NPC 贴图不存在：${sprite}（既不是角色/敌人 PNG，也不是图集）`,
          );
        }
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
  issues = validateContentPack(MOONLIT_CONTENT, {
    assets: assetChecks,
    miniGameConfigValidators: {
      fishing: (config, context) => validateFishingConfig(config, context),
      dice: (config) => validateDiceConfig(config),
    },
  });
}

if (content) {
  issues.push(...checkInitialSpawn(content));
  issues.push(...checkMapObjects(content));
  issues.push(...checkAtlasAssets());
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
