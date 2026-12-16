import { describe, expect, it } from 'vitest';

import {
  applyTransitionSize,
  buildSpriteCatalog,
  cellsBetween,
  clearTileRegion,
  clipTileRect,
  combineVersions,
  copyTileRegion,
  createMap,
  createObject,
  cutTileRegion,
  deleteObject,
  duplicateObject,
  floodFill,
  gidFromTileIndex,
  hitTestObject,
  isValidNpcSchedule,
  moveMapLayer,
  isSolidTileIndex,
  normalizeMap,
  normalizeTileSelection,
  npcPreviewBounds,
  objectLayer,
  paintBrush,
  paintCell,
  parseMapJson,
  pasteTileClipboard,
  pickGidAt,
  pickTileAt,
  resizeMap,
  serializeMap,
  setObjectProperty,
  splitVersions,
  validateMapContent,
} from '../src/lib/map-utils';
import type { MapEditorReferences, MapMeta, TilesetMeta } from '../src/lib/types';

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

  it('创建地图使用阻挡基础图块时会填充碰撞层', () => {
    const map = createMap({ width: 4, height: 3, baseTileIndex: 1, meta: META });
    const collision = map.layers.find((layer) => layer.name === 'collision');
    expect(collision?.type).toBe('tilelayer');
    if (collision?.type === 'tilelayer') {
      expect(collision.data).toHaveLength(12);
      expect(new Set(collision.data)).toEqual(new Set([2]));
    }
    const soft = createTestMap();
    const softCollision = soft.layers.find((layer) => layer.name === 'collision');
    if (softCollision?.type === 'tilelayer') {
      expect(softCollision.data.every((gid) => gid === 0)).toBe(true);
    }
  });

  it('碰撞层锁定时普通图层绘制与剪贴板操作不会改写碰撞层', () => {
    const map = createTestMap();
    const collision = map.layers.find((layer) => layer.name === 'collision');
    if (collision?.type !== 'tilelayer') {
      throw new Error('缺少碰撞层');
    }
    collision.locked = true;
    const water = gidFromTileIndex(map, 1);
    expect(paintCell(map, 'decor', 1, 1, water)).toBe(true);
    expect(collision.data[1 * map.width + 1]).toBe(0);

    expect(
      pasteTileClipboard(
        map,
        'decor',
        { width: 1, height: 1, data: [water] },
        2,
        2,
      ),
    ).toBe(true);
    expect(collision.data[2 * map.width + 2]).toBe(0);

    expect(clearTileRegion(map, 'decor', { x: 1, y: 1, width: 1, height: 1 })).toBe(
      true,
    );
    expect(collision.data[1 * map.width + 1]).toBe(0);
    collision.locked = false;
    expect(paintCell(map, 'decor', 1, 1, water)).toBe(true);
    expect(collision.data[1 * map.width + 1]).toBe(water);
  });

  it('隐藏对象层不参与命中测试与选取', () => {
    const map = createTestMap();
    const npc = createObject(map, 'npc', 2, 3)!;
    expect(hitTestObject(map, npc.x, npc.y, 1)?.id).toBe(npc.id);
    const layer = objectLayer(map);
    if (!layer) {
      throw new Error('缺少对象层');
    }
    layer.visible = false;
    expect(hitTestObject(map, npc.x, npc.y, 1)).toBeNull();
    layer.visible = true;
    expect(hitTestObject(map, npc.x, npc.y, 1)?.id).toBe(npc.id);
  });

  it('点传送保持点命中，修改尺寸后转换为对齐当前格的矩形', () => {
    const map = createTestMap();
    const transition = createObject(map, 'transition', 2, 3)!;
    transition.point = true;
    transition.width = 0;
    transition.height = 0;
    expect(hitTestObject(map, transition.x, transition.y, 1)?.id).toBe(transition.id);
    expect(applyTransitionSize(transition, 2, 1, 32)).toBe(true);
    expect(transition.point).toBeUndefined();
    expect(transition.x).toBe(64);
    expect(transition.y).toBe(96);
    expect(transition.width).toBe(64);
    expect(transition.height).toBe(32);
    expect(hitTestObject(map, 64 + 40, 96 + 16, 1)?.id).toBe(transition.id);
    expect(applyTransitionSize(transition, 2, 1, 32)).toBe(false);
  });

  it('吸取图块会跳过碰撞层与隐藏图层并返回来源图层', () => {
    const map = createTestMap();
    const grass = gidFromTileIndex(map, 0);
    const water = gidFromTileIndex(map, 1);
    paintCell(map, 'ground', 1, 1, grass);
    paintCell(map, 'decor', 1, 1, water);
    expect(pickTileAt(map, 1, 1)).toEqual({ gid: water, layerName: 'decor' });
    const collision = map.layers.find((layer) => layer.name === 'collision');
    if (collision?.type === 'tilelayer') {
      collision.data[1 * map.width + 2] = water;
    }
    // 碰撞层存在图块时仍只吸取可见普通图层（此时命中 ground 基础图块）
    expect(pickTileAt(map, 2, 1)).toEqual({ gid: 1, layerName: 'ground' });
    const ground = map.layers.find((layer) => layer.name === 'ground');
    if (ground?.type === 'tilelayer') {
      ground.data[1 * map.width + 2] = 0;
    }
    expect(pickTileAt(map, 2, 1)).toBeNull();
    expect(pickGidAt(map, 2, 1)).toBe(0);
    const decor = map.layers.find((layer) => layer.name === 'decor');
    if (decor) {
      decor.visible = false;
    }
    expect(pickTileAt(map, 1, 1)).toEqual({ gid: grass, layerName: 'ground' });
  });

  it('矩形选区规范化并裁剪到地图边界', () => {
    expect(normalizeTileSelection(4, 3, 1, 1, 6, 5)).toEqual({
      x: 1,
      y: 1,
      width: 4,
      height: 3,
    });
    expect(normalizeTileSelection(-3, -2, 2, 1, 6, 5)).toEqual({
      x: 0,
      y: 0,
      width: 3,
      height: 2,
    });
    expect(normalizeTileSelection(10, 10, 12, 12, 6, 5)).toBeNull();
    expect(clipTileRect({ x: -2, y: 1, width: 4, height: 2 }, 6, 5)).toEqual({
      x: 0,
      y: 1,
      width: 2,
      height: 2,
    });
    expect(clipTileRect({ x: 7, y: 0, width: 2, height: 2 }, 6, 5)).toBeNull();
  });

  it('复制/剪切/粘贴/清除保留空图块并裁剪越界目标', () => {
    const map = createTestMap();
    const water = gidFromTileIndex(map, 1);
    const tree = gidFromTileIndex(map, 2);
    const decor = map.layers.find((layer) => layer.name === 'decor');
    if (decor?.type !== 'tilelayer') {
      throw new Error('缺少 decor 层');
    }
    decor.data[0] = water;
    decor.data[1] = 0;
    decor.data[map.width] = tree;
    decor.data[map.width + 1] = water;

    const copied = copyTileRegion(map, 'decor', { x: 0, y: 0, width: 2, height: 2 });
    expect(copied).toEqual({
      width: 2,
      height: 2,
      data: [water, 0, tree, water],
      sourceLayer: 'decor',
    });
    // 超出边界的复制会裁剪多余列
    const clippedCopy = copyTileRegion(map, 'decor', {
      x: 5,
      y: 4,
      width: 3,
      height: 2,
    });
    expect(clippedCopy).toEqual({
      width: 1,
      height: 1,
      data: [0],
      sourceLayer: 'decor',
    });

    // 粘贴保留 0 空图块，覆盖目标区域；越界部分被裁剪
    expect(pasteTileClipboard(map, 'decor', copied!, 4, 3)).toBe(true);
    expect(decor.data[3 * map.width + 4]).toBe(water);
    expect(decor.data[3 * map.width + 5]).toBe(0);
    expect(decor.data[4 * map.width + 4]).toBe(tree);
    expect(decor.data[4 * map.width + 5]).toBe(water);
    expect(decor.data[3 * map.width + 3]).toBe(0);

    // 剪切返回剪贴板并清空源区域
    const cut = cutTileRegion(map, 'decor', {
      x: 0,
      y: 0,
      width: 2,
      height: 2,
    });
    expect(cut?.changed).toBe(true);
    expect(cut?.clipboard.data).toEqual([water, 0, tree, water]);
    expect(decor.data[0]).toBe(0);
    expect(decor.data[map.width]).toBe(0);

    // 锁定图层不能剪切、清空或粘贴
    decor.locked = true;
    expect(
      cutTileRegion(map, 'decor', { x: 0, y: 0, width: 1, height: 1 }),
    ).toBeNull();
    expect(
      clearTileRegion(map, 'decor', { x: 4, y: 3, width: 1, height: 1 }),
    ).toBe(false);
    expect(
      pasteTileClipboard(map, 'decor', copied!, 0, 0),
    ).toBe(false);
  });

  it('快速拖动路径补全所有经过的图块格', () => {
    expect(cellsBetween(0, 0, 3, 0)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]);
    expect(cellsBetween(0, 0, 2, 2)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]);
    expect(cellsBetween(1, 1, 1, 1)).toEqual([{ x: 1, y: 1 }]);
  });

  it('NPC 预览范围遵循 displayHeight/scale/origin/offset 与敌人固定尺寸', () => {
    const map = createTestMap();
    const npc = createObject(map, 'npc', 2, 3)!;
    expect(npcPreviewBounds(npc, 32)).toEqual({
      x: 80 - 16,
      y: 112 - 16,
      width: 32,
      height: 32,
    });
    setObjectProperty(npc, 'displayHeight', 31);
    setObjectProperty(npc, 'originY', 1);
    setObjectProperty(npc, 'offsetY', 16);
    expect(npcPreviewBounds(npc, 32)).toEqual({
      x: 80 - 15.5,
      y: 112 + 16 - 31,
      width: 31,
      height: 31,
    });
    setObjectProperty(npc, 'scale', 2);
    expect(npcPreviewBounds(npc, 32)).toEqual({
      x: 80 + 0 - 32,
      y: 112 + 16 - 64,
      width: 64,
      height: 64,
    });
    setObjectProperty(npc, 'sprite', 'enemy:slime');
    expect(npcPreviewBounds(npc, 32)).toEqual({
      x: 80 - 26,
      y: 112 + 16 - 52,
      width: 52,
      height: 52,
    });
  });

  it('日程校验覆盖 parseNpcSchedule 的合法值', () => {
    for (const value of [
      '',
      'always',
      'day',
      'night',
      'dawn',
      'dusk',
      'dawn,night',
      'dawn,day,dusk',
      'DAY, Night',
    ]) {
      expect(isValidNpcSchedule(value), value).toBe(true);
    }
    for (const value of ['noon', 'day,noon', 'always,night', 'dawn,', ',night']) {
      expect(isValidNpcSchedule(value), value).toBe(false);
    }
  });

  it('运行时资源目录与 NPC 贴图/动画/帧/日程校验一致', () => {
    const catalog = buildSpriteCatalog({
      characterTextures: ['villager', 'elder'],
      enemyTextures: ['slime', 'shadow_knight'],
      atlases: [
        {
          key: 'star-seer-atlas',
          frames: ['star-seer_000', 'star-seer_001'],
          animations: ['idle'],
        },
        {
          key: 'future-visitor',
          frames: ['frame_0', 'frame_1'],
          animations: ['idle'],
        },
      ],
      characterDefs: [{ sprite: 'villager' }],
      enemyDefs: [{ sprite: 'shadow_knight' }],
    });
    expect(catalog.characterTextures).toEqual(['elder', 'villager']);
    expect(catalog.enemyTextures).toEqual(['shadow_knight', 'slime']);
    expect(catalog.atlasKeys).toEqual(['future-visitor', 'star-seer-atlas']);
    expect(catalog.animations).toContain('future-visitor-idle');
    expect(catalog.animations).toContain('star-seer-atlas-idle');
    expect(catalog.animations).toContain('villager-walk-down');
    expect(catalog.atlasFrames['star-seer-atlas']).toEqual([
      'star-seer_000',
      'star-seer_001',
    ]);
    expect(catalog.sprites).toContain('enemy:slime');
    expect(catalog.sprites).toContain('star-seer-atlas');
    expect(catalog.sprites).not.toContain('enemy:star-seer_000');

    const references: MapEditorReferences = {
      dialogues: [{ id: 'star_seer', name: 'star_seer' }],
      items: [{ id: 'herb', name: '药草' }],
      encounters: [],
      maps: [],
      flags: [],
      enemies: [],
      characters: [],
      sprites: catalog.sprites,
      spriteTextures: catalog.spriteTextures,
      characterTextures: catalog.characterTextures,
      enemyTextures: catalog.enemyTextures,
      atlasKeys: catalog.atlasKeys,
      animations: catalog.animations,
      atlasFrames: catalog.atlasFrames,
    };
    const map = createTestMap();
    createObject(map, 'spawn', 0, 0);
    const npc = createObject(map, 'npc', 1, 1)!;
    setObjectProperty(npc, 'dialogue', 'star_seer');
    setObjectProperty(npc, 'sprite', 'star-seer-atlas');
    setObjectProperty(npc, 'frame', 'star-seer_000');
    setObjectProperty(npc, 'animation', 'star-seer-atlas-idle');
    setObjectProperty(npc, 'schedule', 'dawn,night');
    expect(validateMapContent(map, references)).toEqual([]);

    setObjectProperty(npc, 'sprite', 'star-seer-atlas');
    setObjectProperty(npc, 'frame', 'missing_frame');
    setObjectProperty(npc, 'animation', 'missing-animation');
    setObjectProperty(npc, 'schedule', 'day,noon');
    const warnings = validateMapContent(map, references).map((issue) => issue.message);
    expect(warnings.join(' ')).toContain('NPC 图集帧不存在：missing_frame');
    expect(warnings.join(' ')).toContain('NPC 动画不存在：missing-animation');
    expect(warnings.join(' ')).toContain('NPC 日程无法识别：day,noon');

    setObjectProperty(npc, 'sprite', 'enemy:eclipse_guardian');
    setObjectProperty(npc, 'frame', 'star-seer_000');
    setObjectProperty(npc, 'animation', 'future-visitor-idle');
    setObjectProperty(npc, 'schedule', 'always');
    const enemyWarnings = validateMapContent(map, references).map(
      (issue) => issue.message,
    );
    expect(enemyWarnings.join(' ')).toContain(
      'NPC 敌人贴图纹理不存在：eclipse_guardian',
    );
    expect(enemyWarnings.join(' ')).toContain('NPC frame 仅适用于图集贴图');

    setObjectProperty(npc, 'sprite', 'enemy:star-seer-atlas');
    setObjectProperty(npc, 'frame', 'star-seer_001');
    setObjectProperty(npc, 'animation', 'future-visitor-idle');
    expect(
      validateMapContent(map, references).filter((issue) => issue.severity === 'warning'),
    ).toEqual([]);
  });

  it('NPC 巡逻路线与营业时间字段参与校验', () => {
    const references: MapEditorReferences = {
      dialogues: [{ id: 'villager', name: 'villager' }],
      items: [],
      encounters: [],
      maps: [],
      flags: [],
      enemies: [],
      characters: [],
      sprites: ['villager'],
    };
    const map = createTestMap();
    createObject(map, 'spawn', 0, 0);
    const npc = createObject(map, 'npc', 1, 1)!;
    setObjectProperty(npc, 'dialogue', 'villager');
    setObjectProperty(npc, 'sprite', 'villager');
    setObjectProperty(npc, 'patrol', '2,2;4,2');
    setObjectProperty(npc, 'activeHours', '08:00-20:00');
    setObjectProperty(npc, 'wanderRadius', 2);
    expect(
      validateMapContent(map, references).filter((issue) => issue.severity === 'error'),
    ).toEqual([]);

    setObjectProperty(npc, 'patrol', '2,2;bad');
    setObjectProperty(npc, 'activeHours', '25:00-20:00');
    setObjectProperty(npc, 'wanderRadius', 30);
    const issues = validateMapContent(map, references);
    expect(
      issues.some((issue) => issue.severity === 'error' && issue.message.includes('巡逻路线格式无效')),
    ).toBe(true);
    expect(
      issues.some((issue) => issue.severity === 'error' && issue.message.includes('营业/出现时间格式无效')),
    ).toBe(true);
    expect(issues.some((issue) => issue.message.includes('游荡半径'))).toBe(true);

    setObjectProperty(npc, 'patrol', '2,2;99,2');
    setObjectProperty(npc, 'activeHours', '08:00-12:00,13:00-20:00');
    const outOfBounds = validateMapContent(map, references);
    expect(outOfBounds.some((issue) => issue.message.includes('巡逻路点越界'))).toBe(true);
    expect(
      outOfBounds.filter((issue) => issue.severity === 'error'),
    ).toEqual([]);
  });

  it('采集/破坏/传送石/秘密/区域事件/明雷敌人参与校验', () => {
    const references: MapEditorReferences = {
      dialogues: [],
      items: [{ id: 'herb', name: '药草' }],
      encounters: [{ id: 'slime1', name: '史莱姆' }],
      maps: [],
      flags: [],
      enemies: [{ id: 'slime', name: '史莱姆' }],
      characters: [],
      sprites: ['world-objects', 'enemy:slime'],
      spriteTextures: ['world-objects'],
      enemyTextures: ['slime'],
      atlasKeys: ['world-objects'],
      atlasFrames: { 'world-objects': ['herb', 'waystone'] },
      weathers: [{ id: 'rain', name: '细雨' }],
      cutscenes: [{ id: 'intro_scene', name: '开场' }],
    };
    const map = createTestMap();
    createObject(map, 'spawn', 0, 0);
    const gather = createObject(map, 'gather', 1, 1)!;
    setObjectProperty(gather, 'itemId', 'herb');
    setObjectProperty(gather, 'requiresWeather', 'rain');
    setObjectProperty(gather, 'sprite', 'world-objects');
    setObjectProperty(gather, 'frame', 'herb');
    const breakable = createObject(map, 'breakable', 2, 2)!;
    setObjectProperty(breakable, 'itemId', 'herb');
    createObject(map, 'waystone', 3, 1);
    const secret = createObject(map, 'secret', 4, 1)!;
    setObjectProperty(secret, 'itemId', 'herb');
    const area = createObject(map, 'area_trigger', 1, 3)!;
    setObjectProperty(area, 'cutsceneId', 'intro_scene');
    setObjectProperty(area, 'requiresWeather', 'rain');
    const roamer = createObject(map, 'field_enemy', 4, 3)!;
    setObjectProperty(roamer, 'encounterId', 'slime1');
    setObjectProperty(roamer, 'sprite', 'enemy:slime');
    setObjectProperty(roamer, 'patrol', '4,3;5,3');
    expect(
      validateMapContent(map, references).filter((issue) => issue.severity === 'error'),
    ).toEqual([]);

    setObjectProperty(gather, 'itemId', 'ghost');
    setObjectProperty(gather, 'requiresWeather', 'storm');
    setObjectProperty(area, 'cutsceneId', 'missing_scene');
    setObjectProperty(roamer, 'encounterId', 'missing_encounter');
    setObjectProperty(roamer, 'patrol', 'bad');
    const issues = validateMapContent(map, references);
    expect(issues.some((issue) => issue.severity === 'error' && issue.message.includes('采集点物品不存在'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('限定天气不存在：storm'))).toBe(true);
    expect(issues.some((issue) => issue.severity === 'error' && issue.message.includes('区域事件演出不存在'))).toBe(true);
    expect(issues.some((issue) => issue.severity === 'error' && issue.message.includes('明雷敌人遭遇不存在'))).toBe(true);
    expect(issues.some((issue) => issue.severity === 'error' && issue.message.includes('明雷敌人巡逻路线格式无效'))).toBe(true);
  });

  it('世界地图与快速旅行元数据参与校验', () => {
    const references: MapEditorReferences = {
      dialogues: [],
      items: [],
      encounters: [],
      maps: [],
      flags: ['fast_unlock'],
      enemies: [],
      characters: [],
      sprites: [],
    };
    const map = createTestMap();
    createObject(map, 'spawn', 0, 0);
    createObject(map, 'waystone', 1, 1);
    const validMeta: MapMeta = {
      id: 'test',
      name: '测试',
      width: 6,
      height: 5,
      safe: true,
      encounterRate: 0,
      encounters: [],
      world: { x: 2, y: 3, region: '测试区' },
      fastTravel: { name: '测试村', spawn: 'spawn_1', requiresFlag: 'fast_unlock' },
    };
    // 生成的 spawn 名称是 spawn_<id>
    const spawnName = objectLayer(map)!.objects.find((object) => object.type === 'spawn')!.name;
    validMeta.fastTravel = { name: '测试村', spawn: spawnName, requiresFlag: 'fast_unlock' };
    expect(validateMapContent(map, references, validMeta)).toEqual([]);

    const invalidMeta: MapMeta = {
      ...validMeta,
      world: { x: Number.NaN, y: 1 },
      fastTravel: { name: '', spawn: 'missing_spawn', requiresFlag: 'unknown_flag' },
    };
    const issues = validateMapContent(map, references, invalidMeta);
    expect(issues.some((issue) => issue.severity === 'error' && issue.message.includes('世界地图坐标'))).toBe(true);
    expect(issues.some((issue) => issue.severity === 'error' && issue.message.includes('快速旅行名称不能为空'))).toBe(true);
    expect(issues.some((issue) => issue.severity === 'error' && issue.message.includes('快速旅行出生点不存在'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('requiresFlag 未在内容包中出现'))).toBe(true);
  });

  it('版本指纹可组合与解析，非法格式返回 null', () => {
    const token = combineVersions('abc123', 'def456');
    expect(splitVersions(token)).toEqual({
      mapVersion: 'abc123',
      metaVersion: 'def456',
    });
    expect(splitVersions('missing:def456')).toEqual({
      mapVersion: 'missing',
      metaVersion: 'def456',
    });
    expect(splitVersions('nocolon')).toBeNull();
    expect(splitVersions(':meta')).toBeNull();
    expect(splitVersions('map:')).toBeNull();
    expect(splitVersions('a:b:c')).toBeNull();
  });
});
