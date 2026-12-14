import { describe, expect, it } from 'vitest';

import {
  createMap,
  createObject,
  deleteObject,
  duplicateObject,
  floodFill,
  gidFromTileIndex,
  hitTestObject,
  moveMapLayer,
  isSolidTileIndex,
  normalizeMap,
  objectLayer,
  paintBrush,
  paintCell,
  parseMapJson,
  resizeMap,
  serializeMap,
  setObjectProperty,
  validateMapContent,
} from '../src/lib/map-utils';
import type { MapEditorReferences, TilesetMeta } from '../src/lib/types';

const META: TilesetMeta = {
  name: 'main',
  image: 'main.png',
  tileWidth: 32,
  tileHeight: 32,
  columns: 16,
  tileCount: 3,
  tiles: [
    { index: 0, name: 'grass', solid: false },
    { index: 1, name: 'water', solid: true },
    { index: 2, name: 'tree', solid: true },
  ],
};

function createTestMap() {
  return createMap({
    width: 6,
    height: 5,
    baseTileIndex: 0,
    meta: META,
  });
}

describe('地图数据工具', () => {
  it('创建地图时生成四个基础图层和图块碰撞属性', () => {
    const map = createTestMap();
    expect(map.width).toBe(6);
    expect(map.height).toBe(5);
    expect(map.layers.map((layer) => layer.name)).toEqual([
      'ground',
      'decor',
      'collision',
      'objects',
    ]);
    const ground = map.layers[0];
    expect(ground?.type).toBe('tilelayer');
    if (ground?.type === 'tilelayer') {
      expect(ground.data).toHaveLength(30);
      expect(new Set(ground.data)).toEqual(new Set([1]));
    }
    expect(isSolidTileIndex(map, 1)).toBe(true);
    expect(isSolidTileIndex(map, 0)).toBe(false);
  });

  it('绘制阻挡图块会同步碰撞层，擦除后恢复', () => {
    const map = createTestMap();
    const water = gidFromTileIndex(map, 1);
    expect(paintCell(map, 'decor', 2, 3, water)).toBe(true);
    const collision = map.layers.find((layer) => layer.name === 'collision');
    expect(collision?.type).toBe('tilelayer');
    if (collision?.type === 'tilelayer') {
      expect(collision.data[3 * map.width + 2]).toBe(water);
    }
    expect(paintCell(map, 'decor', 2, 3, 0)).toBe(true);
    if (collision?.type === 'tilelayer') {
      expect(collision.data[3 * map.width + 2]).toBe(0);
    }
  });

  it('洪水填充会替换连通区域并同步碰撞', () => {
    const map = createTestMap();
    const tree = gidFromTileIndex(map, 2);
    expect(floodFill(map, 'decor', 0, 0, tree)).toBe(true);
    const decor = map.layers.find((layer) => layer.name === 'decor');
    const collision = map.layers.find((layer) => layer.name === 'collision');
    if (decor?.type === 'tilelayer' && collision?.type === 'tilelayer') {
      expect(decor.data.every((gid) => gid === tree)).toBe(true);
      expect(collision.data.every((gid) => gid === tree)).toBe(true);
    }
  });

  it('可补齐缺失图层并扩展数据长度', () => {
    const map = normalizeMap(
      {
        width: 4,
        height: 3,
        layers: [
          {
            id: 1,
            name: 'ground',
            type: 'tilelayer',
            data: [1, 1],
          },
        ],
      },
      META,
    );
    expect(map.layers.map((layer) => layer.name)).toEqual([
      'ground',
      'decor',
      'collision',
      'objects',
    ]);
    const ground = map.layers[0];
    if (ground?.type === 'tilelayer') {
      expect(ground.data).toHaveLength(12);
      expect(ground.data[2]).toBe(0);
    }
  });

  it('对象创建、拖动、命中与删除', () => {
    const map = createTestMap();
    const npc = createObject(map, 'npc', 2, 3);
    expect(npc).not.toBeNull();
    expect(npc?.point).toBe(true);
    expect(npc?.x).toBe(80);
    expect(npc?.y).toBe(112);
    expect(npc?.properties?.find((entry) => entry.name === 'sprite')?.value).toBe(
      'villager',
    );

    const transition = createObject(map, 'transition', 1, 1);
    expect(transition?.point).toBeUndefined();
    expect(transition?.width).toBe(32);
    expect(transition?.height).toBe(32);

    const hit = hitTestObject(map, 80, 112, 1);
    expect(hit?.id).toBe(npc?.id);
    expect(hitTestObject(map, 300, 300, 1)).toBeNull();

    expect(deleteObject(map, transition!.id)).toBe(true);
    expect(objectLayer(map)?.objects).toHaveLength(1);
  });

  it('调整尺寸保留左上角内容并可序列化往返', () => {
    const map = createTestMap();
    paintCell(map, 'decor', 1, 1, gidFromTileIndex(map, 1));
    const resized = resizeMap(map, 8, 7);
    expect(resized.width).toBe(8);
    const decor = resized.layers.find((layer) => layer.name === 'decor');
    if (decor?.type === 'tilelayer') {
      expect(decor.data).toHaveLength(56);
      expect(decor.data[1 * 8 + 1]).toBe(2);
    }
    const restored = parseMapJson(serializeMap(resized), META);
    expect(restored.width).toBe(8);
    expect(restored.height).toBe(7);
    expect(restored.layers.map((layer) => layer.name)).toEqual([
      'ground',
      'decor',
      'collision',
      'objects',
    ]);
  });

  it('拒绝无效 JSON', () => {
    expect(() => parseMapJson('{oops', META)).toThrow('文件不是有效的 JSON');
  });

  it('校验地图对象对对话/物品/地图出生点的引用', () => {
    const references: MapEditorReferences = {
      dialogues: [{ id: 'elder', name: 'elder' }],
      items: [{ id: 'herb', name: '药草' }],
      encounters: [{ id: 'slime1', name: 'slime1' }],
      maps: [{ id: 'forest', name: '森林', spawns: ['entry'] }],
      flags: ['met_elder'],
      enemies: [],
      characters: [],
      sprites: ['villager'],
    };
    const map = createTestMap();
    const npc = createObject(map, 'npc', 1, 1)!;
    setObjectProperty(npc, 'dialogue', 'elder');
    const chest = createObject(map, 'chest', 2, 1)!;
    setObjectProperty(chest, 'itemId', 'herb');
    const transition = createObject(map, 'transition', 3, 1)!;
    setObjectProperty(transition, 'targetMap', 'forest');
    setObjectProperty(transition, 'targetSpawn', 'entry');
    setObjectProperty(transition, 'requiresFlag', 'met_elder');

    expect(
      validateMapContent(map, references).filter((issue) => issue.severity === 'error'),
    ).toEqual([]);

    setObjectProperty(npc, 'dialogue', 'missing_dialogue');
    setObjectProperty(chest, 'itemId', 'missing_item');
    setObjectProperty(transition, 'targetSpawn', 'missing_spawn');
    const errors = validateMapContent(map, references).filter(
      (issue) => issue.severity === 'error',
    );
    expect(errors).toHaveLength(3);
    expect(errors.map((issue) => issue.message).join(' ')).toContain(
      'missing_dialogue',
    );
  });

  it('方形笔刷按光标居中绘制并同步碰撞', () => {
    const map = createTestMap();
    const waterGid = gidFromTileIndex(map, 1);
    expect(paintBrush(map, 'ground', 0, 0, waterGid, 3)).toBe(true);
    const ground = map.layers.find((layer) => layer.name === 'ground');
    const collision = map.layers.find((layer) => layer.name === 'collision');
    expect(ground?.type).toBe('tilelayer');
    expect(collision?.type).toBe('tilelayer');
    if (ground?.type !== 'tilelayer' || collision?.type !== 'tilelayer') {
      return;
    }
    // 3×3 以 (0,0) 为中心，负坐标被裁剪，只有 4 格落在画布内
    expect(ground.data[0]).toBe(waterGid);
    expect(ground.data[1]).toBe(waterGid);
    expect(ground.data[6]).toBe(waterGid);
    expect(ground.data[7]).toBe(waterGid);
    expect(ground.data[2]).toBe(1);
    expect(collision.data[0]).toBeGreaterThan(0);
    expect(collision.data[2]).toBe(0);
  });

  it('复制对象生成唯一名称、新 ID 与偏移位置', () => {
    const map = createTestMap();
    const npc = createObject(map, 'npc', 1, 1)!;
    const copy = duplicateObject(map, npc.id)!;
    expect(copy.id).toBe(npc.id + 1);
    expect(copy.name).toBe(`${npc.name}_copy`);
    expect(copy.x).toBe(npc.x + 32);
    expect(copy.y).toBe(npc.y);
    expect(objectLayer(map)?.objects).toHaveLength(2);
    expect(map.nextobjectid).toBe(copy.id + 1);

    const second = duplicateObject(map, npc.id)!;
    expect(second.name).toBe(`${npc.name}_copy_2`);
    expect(duplicateObject(map, 9999)).toBeNull();
  });

  it('图层可以在图层列表中上移或下移', () => {
    const map = createTestMap();
    const before = map.layers.map((layer) => layer.name);
    expect(before[0]).toBe('ground');
    expect(moveMapLayer(map, 'decor', -1)).toBe(true);
    expect(map.layers.map((layer) => layer.name).slice(0, 2)).toEqual(['decor', 'ground']);
    expect(moveMapLayer(map, 'decor', 1)).toBe(true);
    expect(map.layers.map((layer) => layer.name)).toEqual(before);
    expect(moveMapLayer(map, 'ground', -1)).toBe(false);
    expect(moveMapLayer(map, 'missing', 1)).toBe(false);
  });
});
