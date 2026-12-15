#!/usr/bin/env python3
"""从 JSON 地图 DSL 生成 Tiled 地图与内容包地图元数据。

示例：
    python scripts/generate-map.py rpg-monorepo/templates/map/example-meadow.map.json --check
    python scripts/generate-map.py rpg-monorepo/templates/map/example-meadow.map.json --force

布局格式见 rpg-monorepo/templates/map/README.md。
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from mapgen import GameMap  # noqa: E402
from pixel_art import SOLID_TILES, TILE_NAMES  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
MOONLIT = ROOT / 'rpg-monorepo' / 'contents' / 'moonlit'
DEFAULT_ASSET_ROOT = MOONLIT / 'game' / 'assets'
DEFAULT_META = MOONLIT / 'content' / 'src' / 'data' / 'maps.json'

GROUND_TILES = {
    'grass',
    'grass_flower',
    'grass_dark',
    'path',
    'path_worn',
    'dirt',
    'stone_floor',
    'wood_floor',
    'rug',
    'rug_red',
    'water',
    'water_deep',
    'water_lily',
    'flowerbed',
    'sand',
    'bridge',
    'crystal_floor',
    'crystal_glow',
    'cave_floor',
    'tall_grass',
    'platform',
    'void',
    'water_edge',
    'flower_red',
    'flower_blue',
}

DEFAULT_LEGEND = {
    '.': 'grass',
    ',': 'grass_flower',
    '#': 'path',
    'T': 'tree',
    'P': 'pine',
    'B': 'bush',
    '~': 'water',
    'R': 'rock',
    'M': 'mountain',
    'F': 'flowerbed',
    'W': 'wall_brick',
    'w': 'wall_wood',
    'O': 'roof_red',
    'o': 'roof_blue',
    'D': 'door',
    'S': 'stone_floor',
    'C': 'cave_floor',
    'X': 'cave_wall',
    'c': 'crystal_wall',
    's': 'sand',
    '=': 'fence',
    'i': 'well',
    't': 'table',
    'b': 'bed',
    'h': 'shelf',
    'f': 'fireplace',
    'k': 'chest',
    '$': 'sign',
    '!': 'statue',
    '^': 'crystal_altar',
    'L': 'log',
    '_': 'bridge',
    'V': 'void',
}


class LayoutError(Exception):
    pass


def _read_str(obj: dict[str, Any], key: str, fallback: str = '') -> str:
    value = obj.get(key, fallback)
    if not isinstance(value, str):
        raise LayoutError(f'{key} 必须是字符串')
    return value


def _read_int(obj: dict[str, Any], key: str, fallback: int) -> int:
    value = obj.get(key, fallback)
    if not isinstance(value, int):
        raise LayoutError(f'{key} 必须是整数')
    return value


def _read_bool(obj: dict[str, Any], key: str, fallback: bool) -> bool:
    value = obj.get(key, fallback)
    if not isinstance(value, bool):
        raise LayoutError(f'{key} 必须是布尔值')
    return value


def load_layout(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except FileNotFoundError as error:
        raise LayoutError(f'找不到地图布局：{path}') from error
    except json.JSONDecodeError as error:
        raise LayoutError(f'地图布局 JSON 解析失败：{error}') from error

    if not isinstance(data, dict):
        raise LayoutError('地图布局根节点必须是对象')
    map_id = _read_str(data, 'id')
    if not map_id:
        raise LayoutError('地图 id 不能为空')
    layout = data.get('layout')
    if not isinstance(layout, list) or not layout:
        raise LayoutError('layout 必须是非空字符串数组')
    if not all(isinstance(row, str) for row in layout):
        raise LayoutError('layout 的每一行必须是字符串')

    base = _read_str(data, 'base', 'grass')
    if base not in TILE_NAMES:
        raise LayoutError(f'未知 base 图块：{base}')
    legend = dict(DEFAULT_LEGEND)
    custom_legend = data.get('legend', {})
    if not isinstance(custom_legend, dict):
        raise LayoutError('legend 必须是对象')
    for key, tile in custom_legend.items():
        if not isinstance(key, str) or len(key) != 1:
            raise LayoutError('legend 的键必须是单字符')
        if not isinstance(tile, str) or tile not in TILE_NAMES:
            raise LayoutError(f'未知图块：{tile}')
        legend[key] = tile

    max_width = max(len(row) for row in layout)
    width = _read_int(data, 'width', max_width)
    height = _read_int(data, 'height', len(layout))
    if width < max_width:
        raise LayoutError(f'width={width} 小于最长布局行 {max_width}')
    if height < len(layout):
        raise LayoutError(f'height={height} 小于布局行数 {len(layout)}')

    for y, row in enumerate(layout):
        for x, char in enumerate(row):
            if char not in legend:
                raise LayoutError(f'layout({x},{y}) 使用了未定义字符：{char!r}')

    objects = data.get('objects', [])
    if not isinstance(objects, list):
        raise LayoutError('objects 必须是数组')
    names: set[str] = set()
    for index, obj in enumerate(objects):
        if not isinstance(obj, dict):
            raise LayoutError(f'objects[{index}] 必须是对象')
        kind = _read_str(obj, 'type')
        name = _read_str(obj, 'name')
        if not kind or not name:
            raise LayoutError(f'objects[{index}] 需要 type 与 name')
        if name in names:
            raise LayoutError(f'对象 name 重复：{name}')
        names.add(name)
        if kind not in {'spawn', 'npc', 'chest', 'sign', 'savepoint', 'spring', 'transition', 'minigame'}:
            raise LayoutError(f'未知对象类型：{kind}')
        x = _read_int(obj, 'x', -1)
        y = _read_int(obj, 'y', -1)
        if not (0 <= x < width and 0 <= y < height):
            raise LayoutError(f'对象 {name} 坐标越界：({x},{y})')
        if kind == 'transition':
            w = _read_int(obj, 'width', 1)
            h = _read_int(obj, 'height', 1)
            if x + w > width or y + h > height:
                raise LayoutError(f'传送门 {name} 尺寸越界')

    meta = data.get('meta', {})
    if not isinstance(meta, dict):
        raise LayoutError('meta 必须是对象')
    encounters = meta.get('encounters', [])
    if not isinstance(encounters, list):
        raise LayoutError('meta.encounters 必须是数组')

    data['_map_id'] = map_id
    data['_width'] = width
    data['_height'] = height
    data['_base'] = base
    data['_legend'] = legend
    return data


def build_map(data: dict[str, Any]) -> GameMap:
    map_id = data['_map_id']
    width = data['_width']
    height = data['_height']
    base = data['_base']
    legend: dict[str, str] = data['_legend']
    layout: list[str] = data['layout']

    game_map = GameMap(map_id, width, height, base)
    for y in range(height):
        row = layout[y] if y < len(layout) else ''
        for x in range(width):
            tile = legend[row[x]] if x < len(row) else base
            if tile in GROUND_TILES:
                game_map.set_ground(x, y, tile)
            else:
                game_map.place(x, y, tile)

    for obj in data.get('objects', []):
        kind = _read_str(obj, 'type')
        name = _read_str(obj, 'name')
        x = _read_int(obj, 'x', 0)
        y = _read_int(obj, 'y', 0)
        if kind == 'spawn':
            game_map.add_spawn(name, x, y)
        elif kind == 'npc':
            game_map.add_npc(
                name,
                x,
                y,
                _read_str(obj, 'label', name),
                _read_str(obj, 'dialogue'),
                _read_str(obj, 'sprite', 'villager'),
                _read_str(obj, 'hideFlag') or None,
                _read_bool(obj, 'solid', True),
            )
        elif kind == 'chest':
            item_id = _read_str(obj, 'itemId')
            if not item_id:
                raise LayoutError(f'宝箱 {name} 缺少 itemId')
            game_map.add_chest(name, x, y, item_id, _read_int(obj, 'count', 1))
        elif kind == 'sign':
            game_map.add_sign(name, x, y, _read_str(obj, 'text'))
        elif kind == 'savepoint':
            game_map.add_savepoint(name, x, y, _read_str(obj, 'tile', 'statue'))
        elif kind == 'spring':
            game_map.add_spring(name, x, y)
        elif kind == 'minigame':
            minigame_id = _read_str(obj, 'minigameId')
            if not minigame_id:
                raise LayoutError(f'小游戏对象 {name} 缺少 minigameId')
            game_map.add_minigame(
                name,
                x,
                y,
                minigame_id,
                _read_str(obj, 'label', name),
                _read_str(obj, 'sprite'),
                _read_str(obj, 'hideFlag') or None,
                _read_bool(obj, 'solid', True),
            )
        elif kind == 'transition':
            tile = _read_str(obj, 'tile')
            if tile:
                game_map.place(x, y, tile)
            game_map.add_transition(
                name,
                x,
                y,
                _read_str(obj, 'targetMap'),
                _read_str(obj, 'targetSpawn'),
                _read_str(obj, 'requiresFlag') or None,
                _read_str(obj, 'blockedText') or None,
                _read_int(obj, 'width', 1),
                _read_int(obj, 'height', 1),
            )
    return game_map


def meta_entry(data: dict[str, Any], game_map: GameMap) -> dict[str, Any]:
    meta = data.get('meta', {})
    encounters = meta.get('encounters', [])
    safe = _read_bool(meta, 'safe', not encounters)
    return {
        'id': data['_map_id'],
        'name': _read_str(data, 'name', data['_map_id']),
        'width': game_map.width,
        'height': game_map.height,
        'safe': safe,
        'encounterRate': float(meta.get('encounterRate', 0 if safe else 0.1)),
        'encounters': encounters,
    }


def write_outputs(
    data: dict[str, Any],
    game_map: GameMap,
    asset_root: Path,
    meta_path: Path,
    force: bool,
) -> tuple[Path, Path]:
    map_dir = asset_root / 'maps'
    map_dir.mkdir(parents=True, exist_ok=True)
    output = map_dir / f'{data["_map_id"]}.json'
    if output.exists() and not force:
        raise LayoutError(f'地图已存在：{output}（使用 --force 覆盖）')
    output.write_text(
        json.dumps(game_map.to_tiled(), ensure_ascii=False, indent=1),
        encoding='utf-8',
    )

    if meta_path.exists():
        try:
            metas = json.loads(meta_path.read_text(encoding='utf-8'))
        except json.JSONDecodeError as error:
            raise LayoutError(f'地图元数据 JSON 解析失败：{error}') from error
        if not isinstance(metas, list):
            raise LayoutError('地图元数据必须是数组')
    else:
        metas = []
    entry = meta_entry(data, game_map)
    metas = [item for item in metas if item.get('id') != entry['id']]
    metas.append(entry)
    metas.sort(key=lambda item: str(item.get('id', '')))
    meta_path.parent.mkdir(parents=True, exist_ok=True)
    meta_path.write_text(
        json.dumps(metas, ensure_ascii=False, indent=2) + '\n',
        encoding='utf-8',
    )
    return output, meta_path


def main() -> None:
    parser = argparse.ArgumentParser(description='从 JSON 地图 DSL 生成 Tiled 地图')
    parser.add_argument('layout', type=Path, help='地图 DSL JSON 文件')
    parser.add_argument('--asset-root', type=Path, default=DEFAULT_ASSET_ROOT)
    parser.add_argument('--meta', type=Path, default=DEFAULT_META)
    parser.add_argument('--check', action='store_true', help='只校验，不写文件')
    parser.add_argument('--force', action='store_true', help='覆盖已存在的地图')
    args = parser.parse_args()

    try:
        data = load_layout(args.layout)
        game_map = build_map(data)
        entry = meta_entry(data, game_map)
    except LayoutError as error:
        print(f'[error] {error}', file=sys.stderr)
        raise SystemExit(1) from error

    if args.check:
        solid_count = sum(
            1 for row in game_map.solid for value in row if value
        )
        print(
            f'地图「{entry["name"]}」校验通过：{game_map.width}×{game_map.height}，'
            f'{len(game_map.objects)} 个对象，{solid_count} 个阻挡格。'
        )
        return

    output, meta = write_outputs(data, game_map, args.asset_root, args.meta, args.force)
    print(f'地图已生成：{output}')
    print(f'地图元数据已更新：{meta}')
    print(
        '资源清单会自动通过 Vite glob 收集新地图；内容包 maps.json 已更新。'
    )


if __name__ == '__main__':
    main()
