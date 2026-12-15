/**
 * 编辑器之间的深链地址配置。
 * 服务端在页面 bootstrap 时解析环境变量并下发给客户端，
 * 客户端只使用注入的配置，避免把构建期环境变量散落在组件中。
 */

export interface EditorLinks {
  map: string;
  dialogue: string;
  quest: string;
  data: string;
  achievement: string;
  cutscene: string;
}

export type EditorLinksEnv = Record<string, string | undefined>;

export const DEFAULT_EDITOR_LINKS: EditorLinks = {
  map: 'http://localhost:5175',
  dialogue: 'http://localhost:5176',
  quest: 'http://localhost:5178',
  data: 'http://localhost:5179',
  achievement: 'http://localhost:5180',
  cutscene: 'http://localhost:5181',
};

/** 每个编辑器地址支持 NEXT_PUBLIC_* 构建变量与无前缀的运行时变量覆盖 */
export const EDITOR_LINK_ENV_KEYS: Record<keyof EditorLinks, readonly string[]> = {
  map: ['NEXT_PUBLIC_MAP_EDITOR_URL', 'MAP_EDITOR_URL'],
  dialogue: ['NEXT_PUBLIC_DIALOGUE_EDITOR_URL', 'DIALOGUE_EDITOR_URL'],
  quest: ['NEXT_PUBLIC_QUEST_EDITOR_URL', 'QUEST_EDITOR_URL'],
  data: ['NEXT_PUBLIC_DATA_EDITOR_URL', 'DATA_EDITOR_URL'],
  achievement: ['NEXT_PUBLIC_ACHIEVEMENT_EDITOR_URL', 'ACHIEVEMENT_EDITOR_URL'],
  cutscene: ['NEXT_PUBLIC_CUTSCENE_EDITOR_URL', 'CUTSCENE_EDITOR_URL'],
};

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function readEnvUrl(
  env: EditorLinksEnv,
  keys: readonly string[],
): string | undefined {
  for (const key of keys) {
    const raw = env[key];
    if (typeof raw === 'string') {
      const value = normalizeBaseUrl(raw);
      if (value) {
        return value;
      }
    }
  }
  return undefined;
}

/** 解析编辑器深链地址；未配置时使用本地默认端口 */
export function resolveEditorLinks(env: EditorLinksEnv = {}): EditorLinks {
  const result = { ...DEFAULT_EDITOR_LINKS };
  for (const key of Object.keys(DEFAULT_EDITOR_LINKS) as (keyof EditorLinks)[]) {
    const override = readEnvUrl(env, EDITOR_LINK_ENV_KEYS[key]);
    if (override) {
      result[key] = override;
    }
  }
  return result;
}

export function dialogueHref(
  links: EditorLinks,
  dialogueId: string,
  nodeId?: string,
): string {
  const query = new URLSearchParams({ dialogue: dialogueId });
  if (nodeId) {
    query.set('node', nodeId);
  }
  return `${links.dialogue}/?${query.toString()}`;
}

export function achievementHref(links: EditorLinks, achievementId: string): string {
  return `${links.achievement}/?id=${encodeURIComponent(achievementId)}`;
}

export function mapHref(links: EditorLinks, mapId: string): string {
  return `${links.map}/?map=${encodeURIComponent(mapId)}`;
}

export function mapObjectHref(
  links: EditorLinks,
  mapId: string,
  objectName: string,
): string {
  return `${links.map}/?map=${encodeURIComponent(mapId)}&object=${encodeURIComponent(objectName)}`;
}

export function itemHref(links: EditorLinks, itemId: string): string {
  return `${links.data}/?kind=items&id=${encodeURIComponent(itemId)}`;
}

export function shopHref(links: EditorLinks, shopId: string): string {
  return `${links.data}/?kind=shops&id=${encodeURIComponent(shopId)}`;
}

export function questHref(links: EditorLinks, questId: string): string {
  return `${links.quest}/?id=${encodeURIComponent(questId)}`;
}

export function cutsceneHref(links: EditorLinks, cutsceneId: string): string {
  return `${links.cutscene}/?id=${encodeURIComponent(cutsceneId)}`;
}
