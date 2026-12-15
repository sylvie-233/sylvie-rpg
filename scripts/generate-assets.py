"""生成《月影物语》全部美术素材与 Tiled 地图。

用法（仓根目录）：
    python scripts/generate-assets.py

输出：
    rpg-monorepo/contents/moonlit/game/assets/   图块、角色、敌人、战斗背景、地图 JSON
    rpg-monorepo/contents/moonlit/ui/assets/     图标、立绘、小地图
    rpg-monorepo/contents/moonlit/content/src/data/maps.json
    docs/screenshots/maps/               地图预览（便于检查）
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))

import mapgen  # noqa: E402
import pixel_art  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
MONOREPO = ROOT / 'rpg-monorepo'
MOONLIT = MONOREPO / 'contents' / 'moonlit'
GAME_ASSETS = MOONLIT / 'game' / 'assets'
UI_ASSETS = MOONLIT / 'ui' / 'assets'
CONTENT_DATA = MOONLIT / 'content' / 'src' / 'data'
PREVIEWS = ROOT / 'docs' / 'screenshots' / 'maps'

CHARACTERS = [
    'hero',
    'selene',
    'gareth',
    'elder',
    'merchant',
    'innkeeper',
    'herbalist',
    'blacksmith',
    'guard',
    'villager',
    'girl',
    'hunter',
    'cat',
    'star_seer',
]

BATTLE_CHARACTERS = ['hero', 'selene', 'gareth']

ENEMIES = [
    'slime',
    'blue_slime',
    'bat',
    'wolf',
    'goblin',
    'mushroom',
    'spider',
    'skeleton',
    'golem',
    'wraith',
    'imp',
    'treant',
    'crystal_golem',
    'shadow_knight',
]

ICONS = [
    'herb',
    'potion',
    'ether',
    'antidote',
    'phoenix',
    'elixir',
    'bomb',
    'wooden-sword',
    'iron-sword',
    'silver-sword',
    'flame-blade',
    'oak-staff',
    'moon-staff',
    'crystal-staff',
    'knight-lance',
    'holy-lance',
    'cloth-robe',
    'leather-armor',
    'iron-armor',
    'mage-robe',
    'moon-robe',
    'knight-plate',
    'power-ring',
    'guard-ring',
    'speed-boots',
    'mana-amulet',
    'life-amulet',
    'lucky-charm',
    'moon-crystal',
    'ancient-key',
    'cat-bell',
    'iron-ore',
    'forest-herb',
    'wolf-pelt',
    'silver-coin',
    'crystal-shard',
    'physical',
    'fire',
    'ice',
    'thunder',
    'weather-clear',
    'weather-rain',
    'weather-snow',
    'weather-fog',
    'weather-storm',
    'holy',
    'dark',
    'heal',
    'buff',
    'quest',
    'save',
    'fish-minnow',
    'fish-trout',
    'fish-carp',
    'fish-moon',
    'fish-koi',
]


def render_tiled_map(map_path: Path, tileset_path: Path, output: Path, scale: int = 1) -> None:
    """按可见图块层渲染 Tiled JSON，兼容 Web 编辑器新增地图。"""
    data = json.loads(map_path.read_text(encoding='utf-8'))
    tile_width = int(data.get('tilewidth', pixel_art.TILE))
    tile_height = int(data.get('tileheight', pixel_art.TILE))
    width = int(data.get('width', 0))
    height = int(data.get('height', 0))
    if width <= 0 or height <= 0:
        return
    columns = 16
    tilesets = data.get('tilesets') or []
    if tilesets:
        columns = int(tilesets[0].get('columns', columns))
    tileset_image = Image.open(tileset_path).convert('RGBA')
    image = Image.new('RGBA', (width * tile_width, height * tile_height), (0, 0, 0, 0))
    for layer in data.get('layers', []):
        if layer.get('type') != 'tilelayer':
            continue
        # 碰撞层是隐藏辅助层，内容和可见图块重复，渲染时跳过
        if layer.get('name') == 'collision' or layer.get('visible') is False:
            continue
        layer_data = layer.get('data') or []
        for index, gid in enumerate(layer_data):
            if not gid:
                continue
            tile_index = int(gid) - 1
            sx = (tile_index % columns) * tile_width
            sy = (tile_index // columns) * tile_height
            tile = tileset_image.crop((sx, sy, sx + tile_width, sy + tile_height))
            x = (index % width) * tile_width
            y = (index // width) * tile_height
            image.alpha_composite(tile, (x, y))
    if scale > 1:
        image = image.resize(
            (max(1, image.width // scale), max(1, image.height // scale)),
            Image.NEAREST,
        )
    output.parent.mkdir(parents=True, exist_ok=True)
    image.save(output)


def build_minimap_from_tiled(
    map_path: Path,
    tileset_path: Path,
    output: Path,
    scale: int = 8,
) -> None:
    """从现有 Tiled JSON 生成小地图，兼容 Web 编辑器新增地图。"""
    render_tiled_map(map_path, tileset_path, output, scale)


def build_map_preview_from_tiled(
    map_path: Path,
    tileset_path: Path,
    output: Path,
) -> None:
    """从最终 Tiled JSON 生成全尺寸地图预览。"""
    render_tiled_map(map_path, tileset_path, output, 1)


def build_prompt(output: Path) -> None:
    img = pixel_art.canvas(32, 32)
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((3, 2, 29, 23), radius=5, fill=(42, 36, 56, 230), outline=(201, 162, 74, 255))
    draw.polygon([(12, 23), (20, 23), (16, 30)], fill=(42, 36, 56, 230), outline=(201, 162, 74, 255))
    draw.rectangle((14, 7, 18, 15), fill=(245, 230, 168, 255))
    draw.rectangle((14, 17, 18, 20), fill=(245, 230, 168, 255))
    output.parent.mkdir(parents=True, exist_ok=True)
    img.save(output)


def main() -> None:
    force_maps = '--force-maps' in sys.argv[1:]
    print('生成 tileset ...')
    pixel_art.build_tileset(GAME_ASSETS / 'tilesets' / 'main.png')
    tileset_meta = {
        'name': 'main',
        'image': 'main.png',
        'tileWidth': pixel_art.TILE,
        'tileHeight': pixel_art.TILE,
        'columns': 16,
        'tileCount': len(pixel_art.TILE_NAMES),
        'tiles': [
            {
                'index': index,
                'name': name,
                'solid': name in pixel_art.SOLID_TILES,
            }
            for index, name in enumerate(pixel_art.TILE_NAMES)
        ],
    }
    (GAME_ASSETS / 'tilesets' / 'main.json').write_text(
        json.dumps(tileset_meta, ensure_ascii=False, indent=2) + '\n',
        encoding='utf-8',
    )

    print('生成角色行走图 ...')
    for char_id in CHARACTERS:
        pixel_art.build_character_sheet(char_id, GAME_ASSETS / 'characters' / f'{char_id}.png')

    print('生成立绘 ...')
    for char_id in CHARACTERS:
        pixel_art.build_portrait(char_id, UI_ASSETS / 'portraits' / f'{char_id}.png')

    print('生成战斗角色 ...')
    for char_id in BATTLE_CHARACTERS:
        pixel_art.build_battle_character(char_id, GAME_ASSETS / 'battle' / f'{char_id}.png')

    print('生成敌人 ...')
    for enemy_id in ENEMIES:
        pixel_art.build_enemy(enemy_id, GAME_ASSETS / 'enemies' / f'{enemy_id}.png')

    print('生成背景 ...')
    for kind in ('plains', 'forest', 'cave'):
        background = pixel_art.build_background(kind)
        output = GAME_ASSETS / 'backgrounds' / f'{kind}.png'
        output.parent.mkdir(parents=True, exist_ok=True)
        background.save(output)
    title = pixel_art.build_title_background()
    (GAME_ASSETS / 'backgrounds').mkdir(parents=True, exist_ok=True)
    title.save(GAME_ASSETS / 'backgrounds' / 'title.png')
    fishing_bg = pixel_art.build_fishing_background()
    fishing_bg_dir = UI_ASSETS / 'minigames'
    fishing_bg_dir.mkdir(parents=True, exist_ok=True)
    fishing_bg.save(fishing_bg_dir / 'fishing-lake.png')
    pixel_art.build_fishing_spot_sheet(GAME_ASSETS / 'characters' / 'fishing_spot.png')

    print('生成 UI 图标 ...')
    pixel_art.build_icons(UI_ASSETS / 'icons', ICONS)
    build_prompt(GAME_ASSETS / 'ui' / 'prompt.png')

    print('生成地图 JSON ...')
    mapgen.generate_maps(
        GAME_ASSETS,
        CONTENT_DATA / 'maps.json',
        PREVIEWS,
        overwrite_existing=force_maps,
    )
    if not force_maps:
        print('  已存在地图保持不变（如需按脚本重建，加 --force-maps）')

    print('生成小地图 ...')
    minimap_dir = UI_ASSETS / 'minimaps'
    minimap_dir.mkdir(parents=True, exist_ok=True)
    tileset_image_path = GAME_ASSETS / 'tilesets' / 'main.png'
    for map_file in sorted((GAME_ASSETS / 'maps').glob('*.json')):
        build_minimap_from_tiled(
            map_file,
            tileset_image_path,
            minimap_dir / f'{map_file.stem}.png',
        )

    print('生成地图预览 ...')
    for map_file in sorted((GAME_ASSETS / 'maps').glob('*.json')):
        build_map_preview_from_tiled(
            map_file,
            tileset_image_path,
            PREVIEWS / f'{map_file.stem}.png',
        )

    print('完成：')
    print(f'  游戏素材 -> {GAME_ASSETS}')
    print(f'  UI 素材  -> {UI_ASSETS}')
    print(f'  地图数据 -> {CONTENT_DATA / "maps.json"}')
    print(f'  地图预览 -> {PREVIEWS}')


if __name__ == '__main__':
    main()
