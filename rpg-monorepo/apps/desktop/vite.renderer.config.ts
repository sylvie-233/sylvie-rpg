import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(here, '../..');
const gameSlug = process.env.SYLVIE_GAME?.trim() || 'moonlit';
const gameRoot = path.join(monorepoRoot, 'contents', gameSlug);
const gameEntry = path.join(gameRoot, 'game/src/index.ts');
const uiEntry = path.join(gameRoot, 'ui/src/index.ts');
const uiStyles = path.join(gameRoot, 'ui/src/styles.css');

if (!fs.existsSync(gameEntry)) {
  throw new Error(
    `找不到游戏表现层：${gameEntry}（SYLVIE_GAME=${gameSlug}）。请检查 contents/${gameSlug}/game/src/index.ts`,
  );
}
if (!fs.existsSync(uiEntry)) {
  throw new Error(
    `找不到游戏 UI 层：${uiEntry}（SYLVIE_GAME=${gameSlug}）。请检查 contents/${gameSlug}/ui/src/index.ts`,
  );
}

const rpgReactEntry = path.resolve(monorepoRoot, 'packages/rpg-react/src/index.ts');

export default defineConfig({
  plugins: [react()],
  resolve: {
    // 桌面端通过 SYLVIE_GAME 选择目标游戏层；@sylvie/game 与 @sylvie/ui 指向对应内容目录，无需改 App.tsx。
    alias: [
      { find: /^@sylvie\/ui\/styles\.css$/, replacement: uiStyles },
      { find: /^@sylvie\/ui$/, replacement: uiEntry },
      { find: /^@sylvie\/game$/, replacement: gameEntry },
      // 基础 UI 包必须单例，否则图标/立绘 React Context 会被各子包复制
      { find: /^@sylvie\/rpg-react$/, replacement: rpgReactEntry },
    ],
    dedupe: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'phaser',
      '@sylvie/rpg-input',
      '@sylvie/rpg-react',
      '@sylvie/rpg-react-battle',
      '@sylvie/rpg-react-cutscene',
      '@sylvie/rpg-react-dialogue',
      '@sylvie/rpg-react-hud',
      '@sylvie/rpg-react-save',
      '@sylvie/rpg-react-settings',
    ],
  },
});
