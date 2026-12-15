/* global window, document */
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

  // 剧情演出：旗帜触发视频演出，可跳过并恢复探索模式
  await page.evaluate(() => window.__sylvieBridge.debugSetFlag('treant_defeated'));
  await page.waitForSelector('[data-testid="rpg-cutscene"][data-step-type="video"]', {
    timeout: 10000,
  });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'cutscene',
    '旗帜触发后应进入剧情演出模式',
  );
  assert.equal(
    await page.locator('[data-testid="cutscene-video"]').count(),
    1,
    '视频步骤应渲染 video 元素',
  );
  const videoInfo = await page.evaluate(() => {
    const video = document.querySelector('[data-testid="cutscene-video"]');
    return video
      ? {
          src: video.getAttribute('src') ?? '',
          error: video.error?.code ?? null,
        }
      : null;
  });
  assert.match(videoInfo?.src ?? '', /\.webm/i, '剧情视频资源应由 Vite 解析为可播放 URL');
  assert.equal(videoInfo?.error, null, '打包后的剧情视频应能正常加载');
  await page.locator('[data-testid="cutscene-skip"]').click();
  await page.waitForSelector('[data-testid="rpg-cutscene"]', {
    state: 'detached',
    timeout: 10000,
  });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'explore',
    '跳过演出后应恢复探索模式',
  );

  // 成就解锁触发图片演出
  await page.evaluate(() =>
    window.__sylvieBridge.debugSetFlag('star_sanctum_entered'),
  );
  await page.waitForSelector('[data-testid="rpg-cutscene"][data-step-type="image"]', {
    timeout: 10000,
  });
  assert.equal(
    await page.evaluate(() =>
      window.__sylvieBridge.getState().cutscene?.id,
    ),
    'star_sanctum_found',
  );
  await page.locator('[data-testid="cutscene-skip"]').click();
  await page.waitForSelector('[data-testid="rpg-cutscene"]', {
    state: 'detached',
    timeout: 10000,
  });

  // 完整执行镜头命令与 world.refresh（通过手动推进代替等待视频时长）
  await page.evaluate(() =>
    window.__sylvieBridge.debugStartCutscene('treant_falls'),
  );
  await page.waitForSelector('[data-testid="rpg-cutscene"][data-step-type="video"]', {
    timeout: 10000,
  });
  await page.evaluate(() => window.__sylvieBridge.advanceCutscene());
  await page.waitForSelector('[data-testid="rpg-cutscene"][data-step-type="text"]', {
    timeout: 10000,
  });
  await page.evaluate(() => window.__sylvieBridge.advanceCutscene());
  await page.waitForSelector('[data-testid="rpg-cutscene"][data-step-type="command"]', {
    timeout: 10000,
  });
  await page.waitForSelector('[data-testid="rpg-cutscene"]', {
    state: 'detached',
    timeout: 15000,
  });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'explore',
    '镜头命令与地图刷新完成后应恢复探索模式',
  );
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mapId),
    'star_sanctum',
    '剧情中的 world.refresh 应保留当前地图',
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
    'E2E 冒烟通过：标题 → 新游戏 → 中英切换 → 存档 → 回标题 → 读档 → 切换地图 → 隐藏圣所 → 剧情演出（视频/图片/跳过）→ 对话 → 商店 → 战斗（按需纹理）→ 结局',
  );
} finally {
  await app?.close().catch(() => undefined);
  fs.rmSync(userData, { recursive: true, force: true });
}
