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
]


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

    print('生成 UI 图标 ...')
    pixel_art.build_icons(UI_ASSETS / 'icons', ICONS)
    build_prompt(GAME_ASSETS / 'ui' / 'prompt.png')

    print('生成地图 JSON ...')
    mapgen.generate_maps(GAME_ASSETS, CONTENT_DATA / 'maps.json', PREVIEWS)

    print('生成小地图 ...')
    minimap_dir = UI_ASSETS / 'minimaps'
    minimap_dir.mkdir(parents=True, exist_ok=True)
    for preview in sorted(PREVIEWS.glob('*.png')):
        image = Image.open(preview).convert('RGBA')
        size = (max(1, image.width // 8), max(1, image.height // 8))
        image.resize(size, Image.NEAREST).save(minimap_dir / preview.name)

    print('完成：')
    print(f'  游戏素材 -> {GAME_ASSETS}')
    print(f'  UI 素材  -> {UI_ASSETS}')
    print(f'  地图数据 -> {CONTENT_DATA / "maps.json"}')
    print(f'  地图预览 -> {PREVIEWS}')


if __name__ == '__main__':
    main()
