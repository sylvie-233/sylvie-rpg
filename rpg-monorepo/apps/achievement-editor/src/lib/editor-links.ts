export const DATA_EDITOR_URL =
  process.env.NEXT_PUBLIC_DATA_EDITOR_URL ?? 'http://localhost:5179';
export const QUEST_EDITOR_URL =
  process.env.NEXT_PUBLIC_QUEST_EDITOR_URL ?? 'http://localhost:5178';
export const ACHIEVEMENT_EDITOR_URL =
  process.env.NEXT_PUBLIC_ACHIEVEMENT_EDITOR_URL ?? 'http://localhost:5180';
export const DIALOGUE_EDITOR_URL =
  process.env.NEXT_PUBLIC_DIALOGUE_EDITOR_URL ?? 'http://localhost:5176';
export const MAP_EDITOR_URL =
  process.env.NEXT_PUBLIC_MAP_EDITOR_URL ?? 'http://localhost:5175';
export const CUTSCENE_EDITOR_URL =
  process.env.NEXT_PUBLIC_CUTSCENE_EDITOR_URL ?? 'http://localhost:5181';

export function itemHref(itemId: string): string {
  return `${DATA_EDITOR_URL}/?kind=items&id=${encodeURIComponent(itemId)}`;
}

export function enemyHref(enemyId: string): string {
  return `${DATA_EDITOR_URL}/?kind=enemies&id=${encodeURIComponent(enemyId)}`;
}

export function shopHref(shopId: string): string {
  return `${DATA_EDITOR_URL}/?kind=shops&id=${encodeURIComponent(shopId)}`;
}

export function recipeHref(recipeId: string): string {
  return `${DATA_EDITOR_URL}/?kind=recipes&id=${encodeURIComponent(recipeId)}`;
}

export function questHref(questId: string): string {
  return `${QUEST_EDITOR_URL}/?id=${encodeURIComponent(questId)}`;
}

export function achievementHref(achievementId: string): string {
  return `${ACHIEVEMENT_EDITOR_URL}/?id=${encodeURIComponent(achievementId)}`;
}

export function dialogueHref(dialogueId: string, nodeId?: string): string {
  const base = `${DIALOGUE_EDITOR_URL}/?dialogue=${encodeURIComponent(dialogueId)}`;
  return nodeId ? `${base}&node=${encodeURIComponent(nodeId)}` : base;
}

export function mapHref(mapId: string): string {
  return `${MAP_EDITOR_URL}/?map=${encodeURIComponent(mapId)}`;
}

export function mapObjectHref(mapId: string, objectName: string): string {
  return `${MAP_EDITOR_URL}/?map=${encodeURIComponent(mapId)}&object=${encodeURIComponent(objectName)}`;
}

export function cutsceneHref(cutsceneId: string): string {
  return `${CUTSCENE_EDITOR_URL}/?id=${encodeURIComponent(cutsceneId)}`;
}
