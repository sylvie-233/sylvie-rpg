import { describe, expect, it, vi } from 'vitest';

import { RpgBridge } from '../src/bridge';
import { createSaveStorage } from '../src/save-storage';
import type { SaveStorage } from '../src/save-storage';

class MemoryStorage implements SaveStorage {
  private readonly values = new Map<number, string>();

  async read(slot: number): Promise<string | null> {
    return this.values.get(slot) ?? null;
  }

  async write(slot: number, data: string): Promise<boolean> {
    this.values.set(slot, data);
    return true;
  }

  async remove(slot: number): Promise<boolean> {
    this.values.delete(slot);
    return true;
  }
}

async function createBridge(): Promise<{ bridge: RpgBridge; storage: MemoryStorage }> {
  const storage = new MemoryStorage();
  const bridge = new RpgBridge({
    storage,
    now: () => 1_700_000_000_000,
    playtimeIntervalMs: 0,
  });
  // 等待异步存档目录初始化完成
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { bridge, storage };
}

describe('RpgBridge', () => {
  it('新游戏、存档、回标题与继续游戏', async () => {
    const { bridge } = await createBridge();
    bridge.newGame();
    expect(bridge.getState().mode).toBe('explore');
    expect(bridge.getState().party[0]?.id).toBe('hero');

    const state = bridge.getGameState();
    expect(state).not.toBeNull();
    state!.gold = 321;
    bridge.setThumbnailProvider(async () => 'data:image/jpeg;base64,thumb');

    expect(await bridge.saveGame(1)).toBe(true);
    const savedSlot = bridge.getState().saveSlots.find((slot) => slot.slot === 1);
    expect(savedSlot?.exists).toBe(true);
    expect(savedSlot?.thumbnail).toBe('data:image/jpeg;base64,thumb');

    bridge.returnToTitle();
    expect(bridge.getState().mode).toBe('title');
    expect(bridge.getState().hasSaves).toBe(true);

    expect(await bridge.continueGame(1)).toBe(true);
    expect(bridge.getState().mode).toBe('explore');
    expect(bridge.getState().gold).toBe(321);
    bridge.dispose();
  });

  it('战斗指令会推进战斗并可结束回到探索', async () => {
    const { bridge } = await createBridge();
    bridge.newGame();
    bridge.debugStartBattle('plains_slimes');
    expect(bridge.getState().mode).toBe('battle');

    for (let guard = 0; guard < 60; guard += 1) {
      const battle = bridge.getState().battle;
      if (!battle || battle.phase !== 'command') {
        break;
      }
      bridge.battleAction({ type: 'attack', targetIndex: 0 });
    }

    const battle = bridge.getState().battle;
    expect(battle?.phase).toBe('victory');
    expect(battle?.rewards?.gold).toBeGreaterThan(0);

    bridge.battleFinish();
    expect(bridge.getState().mode).toBe('explore');
    expect(bridge.getState().battle).toBeNull();
    bridge.dispose();
  });

  it('音频设置会写入快照', async () => {
    const { bridge } = await createBridge();
    bridge.newGame();
    bridge.setMuted(true);
    bridge.setAudioVolume('bgm', 0.25);
    expect(bridge.getState().settings.muted).toBe(true);
    expect(bridge.getState().settings.bgmVolume).toBe(0.25);
    bridge.dispose();
  });

  it('无障碍设置会写入快照', async () => {
    const { bridge } = await createBridge();
    bridge.newGame();
    bridge.setUiScale('large');
    bridge.setReducedMotion(true);
    bridge.setHighContrast(true);
    expect(bridge.getState().settings).toMatchObject({
      uiScale: 'large',
      reducedMotion: true,
      highContrast: true,
    });
    bridge.dispose();
  });

  it('按键绑定会写入快照并检测冲突', async () => {
    const { bridge } = await createBridge();
    bridge.newGame();
    bridge.setInputBinding('confirm', ['KeyQ']);
    expect(bridge.getInputBindings().getKeys('confirm')).toEqual(['KeyQ']);
    expect(bridge.getState().bindings?.actions.confirm).toEqual(['KeyQ']);

    bridge.setInputBinding('cancel', ['KeyW']);
    expect(bridge.getState().bindings?.conflicts).toEqual([
      { key: 'KeyW', actions: ['up', 'cancel'] },
    ]);

    bridge.resetInputBindings();
    expect(bridge.getInputBindings().getKeys('confirm')).toEqual([
      'Space',
      'Enter',
      'KeyE',
    ]);
    bridge.dispose();
  });

  it('localStorage 不可用时存档写入失败而不是假成功', async () => {
    vi.stubGlobal('localStorage', undefined);
    try {
      const storage = createSaveStorage();
      expect(await storage.write(1, '{}')).toBe(false);
      expect(await storage.remove(1)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('商店购买会同步金币与背包', async () => {
    const { bridge } = await createBridge();
    bridge.newGame();
    bridge.interact({
      kind: 'npc',
      objectId: 'npc_merchant',
      name: '商人',
      dialogueId: 'merchant',
    });
    bridge.advanceDialogue();
    expect(bridge.getState().mode).toBe('shop');
    const before = bridge.getState().gold;
    bridge.shopBuy('herb', 1);
    expect(bridge.getState().gold).toBe(before - 20);
    bridge.closeShop();
    expect(bridge.getState().mode).toBe('explore');
    bridge.dispose();
  });

  it('调试动作可改物品、金币、等级、旗帜与遇敌开关', async () => {
    const { bridge } = await createBridge();
    bridge.newGame();
    bridge.debugGiveItem('potion', 2);
    expect(bridge.hasItem('potion', 3)).toBe(true);
    bridge.debugSetGold(500);
    expect(bridge.getState().gold).toBe(500);
    bridge.debugSetLevel('hero', 5);
    expect(bridge.getState().party[0]?.level).toBe(5);
    bridge.debugSetFlag('debug_test', true);
    expect(bridge.getGameState()?.flags.debug_test).toBe(true);
    bridge.debugToggleEncounters();
    expect(bridge.getState().debugEncountersDisabled).toBe(true);
    bridge.debugHealParty();
    expect(bridge.getState().party[0]?.hp).toBe(bridge.getState().party[0]?.maxHp);
    bridge.dispose();
  });
});
