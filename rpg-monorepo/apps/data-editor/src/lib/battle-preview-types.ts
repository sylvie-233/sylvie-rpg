import type {
  BattleEnemyView,
  BattleLogEntry,
  BattlePartyView,
  BattlePhase,
  BattleRewardView,
} from '@sylvie/types';

export type PreviewBackground = 'plains' | 'forest' | 'cave';

export const PREVIEW_BACKGROUNDS: readonly PreviewBackground[] = ['plains', 'forest', 'cave'];

export const MAX_PREVIEW_ENEMIES = 9;

export interface PreviewEnemySelection {
  enemyId: string;
  count: number;
}

export interface BattlePreviewInput {
  enemies: PreviewEnemySelection[];
  level: number;
  seed: number;
  background: PreviewBackground;
}

export interface BattlePreviewResult {
  outcome: BattlePhase;
  finished: boolean;
  rounds: number;
  steps: number;
  log: BattleLogEntry[];
  rewards: BattleRewardView | null;
  party: BattlePartyView[];
  enemies: BattleEnemyView[];
}
