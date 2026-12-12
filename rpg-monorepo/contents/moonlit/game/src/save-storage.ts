import type { SaveStorage } from '@sylvie/rpg-save';

const SAVE_PREFIX = 'sylvie.save.';
const SAVE_SLOTS = [0, 1, 2, 3];

export type { SaveStorage };

interface DesktopSaveApi {
  readSave(slot: number): Promise<string | null>;
  writeSave(slot: number, data: string): Promise<boolean>;
  deleteSave(slot: number): Promise<boolean>;
}

function getDesktopApi(): DesktopSaveApi | null {
  const api = (globalThis as { rpgDesktop?: Partial<DesktopSaveApi> }).rpgDesktop;
  if (
    api &&
    typeof api.readSave === 'function' &&
    typeof api.writeSave === 'function' &&
    typeof api.deleteSave === 'function'
  ) {
    return api as DesktopSaveApi;
  }
  return null;
}

class DesktopSaveStorage implements SaveStorage {
  constructor(private readonly api: DesktopSaveApi) {}

  read(slot: number): Promise<string | null> {
    return this.api.readSave(slot).catch(() => null);
  }

  write(slot: number, data: string): Promise<boolean> {
    return this.api.writeSave(slot, data).catch(() => false);
  }

  remove(slot: number): Promise<boolean> {
    return this.api.deleteSave(slot).catch(() => false);
  }
}

class LocalStorageSaveStorage implements SaveStorage {
  async read(slot: number): Promise<string | null> {
    try {
      const storage = globalThis.localStorage;
      return storage ? storage.getItem(`${SAVE_PREFIX}${slot}`) : null;
    } catch {
      return null;
    }
  }

  async write(slot: number, data: string): Promise<boolean> {
    try {
      const storage = globalThis.localStorage;
      if (!storage) {
        return false;
      }
      storage.setItem(`${SAVE_PREFIX}${slot}`, data);
      return true;
    } catch {
      return false;
    }
  }

  async remove(slot: number): Promise<boolean> {
    try {
      const storage = globalThis.localStorage;
      if (!storage) {
        return false;
      }
      storage.removeItem(`${SAVE_PREFIX}${slot}`);
      return true;
    } catch {
      return false;
    }
  }
}

export function createSaveStorage(): SaveStorage {
  const desktop = getDesktopApi();
  return desktop ? new DesktopSaveStorage(desktop) : new LocalStorageSaveStorage();
}

export { SAVE_SLOTS };
