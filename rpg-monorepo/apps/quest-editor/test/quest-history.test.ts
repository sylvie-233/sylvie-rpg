import { describe, expect, it } from 'vitest';

import type { QuestDef } from '@sylvie/types';

import {
  createQuestHistory,
  pushQuestHistory,
  redoQuestHistory,
  undoQuestHistory,
  QUEST_HISTORY_LIMIT,
} from '../src/lib/quest-history';
import type { QuestHistorySnapshot } from '../src/lib/quest-history';

function snapshot(id: string, title = id): QuestHistorySnapshot {
  const quest: QuestDef = {
    id,
    title,
    summary: '',
    kind: 'side',
    stages: [{ objective: '目标' }],
  };
  return { quests: { [id]: quest }, selected: id };
}

describe('任务编辑历史（撤销/重做）', () => {
  it('空历史下撤销/重做返回 null', () => {
    const history = createQuestHistory();
    expect(undoQuestHistory(history, snapshot('now'))).toBeNull();
    expect(redoQuestHistory(history, snapshot('now'))).toBeNull();
  });

  it('撤销与重做恢复任务与选中项，并维护未来栈', () => {
    let history = createQuestHistory();
    const one = snapshot('one', '一');
    const two = snapshot('two', '二');
    const three = snapshot('three', '三');
    history = pushQuestHistory(history, one);
    history = pushQuestHistory(history, two);
    expect(history.past).toHaveLength(2);
    expect(history.future).toEqual([]);

    const undone = undoQuestHistory(history, three);
    expect(undone).not.toBeNull();
    if (!undone) {
      return;
    }
    expect(undone.snapshot.selected).toBe('two');
    expect(undone.snapshot.quests.two?.title).toBe('二');
    history = undone.history;
    expect(history.past).toHaveLength(1);
    expect(history.future).toHaveLength(1);

    const redone = redoQuestHistory(history, undone.snapshot);
    expect(redone).not.toBeNull();
    if (!redone) {
      return;
    }
    expect(redone.snapshot.selected).toBe('three');
    expect(redone.history.future).toEqual([]);
    expect(redone.history.past).toHaveLength(2);

    const undoneAgain = undoQuestHistory(redone.history, redone.snapshot);
    expect(undoneAgain).not.toBeNull();
    if (!undoneAgain) {
      return;
    }
    const branched = pushQuestHistory(undoneAgain.history, undoneAgain.snapshot);
    expect(branched.future).toEqual([]);
    expect(branched.past).toHaveLength(2);
  });

  it('历史快照会深拷贝，外部修改不影响已记录状态', () => {
    let history = createQuestHistory();
    const current = snapshot('a', '原始');
    history = pushQuestHistory(history, current);
    current.quests.a!.title = '被外部修改';
    const undone = undoQuestHistory(history, snapshot('b'));
    expect(undone?.snapshot.quests.a?.title).toBe('原始');
    if (undone) {
      undone.snapshot.quests.a!.title = '再次修改';
    }
    const again = undoQuestHistory(history, snapshot('b'));
    expect(again?.snapshot.quests.a?.title).toBe('原始');
  });

  it('最多保留 50 步历史，超出后丢弃最旧记录', () => {
    let history = createQuestHistory();
    for (let index = 0; index < 60; index += 1) {
      history = pushQuestHistory(history, snapshot(`q${index}`, `任务 ${index}`));
    }
    expect(QUEST_HISTORY_LIMIT).toBe(50);
    expect(history.past).toHaveLength(50);
    let current = snapshot('current');
    const restoredIds: string[] = [];
    for (let step = 0; step < 55; step += 1) {
      const undone = undoQuestHistory(history, current);
      if (!undone) {
        break;
      }
      history = undone.history;
      current = undone.snapshot;
      restoredIds.push(current.selected);
    }
    expect(restoredIds).toHaveLength(50);
    expect(restoredIds[0]).toBe('q59');
    expect(restoredIds[49]).toBe('q10');
    expect(history.past).toHaveLength(0);
    expect(history.future).toHaveLength(50);
  });

  it('重做栈也受历史上限保护', () => {
    let history = createQuestHistory();
    history = pushQuestHistory(history, snapshot('a'));
    const undone = undoQuestHistory(history, snapshot('b'));
    expect(undone).not.toBeNull();
    if (!undone) {
      return;
    }
    const redo = redoQuestHistory(undone.history, undone.snapshot, 1);
    expect(redo?.snapshot.selected).toBe('b');
    expect(redo?.history.past).toHaveLength(1);
  });
});
