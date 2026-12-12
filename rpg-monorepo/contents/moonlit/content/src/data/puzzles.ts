import type { PuzzleDef } from '@sylvie/types';

export const PUZZLES: Record<string, PuzzleDef> = {
  moon_gate: {
    id: 'moon_gate',
    name: '月蚀符文',
    description: '三枚符文需要按照月相同时点亮。',
    switches: [
      { id: 'sun', label: '日' },
      { id: 'moon', label: '月' },
      { id: 'star', label: '星' },
    ],
    solvedFlag: 'moon_gate_solved',
    solvedText: '日、月、星三枚符文同时亮起，遗迹深处传来机关转动的声音。',
    rewards: {
      gold: 300,
      items: [{ itemId: 'elixir', count: 1 }],
    },
  },
};
