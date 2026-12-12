import type { SaveSummary } from '@sylvie/types';

export interface SaveStorage {
  read(slot: number): Promise<string | null>;
  write(slot: number, data: string): Promise<boolean>;
  remove(slot: number): Promise<boolean>;
}

export interface SaveCodec<TState> {
  version: number;
  /** 解析并校验存档中的 state；失败返回 null */
  validate(input: unknown): TState | null;
  summarize(state: TState, slot: number, savedAt: number): SaveSummary;
  /** 读取旧版本存档时先迁移原始 state；校验和仍按磁盘原始内容计算 */
  migrate?(state: unknown, fromVersion: number): unknown;
}

export interface SaveFile<TState> {
  version: number;
  savedAt: number;
  state: TState;
  summary: SaveSummary;
  /** 旧存档没有校验和，读取时跳过校验 */
  checksum?: string;
}

export interface SaveWriteOptions {
  /** 存档截图/data URL；面板可直接展示 */
  thumbnail?: string;
}

/** 稳定的存档校验和（FNV-1a 32 位），用于发现截断或篡改 */
export function saveChecksum(
  file: Pick<SaveFile<unknown>, 'version' | 'savedAt' | 'state' | 'summary'>,
): string {
  const text = JSON.stringify({
    version: file.version,
    savedAt: file.savedAt,
    state: file.state,
    summary: file.summary,
  });
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export interface SaveServiceOptions<TState> {
  storage: SaveStorage;
  slots: number[];
  codec: SaveCodec<TState>;
  now?: () => number;
}

export function emptySaveSummary(slot: number): SaveSummary {
  return {
    slot,
    exists: false,
    leaderName: '',
    leaderLevel: 0,
    locationName: '',
    partyNames: [],
    playtime: 0,
    savedAt: 0,
    mainQuestTitle: '',
  };
}

/** 与平台无关的存档服务：槽位、序列化、校验、摘要 */
export class SaveService<TState> {
  private readonly now: () => number;

  constructor(private readonly options: SaveServiceOptions<TState>) {
    this.now = options.now ?? Date.now;
  }

  async read(slot: number): Promise<SaveFile<TState> | null> {
    if (!this.options.slots.includes(slot)) {
      return null;
    }
    const raw = await this.options.storage.read(slot).catch(() => null);
    if (!raw) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<SaveFile<unknown>>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.version !== 'number' ||
        parsed.version > this.options.codec.version
      ) {
        return null;
      }
      const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : this.now();
      if (typeof parsed.checksum === 'string') {
        if (!parsed.summary) {
          return null;
        }
        const expected = saveChecksum({
          version: parsed.version,
          savedAt,
          state: parsed.state,
          summary: parsed.summary,
        });
        if (expected !== parsed.checksum) {
          return null;
        }
      }
      const migrated = this.options.codec.migrate
        ? this.options.codec.migrate(parsed.state, parsed.version)
        : parsed.state;
      const state = this.options.codec.validate(migrated);
      if (!state) {
        return null;
      }
      const summary = this.options.codec.summarize(state, slot, savedAt);
      if (typeof parsed.summary?.thumbnail === 'string') {
        summary.thumbnail = parsed.summary.thumbnail;
      }
      return {
        version: this.options.codec.version,
        savedAt,
        state,
        summary,
      };
    } catch {
      return null;
    }
  }

  async write(
    slot: number,
    state: TState,
    options: SaveWriteOptions = {},
  ): Promise<boolean> {
    if (!this.options.slots.includes(slot)) {
      return false;
    }
    const savedAt = this.now();
    const summary = this.options.codec.summarize(state, slot, savedAt);
    if (options.thumbnail) {
      summary.thumbnail = options.thumbnail;
    }
    const file: SaveFile<TState> = {
      version: this.options.codec.version,
      savedAt,
      state,
      summary,
    };
    file.checksum = saveChecksum(file);
    return this.options.storage.write(slot, JSON.stringify(file)).catch(() => false);
  }

  async remove(slot: number): Promise<boolean> {
    if (!this.options.slots.includes(slot)) {
      return false;
    }
    return this.options.storage.remove(slot).catch(() => false);
  }

  async list(): Promise<SaveSummary[]> {
    const summaries: SaveSummary[] = [];
    for (const slot of this.options.slots) {
      const file = await this.read(slot);
      summaries.push(file ? file.summary : emptySaveSummary(slot));
    }
    return summaries;
  }
}
