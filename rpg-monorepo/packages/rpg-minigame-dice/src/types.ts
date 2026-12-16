export interface DiceMiniGameConfig {
  /** 总回合数（每次选择押大/押小算一回合），1-10 */
  rounds: number;
  /** 骰子面数，2-20 */
  diceSides: number;
  /** 每猜中一回合的奖励金币，>0 */
  payout: number;
}

export type DiceChoice = 'high' | 'low';

export type DicePhase = 'ready' | 'finished';

export interface DiceState {
  phase: DicePhase;
  roundsPlayed: number;
  wins: number;
  losses: number;
  lastRoll: number | null;
  lastChoice: DiceChoice | null;
  lastWin: boolean | null;
  finishReason: 'completed' | 'abandoned' | null;
}

export type DiceAction =
  | { type: 'guess'; choice: DiceChoice }
  | { type: 'leave' };

export interface DiceViewState {
  phase: DicePhase;
  roundsPlayed: number;
  rounds: number;
  roundsRemaining: number;
  wins: number;
  losses: number;
  diceSides: number;
  payout: number;
  lastRoll: number | null;
  lastChoice: DiceChoice | null;
  lastWin: boolean | null;
  finishReason: 'completed' | 'abandoned' | null;
}
