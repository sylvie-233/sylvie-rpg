import type { MapMeta } from '@sylvie/types';

import mapsJson from './maps.json';

export const MAP_LIST = mapsJson as unknown as MapMeta[];

export const MAPS: Record<string, MapMeta> = Object.fromEntries(
  MAP_LIST.map((map) => [map.id, map]),
);

export function getMapMeta(id: string): MapMeta | undefined {
  return MAPS[id];
}

export function getMapName(id: string): string {
  return MAPS[id]?.name ?? id;
}
