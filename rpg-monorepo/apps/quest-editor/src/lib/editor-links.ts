export const DATA_EDITOR_URL =
  process.env.NEXT_PUBLIC_DATA_EDITOR_URL ?? 'http://localhost:5179';

export function itemHref(itemId: string): string {
  return `${DATA_EDITOR_URL}/?kind=items&id=${encodeURIComponent(itemId)}`;
}

export function enemyHref(enemyId: string): string {
  return `${DATA_EDITOR_URL}/?kind=enemies&id=${encodeURIComponent(enemyId)}`;
}

export const DIALOGUE_EDITOR_URL =
  process.env.NEXT_PUBLIC_DIALOGUE_EDITOR_URL ?? 'http://localhost:5176';
export const ACHIEVEMENT_EDITOR_URL =
  process.env.NEXT_PUBLIC_ACHIEVEMENT_EDITOR_URL ?? 'http://localhost:5180';
export const CUTSCENE_EDITOR_URL =
  process.env.NEXT_PUBLIC_CUTSCENE_EDITOR_URL ?? 'http://localhost:5181';

export function dialogueHref(dialogueId: string, nodeId?: string): string {
  const query = new URLSearchParams({ dialogue: dialogueId });
  if (nodeId) {
    query.set('node', nodeId);
  }
  return `${DIALOGUE_EDITOR_URL}/?${query.toString()}`;
}

export function achievementHref(achievementId: string): string {
  return `${ACHIEVEMENT_EDITOR_URL}/?id=${encodeURIComponent(achievementId)}`;
}

export function cutsceneHref(cutsceneId: string): string {
  return `${CUTSCENE_EDITOR_URL}/?id=${encodeURIComponent(cutsceneId)}`;
}
