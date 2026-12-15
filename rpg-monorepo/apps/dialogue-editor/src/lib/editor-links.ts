export const DATA_EDITOR_URL =
  process.env.NEXT_PUBLIC_DATA_EDITOR_URL ?? 'http://localhost:5179';
export const QUEST_EDITOR_URL =
  process.env.NEXT_PUBLIC_QUEST_EDITOR_URL ?? 'http://localhost:5178';
export const CUTSCENE_EDITOR_URL =
  process.env.NEXT_PUBLIC_CUTSCENE_EDITOR_URL ?? 'http://localhost:5181';
export const MINIGAME_EDITOR_URL =
  process.env.NEXT_PUBLIC_MINIGAME_EDITOR_URL ?? 'http://localhost:5182';

export function itemHref(itemId: string): string {
  return `${DATA_EDITOR_URL}/?kind=items&id=${encodeURIComponent(itemId)}`;
}

export function enemyHref(enemyId: string): string {
  return `${DATA_EDITOR_URL}/?kind=enemies&id=${encodeURIComponent(enemyId)}`;
}

export function questHref(questId: string): string {
  return `${QUEST_EDITOR_URL}/?id=${encodeURIComponent(questId)}`;
}

export function cutsceneHref(cutsceneId: string): string {
  return `${CUTSCENE_EDITOR_URL}/?id=${encodeURIComponent(cutsceneId)}`;
}

export function miniGameHref(miniGameId: string): string {
  return `${MINIGAME_EDITOR_URL}/?id=${encodeURIComponent(miniGameId)}`;
}
