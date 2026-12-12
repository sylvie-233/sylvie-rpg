import type { PuzzleDef, PuzzleState, PuzzleSwitchDef } from '@sylvie/types';

export interface PuzzleSwitchView {
  id: string;
  label: string;
  active: boolean;
}

export interface PuzzleView {
  id: string;
  name: string;
  description: string;
  solved: boolean;
  switches: PuzzleSwitchView[];
}

export function createPuzzleState(def: PuzzleDef): PuzzleState {
  const switches: Record<string, boolean> = {};
  for (const entry of def.switches) {
    switches[entry.id] = false;
  }
  return { switches, solved: false };
}

export interface PuzzleToggleResult {
  valid: boolean;
  justSolved: boolean;
  state: PuzzleState;
}

/** 切换一个开关；所有开关点亮时完成谜题（完成后不可回退） */
export function togglePuzzleSwitch(
  def: PuzzleDef,
  state: PuzzleState | undefined,
  switchId: string,
): PuzzleToggleResult {
  const current = state ?? createPuzzleState(def);
  const valid = def.switches.some((entry) => entry.id === switchId);
  if (!valid) {
    return { valid: false, justSolved: false, state: current };
  }
  if (current.solved) {
    return { valid: true, justSolved: false, state: current };
  }
  const switches = {
    ...current.switches,
    [switchId]: !current.switches[switchId],
  };
  const solved = def.switches.every((entry) => switches[entry.id]);
  return {
    valid: true,
    justSolved: solved,
    state: { switches, solved },
  };
}

export function isPuzzleSolved(
  def: PuzzleDef,
  state: PuzzleState | undefined,
): boolean {
  if (state?.solved) {
    return true;
  }
  return def.switches.every((entry) => Boolean(state?.switches[entry.id]));
}

export function puzzleView(
  def: PuzzleDef,
  state: PuzzleState | undefined,
): PuzzleView {
  const switches: PuzzleSwitchDef[] = def.switches;
  return {
    id: def.id,
    name: def.name,
    description: def.description,
    solved: isPuzzleSolved(def, state),
    switches: switches.map((entry) => ({
      id: entry.id,
      label: entry.label,
      active: Boolean(state?.switches[entry.id]),
    })),
  };
}
