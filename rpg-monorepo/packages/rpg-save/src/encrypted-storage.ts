import type { SaveStorage } from './save';

/** 平台无关的存档加密契约，可由 WebCrypto、Electron safeStorage 或云端 KMS 实现 */
export interface SaveCipher {
  encrypt(plain: string): Promise<string>;
  decrypt(cipher: string): Promise<string>;
}

/** 在任意 SaveStorage 外层加解密；解密失败按无存档处理 */
export function createEncryptedSaveStorage(
  storage: SaveStorage,
  cipher: SaveCipher,
): SaveStorage {
  return {
    async read(slot: number): Promise<string | null> {
      const raw = await storage.read(slot).catch(() => null);
      if (raw === null) {
        return null;
      }
      try {
        return await cipher.decrypt(raw);
      } catch {
        return null;
      }
    },
    async write(slot: number, data: string): Promise<boolean> {
      try {
        return await storage.write(slot, await cipher.encrypt(data));
      } catch {
        return false;
      }
    },
    remove(slot: number): Promise<boolean> {
      return storage.remove(slot);
    },
  };
}
