/* global window */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { _electron as electron } from 'playwright-core';

const exe =
  process.env.SYLVIE_E2E_EXE ??
  path.resolve('out/月影物语-win32-x64/SylvieRpg.exe');

if (!fs.existsSync(exe)) {
  console.error(`未找到打包产物：${exe}\n请先运行 pnpm build:desktop。`);
  process.exit(1);
}

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sylvie-e2e-'));
let app;

try {
  app = await electron.launch({
    executablePath: exe,
    args: [`--user-data-dir=${userData}`],
  });
  const page = await app.firstWindow();
  await page.waitForSelector('text=新的旅程', { timeout: 20000 });
  assert.match(await page.title(), /月影物语/);
  await page.waitForFunction(
    () => window.__sylvieGame?.textures.exists('bg-title'),
    null,
    { timeout: 10000 },
  );
  assert.equal(
    await page.evaluate(() => window.__sylvieGame?.textures.exists('bg-title')),
    true,
    '标题场景背景纹理 bg-title 应在启动阶段加载',
  );

  await page.getByRole('button', { name: '新的旅程' }).click();
  await page.waitForSelector('.rpg-hud', { timeout: 20000 });
  await page.waitForFunction(() => Boolean(window.__sylvieBridge));

  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'explore',
  );

  await page.evaluate(() => window.__sylvieBridge.setLocale('en'));
  await page.waitForTimeout(300);
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().settings.localeId),
    'en',
  );
  assert.equal(
    await page.locator('.rpg-hud-location strong').textContent(),
    'Kazami Village',
    '英文模式应翻译内容快照中的地名',
  );
  assert.match(
    (await page.locator('.rpg-hud-menu').textContent()) ?? '',
    /Menu/,
    '英文模式应翻译 HUD 按钮',
  );
  await page.evaluate(() => window.__sylvieBridge.setLocale('zh-CN'));
  await page.waitForTimeout(200);
  assert.equal(
    await page.locator('.rpg-hud-location strong').textContent(),
    '风见村',
  );

  const saved = await page.evaluate(() => window.__sylvieBridge.saveGame(1));
  assert.equal(saved, true, '存档槽 1 应写入成功');

  await page.evaluate(() => window.__sylvieBridge.returnToTitle());
  await page.waitForSelector('text=新的旅程', { timeout: 10000 });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'title',
  );

  const loaded = await page.evaluate(() => window.__sylvieBridge.loadGame(1));
  assert.equal(loaded, true, '存档槽 1 应读取成功');
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'explore',
  );

  await page.evaluate(() =>
    window.__sylvieBridge.debugEnterMap('forest', 'from_plains'),
  );
  await page.waitForTimeout(600);
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mapId),
    'forest',
  );

  await page.evaluate(() => {
    window.__sylvieBridge.debugSetFlag('star_echo_cleared');
    window.__sylvieBridge.debugEnterMap('star_sanctum', 'from_lake');
  });
  await page.waitForTimeout(600);
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mapId),
    'star_sanctum',
  );
  assert.equal(
    await page.evaluate(() =>
      window.__sylvieGame?.cache.tilemap.exists('star_sanctum'),
    ),
    true,
    '隐藏圣所地图应按需加载 Tiled JSON',
  );

  await page.evaluate(() =>
    window.__sylvieBridge.debugStartDialogue('villager'),
  );
  await page.waitForSelector('.rpg-dialogue-layer', { timeout: 10000 });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'dialogue',
  );

  await page.evaluate(() =>
    window.__sylvieBridge.debugOpenShop('village_shop'),
  );
  await page.waitForSelector('.rpg-shop-layer', { timeout: 10000 });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'shop',
  );
  await page.evaluate(() => window.__sylvieBridge.closeShop());
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'explore',
  );

  assert.equal(
    await page.evaluate(() => window.__sylvieGame?.textures.exists('bg-plains')),
    false,
    '探索阶段不应预载战斗背景',
  );

  await page.evaluate(() =>
    window.__sylvieBridge.debugStartBattle('plains_slimes'),
  );
  await page.waitForTimeout(600);
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'battle',
  );
  await page.waitForSelector('.rpg-battle-layer', { timeout: 10000 });
  for (const texture of ['bg-plains', 'slime', 'battle-hero']) {
    assert.equal(
      await page.evaluate((key) => window.__sylvieGame?.textures.exists(key), texture),
      true,
      `战斗应按需加载纹理：${texture}`,
    );
  }

  await page.evaluate(() => window.__sylvieBridge.debugTriggerEnding());
  await page.waitForSelector('.rpg-ending-layer', { timeout: 10000 });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'ending',
  );

  console.log(
    'E2E 冒烟通过：标题 → 新游戏 → 中英切换 → 存档 → 回标题 → 读档 → 切换地图 → 隐藏圣所 → 对话 → 商店 → 战斗（按需纹理）→ 结局',
  );
} finally {
  await app?.close().catch(() => undefined);
  fs.rmSync(userData, { recursive: true, force: true });
}
