import type {
  DialogueChoiceDef,
  DialogueCondition,
  DialogueDef,
  DialogueNodeDef,
  GameEffect,
} from '@sylvie/types';

export interface DialogueLine {
  text: string;
  speaker?: string;
  portrait?: string | null;
  condition?: DialogueCondition;
  effects?: GameEffect[];
  choices?: DialogueChoiceDef[];
}

export interface DialogueScript {
  id: string;
  speaker?: string;
  portrait?: string | null;
  lines: DialogueLine[];
}

/**
 * 线性对话 DSL：写一组连续页面，自动生成节点 key 与 next 链。
 *
 * ```ts
 * defineDialogue({
 *   id: 'guard',
 *   speaker: '卫兵',
 *   portrait: 'guard',
 *   lines: [
 *     { text: '欢迎来到王都。' },
 *     { text: '最近城外不太平。' },
 *   ],
 * });
 * ```
 *
 * 复杂条件分支仍可直接写 DialogueDef.nodes。
 */
export function defineDialogue(script: DialogueScript): DialogueDef {
  const nodes: Record<string, DialogueNodeDef> = {};
  script.lines.forEach((line, index) => {
    const key = `line_${index + 1}`;
    const next = index < script.lines.length - 1 ? `line_${index + 2}` : undefined;
    nodes[key] = {
      ...line,
      ...(next ? { next } : {}),
    };
  });
  return {
    id: script.id,
    entry: 'line_1',
    speaker: script.speaker,
    portrait: script.portrait,
    nodes,
  };
}
