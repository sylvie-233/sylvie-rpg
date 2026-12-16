import type {
  GameState,
  QuestTrackerView,
  QuestView,
  RpgContentPack,
  WorldMapNodeView,
  WorldMapRegionView,
  WorldMapView,
} from '@sylvie/types';

export const DEFAULT_WORLD_REGION = '未分区';

export function isFastTravelUnlocked(
  content: RpgContentPack,
  state: Pick<GameState, 'flags'>,
  mapId: string,
): boolean {
  const def = content.maps[mapId]?.fastTravel;
  if (!def) return false;
  if (!state.flags[`waystone:${mapId}`]) return false;
  if (def.requiresFlag && !state.flags[def.requiresFlag]) return false;
  return true;
}

/** 由内容包地图元数据与访问记录构建世界地图/探索度视图 */
export function buildWorldMapView(
  content: RpgContentPack,
  state: Pick<GameState, 'currentMap' | 'visitedMaps' | 'flags'>,
): WorldMapView {
  const entries = Object.entries(content.maps);
  const allNodes: WorldMapNodeView[] = entries.map(([mapId, meta], index) => {
    const world = meta.world;
    const x =
      world && typeof world.x === 'number' && Number.isFinite(world.x)
        ? world.x
        : index % 5;
    const y =
      world && typeof world.y === 'number' && Number.isFinite(world.y)
        ? world.y
        : Math.floor(index / 5);
    const visited = Boolean(state.visitedMaps?.[mapId]) || state.currentMap === mapId;
    const fastTravel =
      meta.fastTravel &&
      typeof meta.fastTravel.name === 'string' &&
      meta.fastTravel.name.trim() &&
      typeof meta.fastTravel.spawn === 'string' &&
      meta.fastTravel.spawn.trim()
        ? {
            name: meta.fastTravel.name.trim(),
            unlocked: isFastTravelUnlocked(content, state, mapId),
            ...(meta.fastTravel.requiresFlag
              ? { requiresFlag: meta.fastTravel.requiresFlag }
              : {}),
          }
        : undefined;
    return {
      mapId,
      name: meta.name,
      region: world?.region?.trim() || DEFAULT_WORLD_REGION,
      x,
      y,
      ...(world?.icon ? { icon: world.icon } : {}),
      ...(world?.hidden ? { hidden: true } : {}),
      visited,
      current: state.currentMap === mapId,
      completion: visited ? 100 : 0,
      ...(fastTravel ? { fastTravel } : {}),
    };
  });
  const visible = allNodes.filter((node) => !node.hidden);
  const nodes = visible.length > 0 ? visible : allNodes;
  const regionMap = new Map<string, WorldMapNodeView[]>();
  for (const node of nodes) {
    const list = regionMap.get(node.region) ?? [];
    list.push(node);
    regionMap.set(node.region, list);
  }
  const regions: WorldMapRegionView[] = [...regionMap.entries()].map(
    ([name, regionNodes]) => {
      const visitedCount = regionNodes.filter((node) => node.visited).length;
      return {
        id: name,
        name,
        completion: Math.round((visitedCount / Math.max(1, regionNodes.length)) * 100),
        visitedCount,
        totalCount: regionNodes.length,
      };
    },
  );
  const visitedCount = nodes.filter((node) => node.visited).length;
  const totalFastTravelCount = nodes.filter((node) => node.fastTravel).length;
  const unlockedFastTravelCount = nodes.filter(
    (node) => node.fastTravel?.unlocked,
  ).length;
  return {
    regions,
    nodes,
    currentMapId: state.currentMap,
    visitedCount,
    totalCount: nodes.length,
    completion: Math.round((visitedCount / Math.max(1, nodes.length)) * 100),
    unlockedFastTravelCount,
    totalFastTravelCount,
  };
}

/** 选取 HUD 追踪任务：优先进行中的主线，否则首个进行中的支线 */
export function pickTrackedQuest(quests: QuestView[]): QuestTrackerView | null {
  const active = quests.filter((quest) => quest.status === 'active');
  const chosen = active.find((quest) => quest.kind === 'main') ?? active[0];
  if (!chosen) return null;
  return {
    id: chosen.id,
    title: chosen.title,
    kind: chosen.kind,
    objective: chosen.objective,
    stage: chosen.stage,
    totalStages: chosen.totalStages,
    ...(chosen.marker
      ? {
          marker: {
            mapId: chosen.marker.mapId,
            mapName: chosen.marker.mapName ?? chosen.marker.mapId,
            x: chosen.marker.x,
            y: chosen.marker.y,
            ...(chosen.marker.label ? { label: chosen.marker.label } : {}),
          },
        }
      : {}),
  };
}
