export const DATA_EDITOR_URL =
  process.env.NEXT_PUBLIC_DATA_EDITOR_URL ?? 'http://localhost:5179';

export function itemHref(itemId: string): string {
  return `${DATA_EDITOR_URL}/?kind=items&id=${encodeURIComponent(itemId)}`;
}

export function enemyHref(enemyId: string): string {
  return `${DATA_EDITOR_URL}/?kind=enemies&id=${encodeURIComponent(enemyId)}`;
}
