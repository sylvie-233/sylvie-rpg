import type { DataUsage } from './usage-index';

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

export function usageHref(usage: DataUsage): string | undefined {
  if (!usage.editor || !usage.targetId) {
    return undefined;
  }
  if (usage.editor === 'quest') {
    return `${QUEST_EDITOR_URL}/?id=${encodeURIComponent(usage.targetId)}`;
  }
  if (usage.editor === 'achievement') {
    return `${ACHIEVEMENT_EDITOR_URL}/?id=${encodeURIComponent(usage.targetId)}`;
  }
  if (usage.editor === 'dialogue') {
    const base = `${DIALOGUE_EDITOR_URL}/?dialogue=${encodeURIComponent(usage.targetId)}`;
    return usage.nodeId ? `${base}&node=${encodeURIComponent(usage.nodeId)}` : base;
  }
  if (usage.editor === 'cutscene') {
    return `${CUTSCENE_EDITOR_URL}/?id=${encodeURIComponent(usage.targetId)}`;
  }
  const mapId = usage.mapId ?? '';
  return `${MAP_EDITOR_URL}/?map=${encodeURIComponent(mapId)}&object=${encodeURIComponent(usage.targetId)}`;
}

export function dataEditorHref(kind: string, id: string): string {
  return `${DATA_EDITOR_URL}/?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`;
}
