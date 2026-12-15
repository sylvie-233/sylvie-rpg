"""月影物语 Tiled JSON 地图生成器。

地图由程序化布局 + 显式对象组成，输出标准 Tiled JSON；图块本身来自生成的 PNG tileset，
运行时 Phaser 只加载图片与 JSON，不做代码手绘。
"""

from __future__ import annotations

import json
import math
import random
from dataclasses import dataclass, field
from pathlib import Path

from PIL import Image

from pixel_art import SOLID_TILES, TILE, TILE_INDEX, TILE_NAMES, draw_tile

GRASS_TILES = {'grass', 'grass_dark', 'grass_flower'}
CAVE_FLOOR_TILES = {'cave_floor'}


def _tile_gid(name: str | None) -> int:
    if not name:
        return 0
    return TILE_INDEX[name] + 1


def _properties(**kwargs: object) -> list[dict[str, object]]:
    result: list[dict[str, object]] = []
    for key, value in kwargs.items():
        if value is None:
            continue
        if isinstance(value, bool):
            result.append({'name': key, 'type': 'bool', 'value': value})
        elif isinstance(value, int):
            result.append({'name': key, 'type': 'int', 'value': value})
        else:
            result.append({'name': key, 'type': 'string', 'value': str(value)})
    return result


@dataclass
class GameMap:
    map_id: str
    width: int
    height: int
    base: str
    ground: list[list[str]] = field(init=False)
    decor: list[list[str | None]] = field(init=False)
    solid: list[list[bool]] = field(init=False)
    reserved: set[tuple[int, int]] = field(init=False, default_factory=set)
    objects: list[dict[str, object]] = field(init=False, default_factory=list)
    next_object_id: int = field(init=False, default=1)

    def __post_init__(self) -> None:
        self.ground = [[self.base for _ in range(self.width)] for _ in range(self.height)]
        self.decor = [[None for _ in range(self.width)] for _ in range(self.height)]
        self.solid = [[False for _ in range(self.width)] for _ in range(self.height)]

    def in_bounds(self, x: int, y: int) -> bool:
        return 0 <= x < self.width and 0 <= y < self.height

    def set_ground(self, x: int, y: int, name: str, solid: bool | None = None) -> None:
        if not self.in_bounds(x, y):
            return
        self.ground[y][x] = name
        if solid is not None:
            self.solid[y][x] = solid
        elif name in SOLID_TILES:
            self.solid[y][x] = True

    def fill_ground(self, x: int, y: int, w: int, h: int, name: str) -> None:
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.set_ground(xx, yy, name)

    def place(self, x: int, y: int, name: str, solid: bool | None = None) -> None:
        if not self.in_bounds(x, y):
            return
        self.decor[y][x] = name
        if solid is not None:
            self.solid[y][x] = solid
        else:
            self.solid[y][x] = name in SOLID_TILES
        if name in GRASS_TILES or name in CAVE_FLOOR_TILES:
            self.solid[y][x] = False

    def clear_decor(self, x: int, y: int) -> None:
        if self.in_bounds(x, y):
            self.decor[y][x] = None
            self.solid[y][x] = False

    def reserve(self, x: int, y: int, w: int = 1, h: int = 1, margin: int = 0) -> None:
        for yy in range(y - margin, y + h + margin):
            for xx in range(x - margin, x + w + margin):
                if self.in_bounds(xx, yy):
                    self.reserved.add((xx, yy))

    def path(self, points: list[tuple[int, int]], tile: str = 'path') -> None:
        for index in range(len(points) - 1):
            x1, y1 = points[index]
            x2, y2 = points[index + 1]
            if x1 == x2:
                for y in range(min(y1, y2), max(y1, y2) + 1):
                    self.set_ground(x1, y, tile)
                    self.reserve(x1, y)
            elif y1 == y2:
                for x in range(min(x1, x2), max(x1, x2) + 1):
                    self.set_ground(x, y1, tile)
                    self.reserve(x, y1)
            else:
                raise ValueError(f'路径必须横平竖直：{(x1, y1)} -> {(x2, y2)}')

    def building(
        self,
        x: int,
        y: int,
        w: int,
        h: int,
        facing: str,
        door_x: int,
        roof: str,
        wall: str = 'wall_brick',
    ) -> tuple[int, int]:
        self.fill_ground(x, y, w, h, 'stone_floor')
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                if facing == 'south':
                    tile = roof if yy < y + h - 2 else wall
                else:
                    tile = wall if yy <= y + 1 else roof
                self.place(xx, yy, tile)
        door_y = y + h - 1 if facing == 'south' else y
        self.place(door_x, door_y, 'door', solid=False)
        self.set_ground(door_x, door_y, 'path')
        # 墙面窗户
        window_y = y + h - 2 if facing == 'south' else y + 1
        for wx in (door_x - 2, door_x + 2):
            if x + 1 <= wx <= x + w - 2:
                self.place(wx, window_y, 'window')
        self.reserve(x, y, w, h, margin=1)
        return door_x, door_y

    def add_object(
        self,
        name: str,
        obj_type: str,
        x: int,
        y: int,
        properties: dict[str, object] | None = None,
        width: int = 1,
        height: int = 1,
        point: bool = False,
    ) -> None:
        if point:
            obj = {
                'id': self.next_object_id,
                'name': name,
                'type': obj_type,
                'x': x * TILE + TILE // 2,
                'y': y * TILE + TILE // 2,
                'width': 0,
                'height': 0,
                'point': True,
                'rotation': 0,
                'visible': True,
                'properties': _properties(**(properties or {})),
            }
        else:
            obj = {
                'id': self.next_object_id,
                'name': name,
                'type': obj_type,
                'x': x * TILE,
                'y': y * TILE,
                'width': width * TILE,
                'height': height * TILE,
                'rotation': 0,
                'visible': True,
                'properties': _properties(**(properties or {})),
            }
        self.next_object_id += 1
        self.objects.append(obj)
        self.reserve(x, y, width, height, margin=1)

    def add_spawn(self, name: str, x: int, y: int) -> None:
        self.add_object(name, 'spawn', x, y, point=True)

    def add_transition(
        self,
        name: str,
        x: int,
        y: int,
        target_map: str,
        target_spawn: str,
        requires_flag: str | None = None,
        blocked_text: str | None = None,
        width: int = 1,
        height: int = 1,
    ) -> None:
        self.add_object(
            name,
            'transition',
            x,
            y,
            {
                'targetMap': target_map,
                'targetSpawn': target_spawn,
                'requiresFlag': requires_flag,
                'blockedText': blocked_text,
            },
            width=width,
            height=height,
        )

    def add_npc(
        self,
        object_id: str,
        x: int,
        y: int,
        name: str,
        dialogue: str,
        sprite: str,
        hide_flag: str | None = None,
        solid: bool = True,
    ) -> None:
        self.add_object(
            object_id,
            'npc',
            x,
            y,
            {
                'name': name,
                'dialogue': dialogue,
                'sprite': sprite,
                'hideFlag': hide_flag,
                'solid': solid,
            },
            point=True,
        )

    def add_chest(self, object_id: str, x: int, y: int, item_id: str, count: int) -> None:
        self.place(x, y, 'chest')
        self.add_object(object_id, 'chest', x, y, {'itemId': item_id, 'count': count}, point=True)

    def add_sign(self, object_id: str, x: int, y: int, text: str) -> None:
        self.place(x, y, 'sign')
        self.add_object(object_id, 'sign', x, y, {'text': text}, point=True)

    def add_savepoint(self, object_id: str, x: int, y: int, tile: str = 'statue') -> None:
        self.place(x, y, tile)
        self.add_object(object_id, 'savepoint', x, y, point=True)

    def add_spring(self, object_id: str, x: int, y: int) -> None:
        self.place(x, y, 'crystal_altar')
        self.add_object(object_id, 'spring', x, y, point=True)

    def add_minigame(
        self,
        object_id: str,
        x: int,
        y: int,
        minigame_id: str,
        label: str,
        sprite: str = '',
        hide_flag: str | None = None,
        solid: bool = True,
    ) -> None:
        self.add_object(
            object_id,
            'minigame',
            x,
            y,
            {
                'name': label,
                'minigameId': minigame_id,
                'sprite': sprite or None,
                'hideFlag': hide_flag,
                'solid': solid,
            },
            point=True,
        )

    def scatter(self, seed: int, kinds: list[str], count: int, base_tiles: set[str] | None = None) -> None:
        rng = random.Random(seed)
        allowed = base_tiles or GRASS_TILES
        for _ in range(count):
            x = rng.randrange(1, self.width - 1)
            y = rng.randrange(1, self.height - 1)
            if (x, y) in self.reserved:
                continue
            if self.decor[y][x] is not None:
                continue
            if self.ground[y][x] not in allowed:
                continue
            self.place(x, y, rng.choice(kinds))

    def decorate(self, seed: int, count: int, kinds: list[str], base_tiles: set[str] | None = None) -> None:
        rng = random.Random(seed)
        allowed = base_tiles or GRASS_TILES
        for _ in range(count):
            x = rng.randrange(1, self.width - 1)
            y = rng.randrange(1, self.height - 1)
            if (x, y) in self.reserved:
                continue
            if self.decor[y][x] is not None:
                continue
            if self.ground[y][x] not in allowed:
                continue
            self.place(x, y, rng.choice(kinds), solid=False)

    def to_tiled(self) -> dict[str, object]:
        ground_data: list[int] = []
        decor_data: list[int] = []
        collision_data: list[int] = []
        for y in range(self.height):
            for x in range(self.width):
                ground_data.append(_tile_gid(self.ground[y][x]))
                decor_data.append(_tile_gid(self.decor[y][x]))
                if self.solid[y][x]:
                    collision_data.append(_tile_gid(self.decor[y][x] or self.ground[y][x]))
                else:
                    collision_data.append(0)
        columns = 16
        rows = math.ceil(len(TILE_NAMES) / columns)
        tiles: list[dict[str, object]] = []
        for name in TILE_NAMES:
            if name in SOLID_TILES:
                tiles.append(
                    {
                        'id': TILE_INDEX[name],
                        'properties': [{'name': 'collides', 'type': 'bool', 'value': True}],
                    }
                )
        return {
            'compressionlevel': -1,
            'height': self.height,
            'infinite': False,
            'layers': [
                {
                    'data': ground_data,
                    'height': self.height,
                    'id': 1,
                    'name': 'ground',
                    'opacity': 1,
                    'type': 'tilelayer',
                    'visible': True,
                    'width': self.width,
                    'x': 0,
                    'y': 0,
                },
                {
                    'data': decor_data,
                    'height': self.height,
                    'id': 2,
                    'name': 'decor',
                    'opacity': 1,
                    'type': 'tilelayer',
                    'visible': True,
                    'width': self.width,
                    'x': 0,
                    'y': 0,
                },
                {
                    'data': collision_data,
                    'height': self.height,
                    'id': 3,
                    'name': 'collision',
                    'opacity': 0,
                    'type': 'tilelayer',
                    'visible': False,
                    'width': self.width,
                    'x': 0,
                    'y': 0,
                },
                {
                    'draworder': 'topdown',
                    'id': 4,
                    'name': 'objects',
                    'objects': self.objects,
                    'opacity': 1,
                    'type': 'objectgroup',
                    'visible': True,
                    'x': 0,
                    'y': 0,
                },
            ],
            'nextlayerid': 5,
            'nextobjectid': self.next_object_id,
            'orientation': 'orthogonal',
            'renderorder': 'right-down',
            'tiledversion': '1.10.2',
            'tileheight': TILE,
            'tilesets': [
                {
                    'columns': columns,
                    'firstgid': 1,
                    'image': 'main.png',
                    'imageheight': rows * TILE,
                    'imagewidth': columns * TILE,
                    'margin': 0,
                    'name': 'main',
                    'spacing': 0,
                    'tilecount': len(TILE_NAMES),
                    'tileheight': TILE,
                    'tiles': tiles,
                    'tilewidth': TILE,
                }
            ],
            'tilewidth': TILE,
            'type': 'map',
            'version': '1.10',
            'width': self.width,
        }


def _pond(m: GameMap, x: int, y: int, w: int, h: int) -> None:
    for yy in range(y - 1, y + h + 1):
        for xx in range(x - 1, x + w + 1):
            m.set_ground(xx, yy, 'sand')
    for yy in range(y, y + h):
        for xx in range(x, x + w):
            m.set_ground(xx, yy, 'water', solid=True)
    m.reserve(x - 1, y - 1, w + 2, h + 2)
    rng = random.Random(x * 31 + y)
    for _ in range(3):
        lx = rng.randrange(x, x + w)
        ly = rng.randrange(y, y + h)
        if m.ground[ly][lx] == 'water':
            m.place(lx, ly, 'water_lily', solid=False)


def _room(
    map_id: str,
    width: int,
    height: int,
    door_x: int,
    exit_map: str,
    exit_spawn: str,
    floor: str = 'wood_floor',
    wall: str = 'wall_wood',
) -> GameMap:
    m = GameMap(map_id, width, height, floor)
    for x in range(width):
        m.place(x, 0, wall)
        m.place(x, height - 1, wall)
    for y in range(height):
        m.place(0, y, wall)
        m.place(width - 1, y, wall)
    for wx in range(2, width - 2, 4):
        if wx != door_x:
            m.place(wx, 0, 'window')
    m.place(door_x, height - 1, 'door', solid=False)
    m.add_transition('exit', door_x, height - 1, exit_map, exit_spawn)
    return m


def build_village() -> GameMap:
    m = GameMap('village', 40, 30, 'grass')
    # 外围树林
    for x in range(m.width):
        m.place(x, 0, 'pine')
        m.place(x, m.height - 1, 'tree')
    for y in range(m.height):
        m.place(0, y, 'pine')
        m.place(m.width - 1, y, 'tree')
    # 南侧出口
    for x in (19, 20):
        m.clear_decor(x, m.height - 1)
        m.set_ground(x, m.height - 1, 'path', solid=False)
        m.reserve(x, m.height - 1)
    # 主路与广场
    m.fill_ground(5, 14, 30, 2, 'path')
    m.reserve(5, 14, 30, 2)
    m.fill_ground(16, 12, 9, 5, 'path')
    m.reserve(16, 12, 9, 5)
    m.fill_ground(19, 16, 2, 13, 'path')
    m.reserve(19, 16, 2, 13)
    # 建筑前的小路
    for x, y1, y2 in [(7, 8, 13), (31, 8, 13)]:
        for y in range(y1, y2 + 1):
            m.set_ground(x, y, 'path')
            m.reserve(x, y)
    for x, y in [(6, 16), (31, 16)]:
        m.set_ground(x, y, 'path')
        m.reserve(x, y)
    # 四栋建筑
    m.building(4, 3, 7, 5, 'south', 7, 'roof_red')
    m.building(28, 3, 7, 5, 'south', 31, 'roof_blue')
    m.building(3, 17, 7, 5, 'north', 6, 'roof_red')
    m.building(28, 17, 7, 5, 'north', 31, 'roof_blue')
    # 门 -> 室内
    m.add_transition('door_elder', 7, 7, 'elder_house', 'entry')
    m.add_transition('door_inn', 31, 7, 'inn', 'entry')
    m.add_transition('door_shop', 6, 17, 'shop', 'entry')
    m.add_transition('door_selene', 31, 17, 'selene_house', 'entry')
    # 南出口 -> 平原
    m.add_transition('exit_south', 19, 29, 'plains', 'from_village')
    # 场景内出生点
    m.add_spawn('start', 20, 14)
    m.add_spawn('from_plains', 19, 27)
    m.add_spawn('elder_door', 7, 8)
    m.add_spawn('inn_door', 31, 8)
    m.add_spawn('shop_door', 6, 16)
    m.add_spawn('selene_door', 31, 16)
    # 水井与广场装饰
    m.place(20, 13, 'well')
    m.place(16, 12, 'lantern')
    m.place(24, 12, 'lantern')
    m.place(15, 12, 'fence')
    m.place(17, 12, 'flowerbed')
    m.place(18, 12, 'flowerbed')
    m.place(22, 12, 'flowerbed')
    m.place(23, 12, 'flowerbed')
    # 存档点
    m.add_savepoint('village_save', 25, 16, 'statue')
    # 告示牌
    m.add_sign('village_sign', 14, 13, '【风见村】\n南边是清风平原，东边可以前往月影森林。\n草丛里偶尔会有魔物，记得做好准备。')
    # 池塘
    _pond(m, 3, 24, 7, 4)
    # 铁匠铺外的工作区
    for yy in range(19, 22):
        for xx in range(10, 14):
            if m.ground[yy][xx] == 'grass':
                m.set_ground(xx, yy, 'dirt')
    m.place(12, 19, 'anvil')
    m.place(12, 20, 'barrel')
    m.place(10, 20, 'barrel')
    # 花圃
    for x in range(13, 16):
        m.place(x, 10, 'flowerbed')
        m.place(x, 11, 'fence')
    for x in range(25, 28):
        m.place(x, 10, 'flowerbed')
        m.place(x, 11, 'fence')
    # 宝箱
    m.add_chest('chest_village_1', 34, 26, 'potion', 1)
    # NPC
    m.add_npc('npc_guard', 20, 25, '卫兵', 'guard', 'guard')
    m.add_npc('npc_girl', 15, 17, '小女孩', 'girl', 'girl')
    m.add_npc('npc_villager', 24, 17, '村民', 'villager', 'villager')
    m.add_npc('npc_herbalist', 11, 23, '草药师', 'herbalist', 'herbalist')
    m.add_npc('npc_blacksmith', 11, 19, '铁匠', 'blacksmith', 'blacksmith')
    m.add_npc('npc_traveler', 26, 14, '旅行者', 'traveler', 'hunter')
    # 树与花草
    m.scatter(1001, ['tree', 'pine', 'bush'], 120)
    m.decorate(1002, 70, ['grass_flower', 'flower_red', 'flower_blue', 'tall_grass', 'mushroom_decor'])
    return m


def build_elder_house() -> GameMap:
    m = _room('elder_house', 16, 12, 8, 'village', 'elder_door')
    m.place(8, 2, 'table')
    m.place(7, 5, 'rug')
    m.place(8, 5, 'rug')
    m.place(9, 5, 'rug')
    m.place(7, 6, 'rug')
    m.place(8, 6, 'rug')
    m.place(9, 6, 'rug')
    m.place(2, 1, 'bookshelf')
    m.place(3, 1, 'bookshelf')
    m.place(12, 1, 'fireplace')
    m.place(2, 8, 'bed')
    m.place(13, 8, 'pot')
    m.add_chest('chest_elder_1', 13, 9, 'ether', 1)
    m.add_npc('npc_elder', 8, 4, '村长', 'elder', 'elder')
    m.add_spawn('entry', 8, 10)
    return m


def build_selene_house() -> GameMap:
    m = _room('selene_house', 14, 10, 7, 'village', 'selene_door')
    m.place(7, 2, 'table')
    m.place(6, 5, 'rug')
    m.place(7, 5, 'rug')
    m.place(8, 5, 'rug')
    m.place(2, 1, 'bookshelf')
    m.place(3, 1, 'bookshelf')
    m.place(10, 1, 'shelf')
    m.place(3, 6, 'bed')
    m.place(10, 7, 'pot')
    m.add_npc('npc_selene', 7, 4, '塞琳', 'selene', 'selene')
    m.add_spawn('entry', 7, 8)
    return m


def build_shop() -> GameMap:
    m = _room('shop', 16, 12, 8, 'village', 'shop_door')
    for x in range(3, 13):
        m.place(x, 4, 'counter')
    m.place(2, 1, 'shelf')
    m.place(3, 1, 'shelf')
    m.place(12, 1, 'shelf')
    m.place(13, 1, 'shelf')
    m.place(2, 9, 'barrel')
    m.place(13, 9, 'barrel')
    m.place(2, 3, 'pot')
    m.add_npc('npc_merchant', 8, 5, '商人', 'merchant', 'merchant')
    m.add_spawn('entry', 8, 10)
    return m


def build_inn() -> GameMap:
    m = _room('inn', 16, 12, 8, 'village', 'inn_door')
    for x in range(4, 12):
        m.place(x, 4, 'counter_wood')
    m.place(2, 7, 'bed')
    m.place(3, 7, 'bed')
    m.place(12, 7, 'bed')
    m.place(13, 7, 'bed')
    m.place(6, 8, 'table')
    m.place(9, 8, 'table')
    m.place(2, 1, 'fireplace')
    m.place(13, 1, 'shelf')
    m.add_npc('npc_innkeeper', 8, 5, '旅店老板', 'innkeeper', 'innkeeper')
    m.add_spawn('entry', 8, 10)
    return m


def build_plains() -> GameMap:
    m = GameMap('plains', 50, 40, 'grass')
    for x in range(m.width):
        m.place(x, 0, 'mountain')
        m.place(x, m.height - 1, 'tree')
    for y in range(m.height):
        m.place(0, y, 'pine')
        m.place(m.width - 1, y, 'tree')
    m.clear_decor(25, 0)
    m.set_ground(25, 0, 'path', solid=False)
    m.clear_decor(49, 18)
    m.set_ground(49, 18, 'path', solid=False)
    m.path([(25, 1), (25, 8), (18, 8), (18, 20), (26, 20), (26, 26), (34, 26), (34, 24), (40, 24), (40, 20), (44, 20), (44, 18), (49, 18)])
    _pond(m, 8, 15, 5, 4)
    _pond(m, 36, 7, 4, 4)
    # 北侧石群 / 猫咪藏身处
    for x, y in [(40, 7), (43, 7), (40, 9), (43, 9), (41, 6)]:
        m.place(x, y, 'rock')
    m.place(42, 8, 'grass_flower')
    m.place(42, 8, None, solid=False) if False else None
    # 岩石与山壁点缀
    for x, y in [(6, 6), (7, 7), (12, 30), (30, 6), (32, 33), (44, 30)]:
        m.place(x, y, 'rock')
    # 告示牌 / 存档点
    m.add_sign('plains_sign', 26, 2, '【清风平原】\n东边通往月影森林。\n这里的魔物比村口更凶，注意补血。')
    m.add_savepoint('plains_save', 26, 5, 'statue')
    # 宝箱
    m.add_chest('chest_plains_1', 10, 7, 'potion', 2)
    m.add_chest('chest_plains_2', 43, 30, 'silver-coin', 1)
    # NPC
    m.add_npc('npc_cat', 42, 8, '小猫', 'cat', 'cat', solid=False)
    m.add_npc('npc_hunter', 34, 25, '猎人', 'hunter', 'hunter')
    # 出生点
    m.add_spawn('from_village', 25, 2)
    m.add_spawn('from_forest', 47, 18)
    m.add_transition('to_village', 25, 0, 'village', 'from_plains')
    m.add_transition('to_forest', 49, 18, 'forest', 'from_plains')
    # 树木、草丛与花
    m.scatter(2001, ['tree', 'pine', 'bush', 'rock'], 220)
    m.decorate(2002, 150, ['grass_flower', 'flower_red', 'flower_blue', 'tall_grass', 'mushroom_decor'])
    return m


def build_forest() -> GameMap:
    m = GameMap('forest', 46, 36, 'grass_dark')
    for x in range(m.width):
        m.place(x, 0, 'tree')
        m.place(x, m.height - 1, 'tree')
    for y in range(m.height):
        m.place(0, y, 'pine')
        m.place(m.width - 1, y, 'tree')
    m.clear_decor(0, 18)
    m.set_ground(0, 18, 'path', solid=False)
    m.clear_decor(45, 18)
    m.set_ground(45, 18, 'path', solid=False)
    m.path([(1, 18), (8, 18), (12, 18), (12, 12), (20, 12), (20, 10), (24, 10), (24, 16), (30, 16), (36, 16), (42, 16), (42, 18), (45, 18)])
    # 林间空地
    for yy in range(12, 20):
        for xx in range(28, 38):
            if m.ground[yy][xx] == 'grass_dark':
                m.set_ground(xx, yy, 'grass_flower')
                m.reserve(xx, yy)
    m.add_savepoint('forest_save', 30, 19, 'statue')
    m.add_chest('chest_forest_1', 14, 24, 'silver-sword', 1)
    m.add_chest('chest_forest_2', 40, 8, 'elixir', 1)
    m.add_chest('chest_forest_3', 5, 30, 'silver-coin', 1)
    m.add_chest('chest_forest_herb', 16, 6, 'forest-herb', 2)
    m.add_npc('npc_gareth', 25, 14, '加雷斯', 'gareth', 'gareth', hide_flag='joined_gareth')
    m.add_npc('npc_treant', 34, 16, '森林守护者', 'treant_boss', 'enemy:treant', hide_flag='treant_defeated')
    m.add_sign('forest_sign', 4, 16, '【月影森林】\n古树会记住每一个闯入者。\n前方的守护者不会让路。')
    m.add_spawn('from_plains', 2, 18)
    m.add_spawn('from_cave', 43, 18)
    m.add_transition('to_plains', 0, 18, 'plains', 'from_forest')
    m.add_transition(
        'to_cave',
        45,
        18,
        'cave',
        'from_forest',
        requires_flag='treant_defeated',
        blocked_text='古树藤蔓封锁了道路，必须先击败森林守护者。',
    )
    m.scatter(3001, ['tree', 'pine', 'bush'], 330)
    m.decorate(3002, 140, ['grass_flower', 'flower_blue', 'tall_grass', 'mushroom_decor', 'mushroom_decor'])
    return m


def build_cave() -> GameMap:
    m = GameMap('cave', 42, 36, 'cave_floor')
    for x in range(m.width):
        m.place(x, 0, 'cave_wall')
        m.place(x, m.height - 1, 'cave_wall')
    for y in range(m.height):
        m.place(0, y, 'cave_wall')
        m.place(m.width - 1, y, 'cave_wall')
    m.clear_decor(0, 18)
    m.set_ground(0, 18, 'path', solid=False)
    m.path([(1, 18), (8, 18), (12, 18), (12, 12), (18, 12), (18, 14), (24, 14), (24, 24), (30, 24), (30, 18), (36, 18), (41, 18)])
    # 结晶簇
    for x, y in [(16, 6), (17, 7), (25, 8), (26, 9), (33, 6), (34, 7), (10, 28), (11, 29), (36, 28), (8, 10), (9, 11)]:
        m.place(x, y, 'crystal_wall')
    for x, y in [(20, 12), (21, 13), (28, 28), (29, 29), (14, 20), (15, 21)]:
        m.place(x, y, 'crystal_glow', solid=False)
    m.add_savepoint('cave_save', 31, 21, 'crystal_altar')
    m.add_chest('chest_cave_1', 20, 28, 'iron-ore', 1)
    m.add_chest('chest_cave_2', 15, 8, 'crystal-staff', 1)
    m.add_chest('chest_cave_3', 38, 10, 'elixir', 1)
    m.add_chest('chest_cave_4', 8, 30, 'silver-coin', 2)
    m.add_npc('npc_golem', 36, 18, '晶石魔像', 'crystal_golem_boss', 'enemy:crystal_golem', hide_flag='golem_defeated')
    m.add_sign(
        'cave_altar_sign',
        40,
        18,
        '【月之泪祭坛】\n晶石魔像倒下后，祭坛中央的月之泪重新亮起。\n回风见村向村长报告吧。',
    )
    m.add_spawn('from_forest', 2, 18)
    m.add_transition('to_forest', 0, 18, 'forest', 'from_cave')
    m.scatter(4001, ['crystal_wall', 'rock', 'cave_wall'], 180, base_tiles=CAVE_FLOOR_TILES)
    m.decorate(4002, 80, ['crystal_glow', 'mushroom_decor'], base_tiles=CAVE_FLOOR_TILES)
    return m


MAP_BUILDERS = {
    'village': build_village,
    'elder_house': build_elder_house,
    'selene_house': build_selene_house,
    'shop': build_shop,
    'inn': build_inn,
    'plains': build_plains,
    'forest': build_forest,
    'cave': build_cave,
}

MAP_META = [
    {
        'id': 'village',
        'name': '风见村',
        'safe': True,
        'encounterRate': 0,
        'encounters': [],
    },
    {
        'id': 'elder_house',
        'name': '村长家',
        'safe': True,
        'encounterRate': 0,
        'encounters': [],
    },
    {
        'id': 'selene_house',
        'name': '塞琳的家',
        'safe': True,
        'encounterRate': 0,
        'encounters': [],
    },
    {
        'id': 'shop',
        'name': '月见道具店',
        'safe': True,
        'encounterRate': 0,
        'encounters': [],
    },
    {
        'id': 'inn',
        'name': '旅人旅店',
        'safe': True,
        'encounterRate': 0,
        'encounters': [],
    },
    {
        'id': 'plains',
        'name': '清风平原',
        'safe': False,
        'encounterRate': 0.09,
        'encounters': [
            {'encounterId': 'plains_slimes', 'weight': 35},
            {'encounterId': 'plains_bats', 'weight': 20},
            {'encounterId': 'plains_wolves', 'weight': 20},
            {'encounterId': 'plains_goblin', 'weight': 15},
            {'encounterId': 'plains_mixed', 'weight': 10},
        ],
    },
    {
        'id': 'forest',
        'name': '月影森林',
        'safe': False,
        'encounterRate': 0.11,
        'encounters': [
            {'encounterId': 'forest_mushrooms', 'weight': 30},
            {'encounterId': 'forest_spiders', 'weight': 25},
            {'encounterId': 'forest_wolves', 'weight': 20},
            {'encounterId': 'forest_imps', 'weight': 15},
            {'encounterId': 'forest_mixed', 'weight': 10},
        ],
    },
    {
        'id': 'cave',
        'name': '幽晶洞窟',
        'safe': False,
        'encounterRate': 0.12,
        'encounters': [
            {'encounterId': 'cave_skeletons', 'weight': 35},
            {'encounterId': 'cave_golems', 'weight': 25},
            {'encounterId': 'cave_wraiths', 'weight': 25},
            {'encounterId': 'cave_mixed', 'weight': 15},
        ],
    },
]


def _preview(m: GameMap, output: Path) -> None:
    cache: dict[str, Image.Image] = {}
    image = Image.new('RGBA', (m.width * TILE, m.height * TILE), (0, 0, 0, 255))
    for y in range(m.height):
        for x in range(m.width):
            for name in (m.ground[y][x], m.decor[y][x]):
                if not name:
                    continue
                if name not in cache:
                    cache[name] = draw_tile(name)
                image.alpha_composite(cache[name], (x * TILE, y * TILE))
    output.parent.mkdir(parents=True, exist_ok=True)
    image.save(output)


def _tiled_size(path: Path) -> tuple[int, int] | None:
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        return int(data.get('width', 0)), int(data.get('height', 0))
    except (OSError, ValueError, TypeError):
        return None


def generate_maps(
    asset_dir: Path,
    meta_path: Path,
    preview_dir: Path | None = None,
    overwrite_existing: bool = False,
) -> None:
    """生成内置地图。

    默认保留已存在的地图文件，避免覆盖地图编辑器里的修改；需要按脚本重建时
    传入 ``overwrite_existing=True``（generate-assets.py 的 ``--force-maps``）。
    """
    map_dir = asset_dir / 'maps'
    map_dir.mkdir(parents=True, exist_ok=True)
    metas: list[dict[str, object]] = []
    existing_metas: dict[str, dict[str, object]] = {}
    if meta_path.exists():
        try:
            raw_existing = json.loads(meta_path.read_text(encoding='utf-8'))
            if isinstance(raw_existing, list):
                for entry in raw_existing:
                    if isinstance(entry, dict) and isinstance(entry.get('id'), str):
                        existing_metas[entry['id']] = entry
        except (OSError, ValueError):
            pass
    for map_id, builder in MAP_BUILDERS.items():
        target = map_dir / f'{map_id}.json'
        meta = next(item for item in MAP_META if item['id'] == map_id)
        if target.exists() and not overwrite_existing:
            # 保留编辑器可能做过的修改，同时沿用已有元数据（含尺寸/遭遇表调整）
            existing_meta = existing_metas.get(map_id)
            if existing_meta is not None:
                metas.append(existing_meta)
            else:
                m = builder()
                size = _tiled_size(target)
                width, height = (
                    size if size and size[0] > 0 and size[1] > 0 else (m.width, m.height)
                )
                metas.append(
                    {
                        'id': meta['id'],
                        'name': meta['name'],
                        'width': width,
                        'height': height,
                        'safe': meta['safe'],
                        'encounterRate': meta['encounterRate'],
                        'encounters': meta['encounters'],
                    }
                )
            continue
        m = builder()
        data = m.to_tiled()
        target.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
        metas.append(
            {
                'id': meta['id'],
                'name': meta['name'],
                'width': m.width,
                'height': m.height,
                'safe': meta['safe'],
                'encounterRate': meta['encounterRate'],
                'encounters': meta['encounters'],
            }
        )
        if preview_dir is not None:
            _preview(m, preview_dir / f'{map_id}.png')
    # 保留通过 Web 编辑器新增、但不在 MAP_BUILDERS 中的地图元数据
    for map_id, meta in existing_metas.items():
        if map_id not in MAP_BUILDERS:
            metas.append(meta)
    meta_path.parent.mkdir(parents=True, exist_ok=True)
    meta_path.write_text(json.dumps(metas, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
