import { describe, expect, it } from 'vitest';

import type { PuzzleDef } from '@sylvie/types';

import {
  createPuzzleState,
  isPuzzleSolved,
  puzzleView,
  togglePuzzleSwitch,
} from '../src/puzzle';

const def: PuzzleDef = {
  id: 'gate',
  name: '月门',
  description: '',
  switches: [
    { id: 'sun', label: '日' },
    { id: 'moon', label: '月' },
    { id: 'star', label: '星' },
  ],
  solvedFlag: 'gate_open',
};

describe('机关解谜', () => {
  it('初始化全部开关为关闭', () => {
    const state = createPuzzleState(def);
    expect(state.switches).toEqual({ sun: false, moon: false, star: false });
    expect(state.solved).toBe(false);
  });

  it('逐个点亮后完成谜题', () => {
    let state = createPuzzleState(def);
    let result = togglePuzzleSwitch(def, state, 'sun');
    state = result.state;
    expect(result.justSolved).toBe(false);
    result = togglePuzzleSwitch(def, state, 'moon');
    state = result.state;
    result = togglePuzzleSwitch(def, state, 'star');
    expect(result.justSolved).toBe(true);
    expect(isPuzzleSolved(def, result.state)).toBe(true);

    const again = togglePuzzleSwitch(def, result.state, 'sun');
    expect(again.justSolved).toBe(false);
    expect(again.state.solved).toBe(true);
  });

  it('无效开关不改变状态', () => {
    const state = createPuzzleState(def);
    const result = togglePuzzleSwitch(def, state, 'unknown');
    expect(result.valid).toBe(false);
    expect(result.state).toBe(state);
  });

  it('视图反映开关与完成状态', () => {
    const state = { switches: { sun: true, moon: false, star: true }, solved: false };
    const view = puzzleView(def, state);
    expect(view.solved).toBe(false);
    expect(view.switches.map((entry) => entry.active)).toEqual([true, false, true]);
  });
});
