import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(here, '../..');
const gameSlug = process.env.SYLVIE_GAME?.trim() || 'moonlit';
const metaPath = path.join(monorepoRoot, 'contents', gameSlug, 'game.config.json');

interface GameMeta {
  name?: string;
  title?: string;
  windowTitle?: string;
  productName?: string;
  appId?: string;
}

function readGameMeta(): GameMeta {
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as GameMeta;
  } catch {
    return {};
  }
}

const meta = readGameMeta();
const appTitle =
  meta.windowTitle ?? meta.title ?? meta.productName ?? meta.name ?? '月影物语 · Moonlit Tale';
const appId = meta.appId ?? `com.sylvie.${gameSlug.replace(/[^a-z0-9]/gi, '') || 'rpg'}`;

export default defineConfig({
  define: {
    __SYLVIE_APP_TITLE__: JSON.stringify(appTitle),
    __SYLVIE_APP_ID__: JSON.stringify(appId),
  },
});
