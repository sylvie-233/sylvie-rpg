import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  collectContentAssets,
  isPlaceholderAsset,
} from '@sylvie/rpg-content-tools';
import type { ContentAssetRef } from '@sylvie/rpg-content-tools';
import { createPlaceholderPng } from '@sylvie/rpg-content-tools/png';

import { CONTENT } from '../src';

const here = path.dirname(fileURLToPath(import.meta.url));
const gameRoot = path.resolve(here, '../..');
const contentsRoot = path.resolve(gameRoot, '..');
const gameSlug = path.basename(gameRoot);

const generate = process.argv.includes('--generate');
const asJson = process.argv.includes('--json');
const kindIndex = process.argv.indexOf('--kind');
const kindFilter = kindIndex >= 0 ? process.argv[kindIndex + 1] : undefined;

const assets = collectContentAssets(CONTENT, { game: gameSlug }).filter(
  (asset) => !kindFilter || asset.kind === kindFilter,
);

function isMissing(asset: ContentAssetRef): boolean {
  return !fs.existsSync(path.join(contentsRoot, asset.path));
}

const missing = assets.filter(isMissing);
const generated: ContentAssetRef[] = [];
const unsupported: ContentAssetRef[] = [];

if (generate) {
  for (const asset of missing) {
    if (!isPlaceholderAsset(asset.kind)) {
      unsupported.push(asset);
      continue;
    }
    const target = path.join(contentsRoot, asset.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, createPlaceholderPng(asset.kind, asset.name));
    generated.push(asset);
  }
}

const remaining = assets.filter(isMissing);

function grouped(list: ContentAssetRef[]): Record<string, ContentAssetRef[]> {
  const groups: Record<string, ContentAssetRef[]> = {};
  for (const asset of list) {
    (groups[asset.kind] ??= []).push(asset);
  }
  return groups;
}

if (asJson) {
  console.log(JSON.stringify({ total: assets.length, generated, unsupported, missing: remaining }, null, 2));
} else {
  console.log(`资源清单：${assets.length} 项（图标 / 立绘 / 角色 / 敌人 / 背景 / 地图）`);
  for (const [kind, list] of Object.entries(grouped(assets))) {
    console.log(`  ${kind}: ${list.length}`);
  }
  console.log('');
  if (generate) {
    if (generated.length > 0) {
      console.log(`已生成 ${generated.length} 张占位图：`);
      for (const asset of generated) {
        console.log(`  + ${asset.path}`);
      }
    } else {
      console.log('没有缺少的图片资源，未生成占位图。');
    }
    if (unsupported.length > 0) {
      console.log('');
      console.log(`以下 ${unsupported.length} 项无法生成占位图（需要 Tiled JSON）：`);
      for (const asset of unsupported) {
        console.log(`  - ${asset.path}（${asset.sources.join(', ')}）`);
      }
    }
    console.log('');
  }
  if (remaining.length === 0) {
    console.log('资源检查完成：没有缺失资源。');
  } else {
    console.log(`资源检查：缺少 ${remaining.length} 项。`);
    for (const [kind, list] of Object.entries(grouped(remaining))) {
      console.log('');
      console.log(`[${kind}] ${list.length} 项`);
      for (const asset of list) {
        console.log(`  - ${asset.path}`);
        console.log(`      引用：${asset.sources.join(', ')}`);
      }
    }
    if (!generate) {
      console.log('');
      console.log('可执行 pnpm --filter <content-package> assets:placeholders 生成图片占位图。');
    }
  }
}

if (!generate && remaining.length > 0) {
  process.exitCode = 1;
}
