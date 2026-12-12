import type { RawWorldObject } from './grid-world';

export function getObjectProperty(object: RawWorldObject, name: string): unknown {
  return object.properties?.find((entry) => entry.name === name)?.value;
}

export function getStringProperty(
  object: RawWorldObject,
  name: string,
  fallback = '',
): string {
  const value = getObjectProperty(object, name);
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

export function getBooleanProperty(
  object: RawWorldObject,
  name: string,
  fallback = false,
): boolean {
  const value = getObjectProperty(object, name);
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return value === 'true';
  }
  return fallback;
}

export function getNumberProperty(
  object: RawWorldObject,
  name: string,
  fallback = 0,
): number {
  const value = getObjectProperty(object, name);
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function objectTile(object: RawWorldObject, tileSize = 32): {
  tileX: number;
  tileY: number;
  width: number;
  height: number;
} {
  return {
    tileX: Math.floor(object.x / tileSize),
    tileY: Math.floor(object.y / tileSize),
    width: Math.max(1, Math.round((object.width || tileSize) / tileSize)),
    height: Math.max(1, Math.round((object.height || tileSize) / tileSize)),
  };
}
