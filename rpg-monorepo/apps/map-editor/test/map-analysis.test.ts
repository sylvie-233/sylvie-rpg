import { describe, expect, it } from 'vitest';

import {
  analyzeMapReachability,
  buildMapGraph,
  createMap,
  createObject,
  gidFromTileIndex,
  isReachableCell,
  paintCell,
  setObjectProperty,
  validateMapContent,
  validateMapReachability,
} from '../src/lib/map-utils';
import type { BuildMapGraphOptions } from '../src/lib/map-analysis';
import type {
  MapEditorReferences,
  MapFile,
  TiledMap,
  TilesetMeta,
} from '../src/lib/types';
import type { DialogueDef, MapMeta } from '@sylvie/types';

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

const REFERENCES: MapEditorReferences = {
  dialogues: [{ id: 'talk', name: 'talk' }],
  items: [{ id: 'herb', name: '药草' }],
  encounters: [],
  maps: [],
  flags: ['met_elder'],
  enemies: [],
  characters: [],
  sprites: ['villager'],
};

function testMap(width = 6, height = 5): TiledMap {
  return createMap({ width, height, baseTileIndex: 0, meta: META });
}

function blockCell(map: TiledMap, x: number, y: number): void {
  const gid = gidFromTileIndex(map, 1);
  expect(paintCell(map, 'collision', x, y, gid)).toBe(true);
}

function unblockCell(map: TiledMap, x: number, y: number): void {
  expect(paintCell(map, 'collision', x, y, 0)).toBe(true);
}

function addSpawn(map: TiledMap, name: string, x: number, y: number) {
  const spawn = createObject(map, 'spawn', x, y);
  if (!spawn) {
    throw new Error('无法创建出生点');
  }
  spawn.name = name;
  return spawn;
}

function addNpc(
  map: TiledMap,
  name: string,
  x: number,
  y: number,
  properties: Record<string, string | number | boolean> = {},
) {
  const npc = createObject(map, 'npc', x, y);
  if (!npc) {
    throw new Error('无法创建 NPC');
  }
  npc.name = name;
  setObjectProperty(npc, 'dialogue', 'talk');
  for (const [key, value] of Object.entries(properties)) {
    setObjectProperty(npc, key, value);
  }
  return npc;
}

function addTransition(
  map: TiledMap,
  name: string,
  x: number,
  y: number,
  targetMap: string,
  targetSpawn: string,
  options: { width?: number; height?: number; requiresFlag?: string } = {},
) {
  const transition = createObject(map, 'transition', x, y);
  if (!transition) {
    throw new Error('无法创建传送区域');
  }
  transition.name = name;
  if (options.width || options.height) {
    transition.width = (options.width ?? 1) * 32;
    transition.height = (options.height ?? 1) * 32;
  }
  setObjectProperty(transition, 'targetMap', targetMap);
  setObjectProperty(transition, 'targetSpawn', targetSpawn);
  if (options.requiresFlag) {
    setObjectProperty(transition, 'requiresFlag', options.requiresFlag);
  }
  return transition;
}

function makeMapFile(
  id: string,
  build: (map: TiledMap) => void,
  width = 6,
  height = 5,
): MapFile {
  const map = testMap(width, height);
  build(map);
  return { fileName: `${id}.json`, map };
}

function makeMetaList(ids: string[]): MapMeta[] {
  return ids.map((id) => ({
    id,
    name: id === 'village' ? '风见村' : `地图 ${id}`,
    width: 6,
    height: 5,
    safe: false,
    encounterRate: 0,
    encounters: [],
  }));
}

function buildGraph(
  files: MapFile[],
  dialogues?: Record<string, DialogueDef>,
  options: Partial<BuildMapGraphOptions> = {},
) {
  return buildMapGraph(files, makeMetaList(files.map((file) => file.fileName.replace(/\.json$/i, ''))), {
    dialogues,
    references: REFERENCES,
    ...options,
  });
}

describe('地图可达性分析', () => {
  it('从出生点出发可达整张开放地图，并识别交互对象与传送区域', () => {
    const map = testMap(6, 5);
    addSpawn(map, 'start', 0, 0);
    addNpc(map, 'npc_guard', 1, 2);
    const chest = createObject(map, 'chest', 2, 1)!;
    const sign = createObject(map, 'sign', 3, 1)!;
    createObject(map, 'savepoint', 4, 1);
    createObject(map, 'spring', 5, 1);
    addTransition(map, 'to_forest', 4, 3, 'forest', 'entry', {
      width: 2,
      height: 1,
    });

    const result = analyzeMapReachability(map);
    // NPC 默认 solid=true，占据 (1,2) 一格，其余 29 格均可达
    expect(result.reachableCount).toBe(29);
    expect(result.walkableCount).toBe(29);
    expect(result.blockedGrid[2 * 6 + 1]).toBe(true);
    expect(result.noSpawn).toBe(false);
    expect(result.noWalkableCells).toBe(false);
    expect(result.unreachableSpawns).toEqual([]);
    expect(result.unreachableObjects).toEqual([]);
    expect(result.interactions).toHaveLength(5);
    expect(result.transitions).toHaveLength(1);
    expect(result.transitions[0]?.widthTiles).toBe(2);
    expect(isReachableCell(result, 5, 4)).toBe(true);
    expect(isReachableCell(result, 6, 0)).toBe(false);
    expect(chest.id).toBeGreaterThan(0);
    expect(sign.id).toBeGreaterThan(0);
  });

  it('阻挡墙后的 NPC、宝箱与传送区域不可达，并产生 warning 级问题', () => {
    const map = testMap(8, 6);
    addSpawn(map, 'start', 0, 0);
    for (let y = 0; y < 6; y += 1) {
      blockCell(map, 4, y);
    }
    const unreachableNpc = addNpc(map, 'npc_far', 5, 2);
    const unreachableChest = createObject(map, 'chest', 6, 1)!;
    setObjectProperty(unreachableChest, 'itemId', 'herb');
    const unreachableTransition = addTransition(
      map,
      'to_far',
      6,
      4,
      'forest',
      'entry',
    );
    const reachableSign = createObject(map, 'sign', 3, 1)!;
    setObjectProperty(reachableSign, 'text', '此处右转');

    const result = analyzeMapReachability(map);
    expect(result.reachableCount).toBe(24);
    expect(result.walkableCount).toBe(41);
    expect(result.unreachableInteractions.map((entry) => entry.objectId).sort()).toEqual(
      [unreachableNpc.id, unreachableChest.id].sort(),
    );
    expect(
      result.unreachableTransitions.map((entry) => entry.objectId),
    ).toEqual([unreachableTransition.id]);
    expect(result.unreachableObjects).toHaveLength(3);

    const issues = validateMapReachability(map);
    expect(issues.every((issue) => issue.severity === 'warning')).toBe(true);
    expect(issues.map((issue) => issue.objectId)).toEqual(
      expect.arrayContaining([
        unreachableNpc.id,
        unreachableChest.id,
        unreachableTransition.id,
      ]),
    );
    expect(issues.some((issue) => issue.message.includes('传送区域'))).toBe(true);
  });

  it('可交互对象目标格或相邻格可达即视为可达', () => {
    const adjacentMap = testMap(5, 5);
    addSpawn(adjacentMap, 'start', 0, 0);
    const npc = addNpc(adjacentMap, 'npc_solid', 2, 2, { solid: true });
    const adjacentResult = analyzeMapReachability(adjacentMap);
    expect(adjacentResult.interactions.find((entry) => entry.objectId === npc.id)?.reachable).toBe(
      true,
    );

    const enclosedMap = testMap(5, 5);
    addSpawn(enclosedMap, 'start', 0, 0);
    blockCell(enclosedMap, 1, 2);
    blockCell(enclosedMap, 3, 2);
    blockCell(enclosedMap, 2, 1);
    blockCell(enclosedMap, 2, 3);
    const enclosedNpc = addNpc(enclosedMap, 'npc_boxed', 2, 2, { solid: true });
    const enclosed = analyzeMapReachability(enclosedMap);
    expect(
      enclosed.interactions.find((entry) => entry.objectId === enclosedNpc.id)?.reachable,
    ).toBe(false);
    expect(enclosed.unreachableInteractions.map((entry) => entry.objectId)).toContain(
      enclosedNpc.id,
    );
  });

  it('阻挡 NPC 会封路，非阻挡 NPC 不阻挡；hideFlag/日程对象标记为动态', () => {
    const map = testMap(7, 3);
    addSpawn(map, 'start', 0, 1);
    blockCell(map, 3, 0);
    blockCell(map, 3, 2);
    const npc = addNpc(map, 'npc_gate', 3, 1, { solid: true });
    const chest = createObject(map, 'chest', 6, 1)!;
    setObjectProperty(chest, 'itemId', 'herb');

    const blocked = analyzeMapReachability(map);
    expect(blocked.unreachableInteractions.map((entry) => entry.objectId)).toContain(
      chest.id,
    );
    expect(blocked.dynamicObjectIds).toEqual([]);

    setObjectProperty(npc, 'solid', false);
    const passable = analyzeMapReachability(map);
    expect(passable.reachableCount).toBe(passable.walkableCount);
    expect(passable.unreachableInteractions).toEqual([]);
    expect(passable.dynamicObjectIds).toEqual([]);

    setObjectProperty(npc, 'solid', true);
    setObjectProperty(npc, 'hideFlag', 'gate_open');
    const hidden = analyzeMapReachability(map);
    // 初始状态按可见/阻挡处理，但标记为动态对象
    expect(hidden.dynamicObjectIds).toContain(npc.id);
    expect(hidden.unreachableInteractions.map((entry) => entry.objectId)).toContain(
      chest.id,
    );

    setObjectProperty(npc, 'hideFlag', '');
    setObjectProperty(npc, 'schedule', 'day');
    const scheduled = analyzeMapReachability(map);
    expect(scheduled.dynamicObjectIds).toContain(npc.id);
    expect(scheduled.interactions.find((entry) => entry.objectId === npc.id)?.dynamic).toBe(
      true,
    );

    setObjectProperty(npc, 'schedule', 'always');
    expect(analyzeMapReachability(map).dynamicObjectIds).toEqual([]);

    setObjectProperty(npc, 'schedule', 'dawn,day,dusk,night');
    expect(analyzeMapReachability(map).dynamicObjectIds).toEqual([]);
  });

  it('处理无出生点、出生点在阻挡格、地图外与完全没有可行走格', () => {
    const noSpawnMap = testMap(5, 5);
    const chest = createObject(noSpawnMap, 'chest', 2, 2)!;
    setObjectProperty(chest, 'itemId', 'herb');
    const noSpawn = analyzeMapReachability(noSpawnMap);
    expect(noSpawn.noSpawn).toBe(true);
    expect(noSpawn.noWalkableCells).toBe(false);
    expect(noSpawn.reachableCount).toBe(0);
    expect(noSpawn.unreachableInteractions.map((entry) => entry.objectId)).toEqual([
      chest.id,
    ]);
    const noSpawnIssues = validateMapReachability(noSpawnMap);
    expect(noSpawnIssues.every((issue) => issue.severity === 'warning')).toBe(true);
    expect(noSpawnIssues.map((issue) => issue.message).join(' ')).toContain(
      '没有出生点',
    );

    const blockedSpawnMap = testMap(5, 5);
    const blockedSpawn = addSpawn(blockedSpawnMap, 'start', 1, 1);
    blockCell(blockedSpawnMap, 1, 1);
    const blockedSpawnResult = analyzeMapReachability(blockedSpawnMap);
    expect(blockedSpawnResult.unreachableSpawns).toHaveLength(1);
    expect(blockedSpawnResult.unreachableSpawns[0]).toMatchObject({
      objectId: blockedSpawn.id,
      reason: 'blocked',
      reachable: false,
    });
    expect(blockedSpawnResult.reachableCount).toBe(0);
    expect(blockedSpawnResult.unreachableSpawns[0]?.tileX).toBe(1);

    const outsideMap = testMap(5, 5);
    const outsideSpawn = addSpawn(outsideMap, 'outside', 0, 0);
    outsideSpawn.x = 500;
    outsideSpawn.y = 500;
    const outsideResult = analyzeMapReachability(outsideMap);
    expect(outsideResult.unreachableSpawns[0]).toMatchObject({
      objectId: outsideSpawn.id,
      reason: 'out-of-bounds',
    });

    const allBlockedMap = testMap(4, 4);
    addSpawn(allBlockedMap, 'start', 0, 0);
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        blockCell(allBlockedMap, x, y);
      }
    }
    const allBlocked = analyzeMapReachability(allBlockedMap);
    expect(allBlocked.walkableCount).toBe(0);
    expect(allBlocked.noWalkableCells).toBe(true);
    expect(allBlocked.noSpawn).toBe(false);
    const allBlockedIssues = validateMapReachability(allBlockedMap);
    expect(allBlockedIssues.map((issue) => issue.message).join(' ')).toContain(
      '没有可行走格',
    );
  });

  it('传送区域按运行时语义要求区域内至少一格可达', () => {
    const map = testMap(8, 5);
    addSpawn(map, 'start', 0, 0);
    for (let y = 0; y < 5; y += 1) {
      blockCell(map, 3, y);
    }
    const transition = addTransition(map, 'to_far', 4, 1, 'forest', 'entry', {
      width: 2,
      height: 2,
    });

    const cutOff = analyzeMapReachability(map);
    expect(cutOff.unreachableTransitions.map((entry) => entry.objectId)).toEqual([
      transition.id,
    ]);

    unblockCell(map, 3, 2);
    const opened = analyzeMapReachability(map);
    expect(opened.unreachableTransitions).toEqual([]);
    expect(opened.transitions[0]?.reachable).toBe(true);
  });

  it('多格传送区域仅一格可达也视为可达', () => {
    const map = testMap(6, 5);
    addSpawn(map, 'start', 0, 0);
    const transition = addTransition(map, 'to_corner', 2, 2, 'forest', 'entry', {
      width: 2,
      height: 2,
    });
    blockCell(map, 2, 2);
    blockCell(map, 2, 3);
    blockCell(map, 3, 2);
    // (3,3) 仍可通过外围到达
    const result = analyzeMapReachability(map);
    expect(result.transitions.find((entry) => entry.objectId === transition.id)?.reachable).toBe(
      true,
    );
  });

  it('validateMapContent 合并可达性 warning 且不升级为 error', () => {
    const map = testMap(6, 5);
    addSpawn(map, 'start', 0, 0);
    const result = analyzeMapReachability(map);
    const issues = validateMapContent(
      map,
      {
        ...REFERENCES,
        maps: [{ id: 'test', name: '测试', spawns: ['start'] }],
      },
      undefined,
      result,
    );
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(issues).toEqual([]);
  });

  it('对象层更名或存在额外对象层时给出运行时 warning', () => {
    const map = testMap(6, 5);
    addSpawn(map, 'start', 0, 0);
    const chest = createObject(map, 'chest', 2, 2)!;
    setObjectProperty(chest, 'itemId', 'herb');
    const layer = map.layers.find(
      (entry) => entry.type === 'objectgroup' && entry.name === 'objects',
    );
    if (!layer) {
      throw new Error('缺少对象层');
    }
    layer.name = 'entities';

    const renamedIssues = validateMapContent(map, REFERENCES);
    expect(renamedIssues.some((issue) => issue.severity === 'error')).toBe(false);
    expect(
      renamedIssues.some(
        (issue) =>
          issue.severity === 'warning' &&
          issue.message.includes('运行时仅读取名为 objects'),
      ),
    ).toBe(true);

    layer.name = 'objects';
    map.layers.push({
      id: 99,
      name: 'extra_objects',
      type: 'objectgroup',
      objects: [structuredClone(chest)],
    });
    const extraIssues = validateMapContent(map, REFERENCES);
    expect(
      extraIssues.some(
        (issue) =>
          issue.severity === 'warning' &&
          issue.message.includes('extra_objects'),
      ),
    ).toBe(true);

    // 修复图层名后仅剩 warning 且不阻塞保存
    const original = map.layers.find(
      (entry) => entry.type === 'objectgroup' && entry.name === 'objects',
    );
    const extraLayer = map.layers.find(
      (entry) => entry.type === 'objectgroup' && entry.name === 'extra_objects',
    );
    if (extraLayer) {
      map.layers.splice(map.layers.indexOf(extraLayer), 1);
    }
    const clean = validateMapContent(map, {
      ...REFERENCES,
      maps: [{ id: 'test', name: '测试', spawns: ['start'] }],
    });
    expect(clean.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(original?.type).toBe('objectgroup');
  });
});

describe('跨地图连接图谱', () => {
  it('汇总传送对象的来源/目标、坐标、旗帜并解析地图名称', () => {
    const files = [
      makeMapFile('village', (map) => {
        addSpawn(map, 'start', 0, 0);
        addSpawn(map, 'elder_door', 2, 1);
        addTransition(map, 'door_elder', 2, 1, 'elder_house', 'entry', {
          requiresFlag: 'met_elder',
        });
      }),
      makeMapFile('elder_house', (map) => {
        addSpawn(map, 'entry', 0, 0);
        addTransition(map, 'exit', 4, 3, 'village', 'elder_door', {
          width: 2,
          height: 1,
        });
      }),
      makeMapFile('forest', (map) => {
        addSpawn(map, 'from_village', 1, 1);
      }),
    ];
    const graph = buildGraph(files);
    expect(graph.stats).toMatchObject({
      mapCount: 3,
      edgeCount: 2,
      transitionEdgeCount: 2,
      dialogueWarpCount: 0,
      brokenEdgeCount: 0,
      orphanMapCount: 1,
      orphanMapIds: ['forest'],
      duplicateGroupCount: 0,
      externalDialogueWarpCount: 0,
    });
    expect(graph.initialMapId).toBe('village');
    expect(graph.nodes.map((node) => node.mapId)).toEqual([
      'elder_house',
      'forest',
      'village',
    ]);
    const village = graph.nodes.find((node) => node.mapId === 'village')!;
    const house = graph.nodes.find((node) => node.mapId === 'elder_house')!;
    const forest = graph.nodes.find((node) => node.mapId === 'forest')!;
    expect(village.name).toBe('风见村');
    expect(village.initial).toBe(true);
    expect(village.spawnNames).toEqual(['elder_door', 'start']);
    expect(village.outgoing).toHaveLength(1);
    expect(village.incoming).toHaveLength(1);
    const outEdge = village.outgoing[0]!;
    expect(outEdge).toMatchObject({
      kind: 'transition',
      sourceMapId: 'village',
      sourceLabel: 'door_elder',
      targetMapId: 'elder_house',
      targetMapName: '地图 elder_house',
      targetSpawnId: 'entry',
      targetMapExists: true,
      targetSpawnExists: true,
      valid: true,
      requiresFlag: 'met_elder',
      flagKnown: true,
      tileX: 2,
      tileY: 1,
      widthTiles: 1,
      heightTiles: 1,
      external: false,
      duplicate: false,
    });
    expect(outEdge.issues).toEqual([]);
    expect(house.incoming).toEqual([outEdge]);
    expect(house.outgoing[0]).toMatchObject({
      sourceLabel: 'exit',
      targetMapId: 'village',
      targetSpawnId: 'elder_door',
      tileX: 4,
      tileY: 3,
      widthTiles: 2,
      heightTiles: 1,
      valid: true,
    });
    expect(village.incoming).toEqual(house.outgoing);
    expect(forest.orphan).toBe(true);
    expect(forest.outgoing).toEqual([]);
    expect(graph.issues.map((issue) => issue.code)).toEqual(['orphan-map']);
    expect(graph.issues[0]?.mapId).toBe('forest');
  });

  it('检测目标地图缺失、目标出生点缺失与空目标配置', () => {
    const files = [
      makeMapFile('a', (map) => {
        addSpawn(map, 'start', 0, 0);
        addTransition(map, 'to_ghost', 1, 1, 'ghost', 'entry');
        addTransition(map, 'bad_spawn', 2, 2, 'b', 'missing_spawn');
        addTransition(map, 'no_target', 3, 3, '', '');
      }),
      makeMapFile('b', (map) => {
        addSpawn(map, 'entry', 0, 0);
      }),
    ];
    const graph = buildGraph(files);
    expect(graph.stats.brokenEdgeCount).toBe(3);
    expect(graph.brokenEdges).toHaveLength(3);
    const ghost = graph.edges.find((edge) => edge.objectName === 'to_ghost')!;
    expect(ghost).toMatchObject({
      targetMapExists: false,
      targetSpawnExists: false,
      valid: false,
      brokenReason: 'missing-target-map',
    });
    expect(ghost.issues[0]).toContain('目标地图不存在');
    const badSpawn = graph.edges.find((edge) => edge.objectName === 'bad_spawn')!;
    expect(badSpawn).toMatchObject({
      targetMapExists: true,
      targetSpawnExists: false,
      valid: false,
      brokenReason: 'missing-target-spawn',
    });
    expect(badSpawn.issues[0]).toContain('没有出生点');
    const noTarget = graph.edges.find((edge) => edge.objectName === 'no_target')!;
    expect(noTarget).toMatchObject({
      valid: false,
      brokenReason: 'empty-target-map',
    });
    expect(noTarget.issues[0]).toContain('未设置目标地图');
    const nodeA = graph.nodes.find((node) => node.mapId === 'a')!;
    expect(nodeA.outgoing).toHaveLength(3);
    expect(nodeA.brokenOutgoing).toHaveLength(3);
    const nodeB = graph.nodes.find((node) => node.mapId === 'b')!;
    expect(nodeB.incoming).toHaveLength(1);
    expect(nodeB.incoming[0]?.valid).toBe(false);
    expect(nodeB.brokenIncoming).toHaveLength(1);
    expect(graph.issues.filter((issue) => issue.code === 'broken-edge')).toHaveLength(3);
    expect(
      graph.issues
        .filter((issue) => issue.code === 'broken-edge')
        .every((issue) => issue.severity === 'error'),
    ).toBe(true);
  });

  it('提取对话节点与选项中的 warp，推断来源地图并区分外部入边', () => {
    const files = [
      makeMapFile('village', (map) => {
        addSpawn(map, 'start', 0, 0);
        addNpc(map, 'npc_elder', 1, 1, { dialogue: 'elder' });
        addTransition(map, 'to_forest', 5, 4, 'forest', 'from_village');
      }),
      makeMapFile('forest', (map) => {
        addSpawn(map, 'from_village', 0, 0);
        addNpc(map, 'npc_lost', 1, 1, { dialogue: 'lost' });
      }),
      makeMapFile('cave', (map) => {
        addSpawn(map, 'entry', 0, 0);
      }),
    ];
    const dialogues: Record<string, DialogueDef> = {
      elder: {
        id: 'elder',
        entry: 'n1',
        speaker: '长老',
        nodes: {
          n1: {
            text: '去森林吧',
            effects: [{ type: 'warp', mapId: 'forest', spawn: 'from_village' }],
          },
          n2: {
            text: '或者去洞穴',
            choices: [
              {
                label: '前往洞穴',
                effects: [{ type: 'warp', mapId: 'cave', spawn: 'entry' }],
              },
            ],
          },
        },
      },
      lost: {
        id: 'lost',
        entry: 'n1',
        nodes: {
          n1: {
            text: '我带你回村',
            effects: [{ type: 'warp', mapId: 'village', spawn: 'start' }],
          },
        },
      },
      external: {
        id: 'external',
        entry: 'n1',
        nodes: {
          n1: {
            text: '剧本传送',
            effects: [{ type: 'warp', mapId: 'village', spawn: 'start' }],
          },
        },
      },
      broken: {
        id: 'broken',
        entry: 'n1',
        nodes: {
          n1: {
            text: '断链',
            effects: [
              { type: 'warp', mapId: 'ghost', spawn: 'entry' },
              { type: 'warp', mapId: 'forest', spawn: 'nope' },
            ],
          },
        },
      },
    };
    const graph = buildGraph(files, dialogues);
    expect(graph.stats.transitionEdgeCount).toBe(1);
    expect(graph.stats.dialogueWarpCount).toBe(6);
    expect(graph.stats.externalDialogueWarpCount).toBe(3);
    expect(graph.stats.brokenEdgeCount).toBe(2);

    const village = graph.nodes.find((node) => node.mapId === 'village')!;
    const forest = graph.nodes.find((node) => node.mapId === 'forest')!;
    const cave = graph.nodes.find((node) => node.mapId === 'cave')!;

    const elderForestEdge = graph.edges.find(
      (edge) => edge.dialogueId === 'elder' && edge.nodeId === 'n1',
    )!;
    expect(elderForestEdge).toMatchObject({
      kind: 'dialogue-warp',
      sourceMapId: 'village',
      sourceMapIds: ['village'],
      dialogueId: 'elder',
      nodeId: 'n1',
      dialogueSpeaker: '长老',
      targetMapId: 'forest',
      targetSpawnId: 'from_village',
      valid: true,
      external: false,
    });
    expect(elderForestEdge.effectIndex).toBe(0);
    expect(elderForestEdge.choiceIndex).toBeUndefined();
    expect(village.outgoing).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: elderForestEdge.id }),
      ]),
    );
    expect(forest.incoming).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: elderForestEdge.id }),
      ]),
    );

    const elderChoiceEdge = graph.edges.find(
      (edge) => edge.dialogueId === 'elder' && edge.nodeId === 'n2',
    )!;
    expect(elderChoiceEdge).toMatchObject({
      sourceMapId: 'village',
      choiceIndex: 0,
      targetMapId: 'cave',
      targetSpawnId: 'entry',
      valid: true,
    });
    expect(cave.incoming.map((edge) => edge.id)).toContain(elderChoiceEdge.id);

    const lostEdge = graph.edges.find((edge) => edge.dialogueId === 'lost')!;
    expect(lostEdge).toMatchObject({
      sourceMapId: 'forest',
      sourceMapIds: ['forest'],
      targetMapId: 'village',
      targetSpawnId: 'start',
      valid: true,
    });
    expect(forest.outgoing.map((edge) => edge.id)).toContain(lostEdge.id);

    const externalEdge = graph.edges.find(
      (edge) => edge.dialogueId === 'external',
    )!;
    expect(externalEdge).toMatchObject({
      sourceMapId: null,
      sourceMapIds: [],
      targetMapId: 'village',
      targetSpawnId: 'start',
      valid: true,
      external: true,
    });
    expect(village.incoming.map((edge) => edge.id)).toContain(externalEdge.id);

    const brokenEdges = graph.edges.filter((edge) => edge.dialogueId === 'broken');
    expect(brokenEdges).toHaveLength(2);
    expect(brokenEdges[0]).toMatchObject({
      targetMapId: 'ghost',
      brokenReason: 'missing-target-map',
      valid: false,
    });
    expect(brokenEdges[1]).toMatchObject({
      targetMapId: 'forest',
      brokenReason: 'missing-target-spawn',
      valid: false,
    });
    expect(graph.brokenEdges.map((edge) => edge.id)).toEqual(
      expect.arrayContaining(brokenEdges.map((edge) => edge.id)),
    );
  });

  it('同一对话被多张地图 NPC 引用时会出现在多张来源地图的出边中', () => {
    const files = [
      makeMapFile('a', (map) => {
        addSpawn(map, 'start', 0, 0);
        addNpc(map, 'npc_a', 1, 1, { dialogue: 'shared' });
      }),
      makeMapFile('b', (map) => {
        addSpawn(map, 'start', 0, 0);
        addNpc(map, 'npc_b', 1, 1, { dialogue: 'shared' });
      }),
      makeMapFile('target', (map) => {
        addSpawn(map, 'entry', 0, 0);
      }),
    ];
    const dialogues: Record<string, DialogueDef> = {
      shared: {
        id: 'shared',
        entry: 'n1',
        nodes: {
          n1: {
            text: '传送',
            effects: [{ type: 'warp', mapId: 'target', spawn: 'entry' }],
          },
        },
      },
    };
    const graph = buildGraph(files, dialogues);
    const edge = graph.edges.find((entry) => entry.dialogueId === 'shared')!;
    expect(edge.sourceMapIds).toEqual(['a', 'b']);
    expect(edge.sourceMapId).toBe('a');
    expect(graph.nodes.find((node) => node.mapId === 'a')?.outgoing).toEqual([edge]);
    expect(graph.nodes.find((node) => node.mapId === 'b')?.outgoing).toEqual([edge]);
    expect(graph.nodes.find((node) => node.mapId === 'target')?.incoming).toEqual([edge]);
    expect(graph.nodes.find((node) => node.mapId === 'target')?.orphan).toBe(false);
  });

  it('孤儿地图仅提示非初始地图，初始地图隔离时不产生警告', () => {
    const files = [
      makeMapFile('start', (map) => {
        addSpawn(map, 'start', 0, 0);
      }),
      makeMapFile('island', (map) => {
        addSpawn(map, 'start', 0, 0);
      }),
    ];
    const graph = buildGraph(files, undefined, { initialMapId: 'start' });
    const start = graph.nodes.find((node) => node.mapId === 'start')!;
    const island = graph.nodes.find((node) => node.mapId === 'island')!;
    expect(start).toMatchObject({ initial: true, orphan: true });
    expect(island).toMatchObject({ initial: false, orphan: true });
    expect(graph.stats.orphanMapIds).toEqual(['island']);
    expect(graph.stats.orphanMapCount).toBe(1);
    expect(graph.issues.filter((issue) => issue.code === 'orphan-map')).toHaveLength(1);
    expect(graph.issues.find((issue) => issue.code === 'orphan-map')?.mapId).toBe(
      'island',
    );
  });

  it('检测重复的传送连接与重复对话 warp', () => {
    const files = [
      makeMapFile('village', (map) => {
        addSpawn(map, 'start', 0, 0);
        addTransition(map, 'door_a', 1, 1, 'forest', 'entry');
        addTransition(map, 'door_b', 2, 2, 'forest', 'entry');
        addTransition(map, 'door_unique', 3, 3, 'forest', 'other');
      }),
      makeMapFile('forest', (map) => {
        addSpawn(map, 'entry', 0, 0);
        addSpawn(map, 'other', 1, 0);
      }),
    ];
    const dialogues: Record<string, DialogueDef> = {
      repeated: {
        id: 'repeated',
        entry: 'n1',
        nodes: {
          n1: {
            text: '',
            effects: [
              { type: 'warp', mapId: 'forest', spawn: 'entry' },
              { type: 'warp', mapId: 'forest', spawn: 'entry' },
            ],
          },
        },
      },
    };
    const graph = buildGraph(files, dialogues);
    const transitionGroup = graph.duplicateGroups.find(
      (group) => group.kind === 'transition',
    );
    expect(transitionGroup).toMatchObject({
      sourceMapIds: ['village'],
      targetMapId: 'forest',
      targetSpawnId: 'entry',
      label: '风见村 → 地图 forest/entry',
    });
    expect(transitionGroup?.edgeIds).toHaveLength(2);
    const uniqueEdge = graph.edges.find((edge) => edge.objectName === 'door_unique')!;
    expect(uniqueEdge.duplicate).toBe(false);
    const duplicateEdges = graph.edges.filter(
      (edge) => edge.kind === 'transition' && edge.duplicate,
    );
    expect(duplicateEdges).toHaveLength(2);
    expect(duplicateEdges.map((edge) => edge.objectName).sort()).toEqual([
      'door_a',
      'door_b',
    ]);

    const dialogueGroup = graph.duplicateGroups.find(
      (group) => group.kind === 'dialogue-warp',
    );
    expect(dialogueGroup).toMatchObject({
      targetMapId: 'forest',
      targetSpawnId: 'entry',
    });
    expect(dialogueGroup?.edgeIds).toHaveLength(2);
    const dialogueEdges = graph.edges.filter(
      (edge) => edge.kind === 'dialogue-warp',
    );
    expect(dialogueEdges.every((edge) => edge.duplicate)).toBe(true);
    expect(graph.stats.duplicateGroupCount).toBe(2);
    expect(
      graph.issues.filter((issue) => issue.code === 'duplicate-connection'),
    ).toHaveLength(2);
  });

  it('metaList 缺失地图名时回退为地图 ID，未知旗帜标记 flagKnown=false', () => {
    const files = [
      makeMapFile('alpha', (map) => {
        addSpawn(map, 'start', 0, 0);
        addTransition(map, 'to_beta', 1, 1, 'beta', 'entry', {
          requiresFlag: 'unknown_flag',
        });
      }),
      makeMapFile('beta', (map) => {
        addSpawn(map, 'entry', 0, 0);
      }),
    ];
    const graph = buildMapGraph(files, [], { references: REFERENCES });
    const edge = graph.edges[0]!;
    expect(edge.flagKnown).toBe(false);
    expect(edge.targetMapName).toBe('beta');
    expect(graph.nodes.find((node) => node.mapId === 'alpha')?.name).toBe('alpha');
  });
});
