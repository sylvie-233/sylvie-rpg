import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  validateContentPack,
} from '@sylvie/rpg-content-tools';
import type { ContentValidationOptions } from '@sylvie/rpg-content-tools';
import { validateFishingConfig } from '@sylvie/rpg-minigame-fishing';

import { CONTENT } from '../src';

const here = path.dirname(fileURLToPath(import.meta.url));
const gameRoot = path.resolve(here, '../..');
const gameAssets = path.join(gameRoot, 'game/assets');
const uiAssets = path.join(gameRoot, 'ui/assets');

const exists = (file: string): boolean => fs.existsSync(file);

const assets: NonNullable<ContentValidationOptions['assets']> = {
  iconExists: (name) => exists(path.join(uiAssets, 'icons', `${name}.png`)),
  portraitExists: (name) => exists(path.join(uiAssets, 'portraits', `${name}.png`)),
  characterSpriteExists: (name) =>
    exists(path.join(gameAssets, 'characters', `${name}.png`)),
  enemySpriteExists: (name) =>
    exists(path.join(gameAssets, 'enemies', `${name}.png`)),
  mapExists: (id) => exists(path.join(gameAssets, 'maps', `${id}.json`)),
  backgroundExists: (name) =>
    exists(path.join(gameAssets, 'backgrounds', `${name}.png`)),
};

const issues = validateContentPack(CONTENT, {
  assets,
  miniGameConfigValidators: {
    fishing: (config, context) => validateFishingConfig(config, context),
  },
});
const errors = issues.filter((issue) => issue.severity === 'error');
const warnings = issues.filter((issue) => issue.severity === 'warning');

for (const issue of issues) {
  console.log(`[${issue.severity}] ${issue.code} ${issue.path}: ${issue.message}`);
}

console.log('');
console.log(
  `内容包「${CONTENT.name}」校验完成：${errors.length} 个错误，${warnings.length} 个警告。`,
);

if (errors.length > 0) {
  process.exitCode = 1;
}
