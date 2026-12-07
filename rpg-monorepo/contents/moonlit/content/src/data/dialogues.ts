import type { DialogueDef } from '@sylvie/types';

import dialoguesJson from './dialogues.json';

/**
 * 对话数据以 JSON 为唯一来源，供游戏运行时与 Web 对话编辑器共同读写。
 * 编辑器会维护 `layout` 字段记录节点坐标；运行时忽略该字段。
 */
export const DIALOGUES = dialoguesJson as unknown as Record<string, DialogueDef>;
