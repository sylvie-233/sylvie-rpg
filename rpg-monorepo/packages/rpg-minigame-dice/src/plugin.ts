import type { MiniGameConfigIssue, MiniGamePlugin } from '@sylvie/rpg-minigame';

import type {
  DiceAction,
  DiceChoice,
  DiceMiniGameConfig,
  DiceState,
  DiceViewState,
} from './types';

const DICE_DEFAULTS: DiceMiniGameConfig = {
  rounds: 3,
  diceSides: 6,
  payout: 25,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function normalizeDiceConfig(raw: Record<string, unknown>): DiceMiniGameConfig {
  return {
    rounds: clamp(Math.round(finiteNumber(raw.rounds, DICE_DEFAULTS.rounds)), 1, 10),
    diceSides: clamp(
      Math.round(finiteNumber(raw.diceSides, DICE_DEFAULTS.diceSides)),
      2,
      20,
    ),
    payout: clamp(Math.round(finiteNumber(raw.payout, DICE_DEFAULTS.payout)), 1, 1_000_000),
  };
}

export function validateDiceConfig(raw: unknown): MiniGameConfigIssue[] {
  const issues: MiniGameConfigIssue[] = [];
  const error = (path: string, message: string): void => {
    issues.push({ severity: 'error', path, message });
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return [{ severity: 'error', path: '', message: '骰子配置必须是对象' }];
  }
  const config = raw as Record<string, unknown>;
  if (config.rounds !== undefined) {
    if (
      typeof config.rounds !== 'number' ||
      !Number.isInteger(config.rounds) ||
      config.rounds < 1 ||
      config.rounds > 10
    ) {
      error('rounds', '回合数必须是 1-10 的整数');
    }
  }
  if (config.diceSides !== undefined) {
    if (
      typeof config.diceSides !== 'number' ||
      !Number.isInteger(config.diceSides) ||
      config.diceSides < 2 ||
      config.diceSides > 20
    ) {
      error('diceSides', '骰子面数必须是 2-20 的整数');
    }
  }
  if (config.payout !== undefined) {
    if (
      typeof config.payout !== 'number' ||
      !Number.isFinite(config.payout) ||
      config.payout <= 0 ||
      config.payout > 1_000_000
    ) {
      error('payout', '单回合奖励必须是 1-1000000 的数字');
    }
  }
  return issues;
}

function isWinChoice(roll: number, sides: number, choice: DiceChoice): boolean {
  const half = sides / 2;
  return choice === 'high' ? roll > half : roll <= half;
}

function createInitialState(): DiceState {
  return {
    phase: 'ready',
    roundsPlayed: 0,
    wins: 0,
    losses: 0,
    lastRoll: null,
    lastChoice: null,
    lastWin: null,
    finishReason: null,
  };
}

export const DICE_MINI_GAME_PLUGIN: MiniGamePlugin<
  DiceMiniGameConfig,
  DiceState,
  DiceAction,
  DiceViewState
> = {
  kind: 'dice',

  normalizeConfig(raw) {
    return normalizeDiceConfig(raw);
  },

  validateConfig(raw) {
    return validateDiceConfig(raw);
  },

  createState() {
    return createInitialState();
  },

  reduce(state, action, context) {
    if (state.phase === 'finished') {
      return { state };
    }
    if (action.type === 'leave') {
      return {
        state: { ...state, phase: 'finished', finishReason: 'abandoned' },
        events: ['leave'],
      };
    }
    if (action.type !== 'guess') {
      return { state };
    }
    const { config, rng } = context;
    if (state.roundsPlayed >= config.rounds) {
      return {
        state: { ...state, phase: 'finished', finishReason: 'completed' },
      };
    }
    const roll = Math.floor(clamp(rng(), 0, 0.999999999) * config.diceSides) + 1;
    const won = isWinChoice(roll, config.diceSides, action.choice);
    const roundsPlayed = state.roundsPlayed + 1;
    const finished = roundsPlayed >= config.rounds;
    return {
      state: {
        ...state,
        phase: finished ? 'finished' : 'ready',
        roundsPlayed,
        wins: state.wins + (won ? 1 : 0),
        losses: state.losses + (won ? 0 : 1),
        lastRoll: roll,
        lastChoice: action.choice,
        lastWin: won,
        finishReason: finished ? 'completed' : null,
      },
      events: [won ? 'win' : 'lose', ...(finished ? ['finish'] : [])],
    };
  },

  getView(state, config) {
    return {
      phase: state.phase,
      roundsPlayed: state.roundsPlayed,
      rounds: config.rounds,
      roundsRemaining: Math.max(0, config.rounds - state.roundsPlayed),
      wins: state.wins,
      losses: state.losses,
      diceSides: config.diceSides,
      payout: config.payout,
      lastRoll: state.lastRoll,
      lastChoice: state.lastChoice,
      lastWin: state.lastWin,
      finishReason: state.finishReason,
    };
  },

  getResult(state, config) {
    if (state.phase !== 'finished') return null;
    const gold = state.wins * config.payout;
    return {
      outcome: state.finishReason === 'abandoned' ? 'abandoned' : 'completed',
      rewards: [],
      ...(gold > 0 ? { gold } : {}),
      metadata: {
        wins: state.wins,
        losses: state.losses,
        roundsPlayed: state.roundsPlayed,
      },
    };
  },

  isFinished(state) {
    return state.phase === 'finished';
  },
};
