/* global window, document, KeyboardEvent */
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
  // 结束对话，回到探索模式
  await page.evaluate(() => {
    const bridge = window.__sylvieBridge;
    for (let i = 0; i < 12 && bridge.getState().mode === 'dialogue'; i += 1) {
      const view = bridge.getState().dialogue;
      if (view && view.choices.length > 0) {
        bridge.chooseDialogue(view.choices.length - 1);
      } else {
        bridge.advanceDialogue();
      }
    }
  });
  await page.waitForFunction(
    () => {
      const bridge = window.__sylvieBridge;
      if (bridge.getState().mode === 'shop') {
        bridge.closeShop();
      }
      return bridge.getState().mode === 'explore';
    },
    null,
    { timeout: 5000 },
  );

  // 小游戏：地图交互进入垂钓 → 抛竿 → 咬钩 → 收线 → 结算入背包
  assert.equal(
    await page.evaluate(() => window.__sylvieGame?.textures.exists('fishing_spot')),
    true,
    '垂钓点精灵资源应已加载',
  );
  await page.evaluate(() =>
    window.__sylvieBridge.interact({
      kind: 'minigame',
      objectId: 'minigame_lake_fishing',
      minigameId: 'lake_fishing',
      name: '星落湖钓点',
    }),
  );
  await page.waitForSelector('.rpg-minigame-layer[data-phase="ready"]', {
    timeout: 10000,
  });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'minigame',
    '地图交互应进入小游戏模式',
  );
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().minigame?.id),
    'lake_fishing',
  );
  assert.match(
    (await page.locator('.rpg-fishing-layer').getAttribute('style')) ?? '',
    /minigames\/fishing-lake|fishing-lake/,
    '垂钓界面应加载钓鱼背景图',
  );
  await page.getByRole('button', { name: /抛竿/ }).click();
  await page.waitForSelector('.rpg-fishing-layer[data-phase="bite"]', {
    timeout: 6000,
  });
  await page.getByRole('button', { name: /收竿！/ }).click();
  await page.waitForSelector('.rpg-fishing-layer[data-phase="reeling"]', {
    timeout: 4000,
  });
  const fishPhase = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const start = Date.now();
        let lockedUntil = 0;
        const timer = setInterval(() => {
          const layer = document.querySelector('.rpg-fishing-layer');
          const phase = layer?.getAttribute('data-phase') ?? '';
          if (phase === 'caught' || phase === 'escaped' || phase === 'finished') {
            clearInterval(timer);
            resolve(phase);
            return;
          }
          if (phase === 'reeling' && Date.now() >= lockedUntil) {
            const marker = document.querySelector('.rpg-fishing-marker');
            const zone = document.querySelector('.rpg-fishing-zone');
            if (marker && zone) {
              const m = marker.getBoundingClientRect();
              const z = zone.getBoundingClientRect();
              const center = m.left + m.width / 2;
              if (center >= z.left && center <= z.right) {
                lockedUntil = Date.now() + 45;
                window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
              }
            }
          }
          if (Date.now() - start > 15000) {
            clearInterval(timer);
            resolve('timeout');
          }
        }, 12);
      }),
  );
  assert.ok(
    fishPhase === 'caught' || fishPhase === 'finished',
    `自动收线应钓到鱼，实际状态：${fishPhase}`,
  );
  await page.getByRole('button', { name: /收竿离开/ }).click();
  await page.waitForSelector('.rpg-fishing-result', { timeout: 5000 });
  assert.ok(
    (await page.locator('.rpg-fishing-result-list').count()) > 0,
    '结算页面应展示本次渔获',
  );
  await page.locator('.rpg-fishing-result .rpg-button').click();
  await page.waitForSelector('.rpg-minigame-layer', {
    state: 'detached',
    timeout: 10000,
  });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'explore',
    '小游戏结算后应返回探索模式',
  );
  const fishCount = await page.evaluate(() =>
    window.__sylvieBridge
      .getState()
      .inventory.filter((entry) => entry.item.kind === 'fish')
      .reduce((sum, entry) => sum + entry.count, 0),
  );
  assert.ok(fishCount > 0, '钓到的鱼应结算进入背包');

  // 商店出售不同种类的鱼，售价各不相同
  await page.evaluate(() => window.__sylvieBridge.debugGiveItem('lake_minnow', 1));
  await page.evaluate(() => window.__sylvieBridge.debugGiveItem('starlight_koi', 1));
  await page.evaluate(() =>
    window.__sylvieBridge.debugOpenShop('village_shop'),
  );
  await page.waitForSelector('.rpg-shop-layer', { timeout: 10000 });
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().mode),
    'shop',
  );
  const shopFish = await page.evaluate(() =>
    (window.__sylvieBridge.getState().shop?.sell ?? [])
      .filter((entry) => entry.item.kind === 'fish')
      .map((entry) => ({ id: entry.item.id, price: entry.price })),
  );
  assert.ok(shopFish.length >= 2, '商店出售列表应包含钓到的鱼');
  assert.ok(
    new Set(shopFish.map((entry) => entry.price)).size >= 2,
    '不同鱼类的出售价格应不同',
  );
  await page.locator('.rpg-segmented button', { hasText: '出售' }).click();
  await page.waitForSelector('.rpg-shop-item:has-text("星辉锦鲤")', {
    timeout: 5000,
  });
  assert.match(
    (await page.locator('.rpg-shop-layer').textContent()) ?? '',
    /湖畔银鱼/,
    '商店出售页应显示鱼类渔获',
  );
  const beforeFishGold = await page.evaluate(
    () => window.__sylvieBridge.getState().gold,
  );
  await page
    .locator('.rpg-shop-item', { hasText: '星辉锦鲤' })
    .getByRole('button', { name: /出售/ })
    .click();
  assert.equal(
    await page.evaluate(() => window.__sylvieBridge.getState().gold),
    beforeFishGold + 600,
    '出售星辉锦鲤应获得 600 G',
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
    'E2E 冒烟通过：标题 → 新游戏 → 中英切换 → 存档 → 回标题 → 读档 → 切换地图 → 隐藏圣所 → 剧情演出（视频/图片/跳过）→ 对话 → 钓鱼小游戏（抛竿/咬钩/收线/结算）→ 商店出售鱼类 → 战斗（按需纹理）→ 结局',
  );
} finally {
  await app?.close().catch(() => undefined);
  fs.rmSync(userData, { recursive: true, force: true });
}
