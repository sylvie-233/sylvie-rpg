import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const rpgReactEntry = fileURLToPath(
  new URL('../../packages/rpg-react/src/index.ts', import.meta.url),
);

export default defineConfig({
  plugins: [react()],
  resolve: {
    // 基础 UI 包必须单例，否则图标/立绘 React Context 会被各子包复制
    alias: [{ find: /^@sylvie\/rpg-react$/, replacement: rpgReactEntry }],
    dedupe: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'phaser',
      '@sylvie/rpg-input',
      '@sylvie/rpg-react',
      '@sylvie/rpg-react-battle',
      '@sylvie/rpg-react-dialogue',
      '@sylvie/rpg-react-hud',
      '@sylvie/rpg-react-save',
      '@sylvie/rpg-react-settings',
    ],
  },
});
