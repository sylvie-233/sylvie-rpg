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
}

export interface SaveFile<TState> {
  version: number;
  savedAt: number;
  state: TState;
  summary: SaveSummary;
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
      const state = this.options.codec.validate(parsed.state);
      if (!state) {
        return null;
      }
      const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : this.now();
      return {
        version: this.options.codec.version,
        savedAt,
        state,
        summary: this.options.codec.summarize(state, slot, savedAt),
      };
    } catch {
      return null;
    }
  }

  async write(slot: number, state: TState): Promise<boolean> {
    if (!this.options.slots.includes(slot)) {
      return false;
    }
    const savedAt = this.now();
    const file: SaveFile<TState> = {
      version: this.options.codec.version,
      savedAt,
      state,
      summary: this.options.codec.summarize(state, slot, savedAt),
    };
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
