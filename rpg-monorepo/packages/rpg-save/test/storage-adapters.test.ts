import { describe, expect, it, vi } from 'vitest';

import { createEncryptedSaveStorage } from '../src/encrypted-storage';
import type { SaveCipher } from '../src/encrypted-storage';
import { createHttpSaveStorage } from '../src/http-storage';
import type { SaveStorage } from '../src/save';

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

const xorCipher: SaveCipher = {
  async encrypt(plain) {
    return `enc:${plain}`;
  },
  async decrypt(cipher) {
    if (!cipher.startsWith('enc:')) {
      throw new Error('invalid');
    }
    return cipher.slice(4);
  },
};

describe('加密存档存储', () => {
  it('写入时加密，读取时解密', async () => {
    const inner = new MemoryStorage();
    const storage = createEncryptedSaveStorage(inner, xorCipher);
    expect(await storage.write(1, '{"gold":10}')).toBe(true);
    expect(inner.values.get(1)).toBe('enc:{"gold":10}');
    expect(await storage.read(1)).toBe('{"gold":10}');
  });

  it('解密失败按无存档处理', async () => {
    const inner = new MemoryStorage();
    inner.values.set(1, 'broken');
    const storage = createEncryptedSaveStorage(inner, xorCipher);
    expect(await storage.read(1)).toBeNull();
  });
});

describe('HTTP 云存档存储', () => {
  it('读写删除映射到 REST 请求', async () => {
    const store = new Map<number, string>();
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      const slot = Number(String(url).split('/').pop());
      if (init?.method === 'PUT') {
        store.set(slot, String(init.body));
        return { ok: true, status: 200 } as Response;
      }
      if (init?.method === 'DELETE') {
        const existed = store.delete(slot);
        return { ok: existed, status: existed ? 200 : 404 } as Response;
      }
      const data = store.get(slot);
      return data === undefined
        ? ({ ok: false, status: 404 } as Response)
        : ({ ok: true, status: 200, text: async () => data } as Response);
    });
    const storage = createHttpSaveStorage({
      baseUrl: 'https://save.example.com/api/',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      headers: { Authorization: 'Bearer test' },
    });

    expect(await storage.write(2, '{"gold":5}')).toBe(true);
    expect(await storage.read(2)).toBe('{"gold":5}');
    expect(await storage.read(3)).toBeNull();
    expect(await storage.remove(2)).toBe(true);
    expect(await storage.read(2)).toBeNull();
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://save.example.com/api/saves/2',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('网络失败返回空/失败而不是抛错', async () => {
    const storage = createHttpSaveStorage({
      baseUrl: 'https://save.example.com',
      fetchImpl: (async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch,
    });
    expect(await storage.read(0)).toBeNull();
    expect(await storage.write(0, '{}')).toBe(false);
    expect(await storage.remove(0)).toBe(false);
  });
});
