import { describe, expect, it } from 'vitest';

import type { SaveSummary } from '@sylvie/types';

import { SaveService } from '../src/save';
import type { SaveCodec, SaveStorage } from '../src/save';

interface TestState {
  gold: number;
}

class MemoryStorage implements SaveStorage {
  readonly values = new Map<number, string>();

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

const codec: SaveCodec<TestState> = {
  version: 1,
  validate(input) {
    if (!input || typeof input !== 'object' || typeof (input as TestState).gold !== 'number') {
      return null;
    }
    return { gold: (input as TestState).gold };
  },
  summarize(_state, slot, savedAt): SaveSummary {
    return {
      slot,
      exists: true,
      leaderName: '艾伦',
      leaderLevel: 1,
      locationName: '风见村',
      partyNames: ['艾伦'],
      playtime: 0,
      savedAt,
      mainQuestTitle: '月之泪',
    };
  },
};

function createService(storage = new MemoryStorage()): {
  service: SaveService<TestState>;
  storage: MemoryStorage;
} {
  return {
    service: new SaveService({
      storage,
      slots: [0, 1],
      codec,
      now: () => 1000,
    }),
    storage,
  };
}

describe('存档服务', () => {
  it('写入时生成校验和与缩略图，读取后保留', async () => {
    const { service, storage } = createService();
    expect(await service.write(1, { gold: 50 }, { thumbnail: 'data:image/jpeg;base64,abc' })).toBe(
      true,
    );
    const raw = JSON.parse(storage.values.get(1) ?? '{}') as { checksum?: string };
    expect(typeof raw.checksum).toBe('string');

    const file = await service.read(1);
    expect(file?.state.gold).toBe(50);
    expect(file?.summary.thumbnail).toBe('data:image/jpeg;base64,abc');
  });

  it('篡改存档后校验失败', async () => {
    const { service, storage } = createService();
    await service.write(1, { gold: 50 });
    const raw = JSON.parse(storage.values.get(1) ?? '{}') as {
      state: TestState;
      checksum?: string;
    };
    raw.state.gold = 999;
    storage.values.set(1, JSON.stringify(raw));
    expect(await service.read(1)).toBeNull();
  });

  it('旧存档没有校验和时仍可读取', async () => {
    const { service, storage } = createService();
    storage.values.set(
      1,
      JSON.stringify({ version: 1, savedAt: 500, state: { gold: 7 } }),
    );
    const file = await service.read(1);
    expect(file?.state.gold).toBe(7);
    expect(file?.savedAt).toBe(500);
  });

  it('读取旧版本时先迁移再校验', async () => {
    const storage = new MemoryStorage();
    const migratedCodec: SaveCodec<TestState> = {
      ...codec,
      version: 2,
      migrate(state, fromVersion) {
        expect(fromVersion).toBe(1);
        return { gold: (state as TestState).gold + 10 };
      },
    };
    const service = new SaveService({
      storage,
      slots: [1],
      codec: migratedCodec,
      now: () => 1000,
    });
    storage.values.set(
      1,
      JSON.stringify({ version: 1, savedAt: 500, state: { gold: 5 } }),
    );
    const file = await service.read(1);
    expect(file?.state.gold).toBe(15);
    expect(file?.version).toBe(2);
  });

  it('空槽返回默认摘要', async () => {
    const { service } = createService();
    const summaries = await service.list();
    expect(summaries).toHaveLength(2);
    expect(summaries.every((summary) => summary.exists === false)).toBe(true);
  });
});
