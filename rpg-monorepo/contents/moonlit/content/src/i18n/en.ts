import { EN_DIALOGUE_MESSAGES } from './en-dialogue';
import { EN_ITEM_MESSAGES } from './en-items';
import { EN_LORE_MESSAGES } from './en-lore';
import { EN_WORLD_MESSAGES } from './en-world';

/**
 * 英文内容词条：以内容中的中文原文为 key。
 * 未收录的文本自动回退中文，便于分批翻译对话、物品与任务。
 */
export const EN_CONTENT_MESSAGES: Record<string, string> = {
  ...EN_ITEM_MESSAGES,
  ...EN_WORLD_MESSAGES,
  ...EN_LORE_MESSAGES,
  ...EN_DIALOGUE_MESSAGES,
};
