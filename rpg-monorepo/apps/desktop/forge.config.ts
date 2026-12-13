import path from 'node:path';

import type { ForgeConfig } from '@electron-forge/shared-types';
import { VitePlugin } from '@electron-forge/plugin-vite';
import MakerDeb from '@electron-forge/maker-deb';
import MakerRpm from '@electron-forge/maker-rpm';
import MakerZIP from '@electron-forge/maker-zip';
import MakerNsis from 'electron-forge-maker-nsis';

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    executableName: 'SylvieRpg',
    icon: path.resolve(__dirname, 'assets/icon'),
    // 首次打包时从国内镜像下载 Electron 运行时
    download: {
      mirrorOptions: {
        mirror: 'https://npmmirror.com/mirrors/electron/',
      },
    },
    extraResource: [path.resolve(__dirname, 'assets/icon.png')],
    win32metadata: {
      CompanyName: 'Sylvie',
      FileDescription: '月影物语 · Moonlit Tale',
      ProductName: '月影物语',
    },
  },
  rebuildConfig: {},
  makers: [
    new MakerNsis({
      oneClick: false,
      allowToChangeInstallationDirectory: true,
      perMachine: false,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: '月影物语',
      uninstallDisplayName: '月影物语',
      artifactName: 'SylvieRpg-Setup-${version}.${ext}',
      installerIcon: path.resolve(__dirname, 'assets/icon.ico'),
      uninstallerIcon: path.resolve(__dirname, 'assets/icon.ico'),
      language: '2052',
    }),
    // macOS / Linux 预留：在对应平台执行 pnpm make 时生效
    new MakerZIP({}, ['darwin', 'linux']),
    new MakerDeb({}),
    new MakerRpm({}),
  ],
  plugins: [
    new VitePlugin({
      build: [
        {
          entry: 'src/main.ts',
          config: 'vite.main.config.ts',
          target: 'main',
        },
        {
          entry: 'src/preload.ts',
          config: 'vite.preload.config.ts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
      ],
    }),
  ],
};

export default config;
