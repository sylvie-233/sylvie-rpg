export interface FishingFishDef {
  /** 钓上后获得的物品 ID */
  itemId: string;
  /** 相对权重，越大越容易上钩 */
  weight: number;
  /** 难度 1-5：影响收线命中次数、判定区宽度与指针速度 */
  difficulty?: number;
  minSize?: number;
  maxSize?: number;
  /** 需要该旗帜为 true 才能上钩 */
  requiresFlag?: string;
}

export interface NormalizedFishingFishDef extends FishingFishDef {
  weight: number;
  difficulty: number;
  minSize: number;
  maxSize: number;
  requiresFlag?: string;
}

export interface FishingMiniGameConfig {
  maxCasts: number;
  waitMinMs: number;
  waitMaxMs: number;
  biteWindowMs: number;
  reelDurationMs: number;
  fish: NormalizedFishingFishDef[];
}

export type FishingPhase =
  | 'ready'
  | 'waiting'
  | 'bite'
  | 'reeling'
  | 'caught'
  | 'escaped'
  | 'finished';

export interface FishingCatch {
  itemId: string;
  size: number;
  difficulty: number;
}

export interface FishingReelState {
  itemId: string;
  difficulty: number;
  size: number;
  requiredHits: number;
  hits: number;
  misses: number;
  maxMisses: number;
  durationMs: number;
  timeRemainingMs: number;
  /** 指针位置 0..1 */
  marker: number;
  direction: 1 | -1;
  /** 命中区起点 0..1；宽度为 zoneWidth */
  zoneStart: number;
  zoneWidth: number;
  /** 指针每秒移动的归一化距离（每毫秒） */
  speedPerMs: number;
}

export interface FishingLastOutcome {
  type: 'caught' | 'escaped' | 'missed';
  itemId?: string;
  size?: number;
}

export interface FishingState {
  phase: FishingPhase;
  castsUsed: number;
  catches: FishingCatch[];
  waitRemainingMs: number;
  biteRemainingMs: number;
  biteDelayMs: number;
  pendingFishIndex: number;
  pendingSize: number;
  pendingDifficulty: number;
  reel: FishingReelState | null;
  lastOutcome: FishingLastOutcome | null;
  finishReason: 'completed' | 'abandoned' | null;
}

export type FishingAction =
  | { type: 'cast' }
  | { type: 'hook' }
  | { type: 'reel' }
  | { type: 'leave' };

export interface FishingViewState {
  phase: FishingPhase;
  castsUsed: number;
  maxCasts: number;
  castsRemaining: number;
  waitRemainingMs: number;
  biteRemainingMs: number;
  biteWindowMs: number;
  catches: FishingCatch[];
  reel: FishingReelState | null;
  lastOutcome: FishingLastOutcome | null;
  finishReason: 'completed' | 'abandoned' | null;
}
