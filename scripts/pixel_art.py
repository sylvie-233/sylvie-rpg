"""月影物语像素素材绘制库。

所有角色、Tilemap 图块、敌人、立绘、图标与背景都在这里用离屏像素绘制生成 PNG，
游戏运行时只加载图片，不做任何代码手绘。
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageOps

TILE = 32
TRANSPARENT = (0, 0, 0, 0)
INK = (32, 28, 40, 255)


def rgba(hex_value: str) -> tuple[int, int, int, int]:
    value = hex_value.lstrip('#')
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16), 255)


def shade(color: tuple[int, int, int, int], amount: int) -> tuple[int, int, int, int]:
    return (
        max(0, min(255, color[0] + amount)),
        max(0, min(255, color[1] + amount)),
        max(0, min(255, color[2] + amount)),
        color[3],
    )


def canvas(width: int, height: int) -> Image.Image:
    return Image.new('RGBA', (width, height), TRANSPARENT)


def px(draw: ImageDraw.ImageDraw, x: int, y: int, color: tuple[int, int, int, int]) -> None:
    draw.point((x, y), fill=color)


def rect(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    w: int,
    h: int,
    color: tuple[int, int, int, int],
) -> None:
    if w <= 0 or h <= 0:
        return
    draw.rectangle((x, y, x + w - 1, y + h - 1), fill=color)


def outline_rect(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    w: int,
    h: int,
    fill: tuple[int, int, int, int],
    outline: tuple[int, int, int, int] = INK,
) -> None:
    rect(draw, x - 1, y - 1, w + 2, h + 2, outline)
    rect(draw, x, y, w, h, fill)


def ellipse(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    fill: tuple[int, int, int, int],
    outline: tuple[int, int, int, int] | None = INK,
) -> None:
    draw.ellipse(box, fill=fill, outline=outline)


def dither(img: Image.Image, seed: int, palette: list[tuple[int, int, int, int]], count: int) -> None:
    rng = random.Random(seed)
    draw = ImageDraw.Draw(img)
    width, height = img.size
    for _ in range(count):
        x = rng.randrange(width)
        y = rng.randrange(height)
        px(draw, x, y, rng.choice(palette))


# ---------------------------------------------------------------------------
# Tileset
# ---------------------------------------------------------------------------

TILE_NAMES = [
    'grass',
    'grass_flower',
    'grass_dark',
    'path',
    'path_worn',
    'dirt',
    'stone_floor',
    'wood_floor',
    'rug',
    'water',
    'water_deep',
    'water_lily',
    'tree',
    'pine',
    'bush',
    'flowerbed',
    'rock',
    'mountain',
    'wall_brick',
    'wall_wood',
    'roof_red',
    'roof_blue',
    'door',
    'window',
    'fence',
    'sign',
    'well',
    'table',
    'bed',
    'counter',
    'shelf',
    'fireplace',
    'stairs',
    'crystal_wall',
    'crystal_floor',
    'cave_floor',
    'cave_wall',
    'sand',
    'bridge',
    'pillar',
    'pot',
    'barrel',
    'grave',
    'torch',
    'statue',
    'void',
    'tall_grass',
    'mushroom_decor',
    'log',
    'crystal_glow',
    'platform',
    'stone_wall',
    'banner',
    'bookshelf',
    'rug_red',
    'counter_wood',
    'bed_double',
    'window_round',
    'water_edge',
    'flower_red',
    'flower_blue',
    'lantern',
    'anvil',
    'crystal_altar',
    'chest',
]

TILE_INDEX = {name: index for index, name in enumerate(TILE_NAMES)}

SOLID_TILES = {
    'water',
    'water_deep',
    'tree',
    'pine',
    'bush',
    'rock',
    'mountain',
    'wall_brick',
    'wall_wood',
    'roof_red',
    'roof_blue',
    'window',
    'window_round',
    'fence',
    'sign',
    'well',
    'table',
    'bed',
    'counter',
    'shelf',
    'fireplace',
    'crystal_wall',
    'cave_wall',
    'pillar',
    'pot',
    'barrel',
    'grave',
    'statue',
    'void',
    'stone_wall',
    'bookshelf',
    'bed_double',
    'lantern',
    'anvil',
    'crystal_altar',
    'chest',
}


def _base_ground(color: str, seed: int, speckles: list[str]) -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba(color))
    dither(img, seed, [rgba(c) for c in speckles], 90)
    return img


def _grass() -> Image.Image:
    img = _base_ground('#4b8f48', 11, ['#579c54', '#3f7d3e', '#61a55b'])
    draw = ImageDraw.Draw(img)
    rng = random.Random(7)
    for _ in range(7):
        x, y = rng.randrange(2, 29), rng.randrange(3, 29)
        px(draw, x, y, rgba('#75b96a'))
        px(draw, x, y - 1, rgba('#75b96a'))
        px(draw, x + 1, y, rgba('#3d743c'))
    return img


def _grass_flower() -> Image.Image:
    img = _grass()
    draw = ImageDraw.Draw(img)
    for x, y, color in [(7, 8, '#f5e6a8'), (20, 17, '#f0b7d0'), (13, 25, '#f5e6a8')]:
        px(draw, x, y, rgba(color))
        px(draw, x - 1, y, rgba(color))
        px(draw, x + 1, y, rgba(color))
        px(draw, x, y - 1, rgba(color))
        px(draw, x, y + 1, rgba(color))
        px(draw, x, y, rgba('#e0a52f'))
    return img


def _path(worn: bool = False) -> Image.Image:
    color = '#b3915d' if worn else '#c6a66b'
    img = Image.new('RGBA', (TILE, TILE), rgba(color))
    draw = ImageDraw.Draw(img)
    rng = random.Random(23 if worn else 17)
    for _ in range(110):
        x, y = rng.randrange(TILE), rng.randrange(TILE)
        px(draw, x, y, rgba(rng.choice(['#a98755', '#d2b57c', '#ba9a62'])))
    for _ in range(4):
        x, y = rng.randrange(4, 27), rng.randrange(4, 27)
        rect(draw, x, y, rng.randrange(2, 5), 1, rgba('#8e7045'))
    return img


def _water(deep: bool = False) -> Image.Image:
    base = '#285489' if deep else '#356fae'
    img = Image.new('RGBA', (TILE, TILE), rgba(base))
    draw = ImageDraw.Draw(img)
    rng = random.Random(33 if deep else 31)
    for _ in range(8):
        y = rng.randrange(2, 30)
        x = rng.randrange(0, 24)
        length = rng.randrange(4, 9)
        rect(draw, x, y, length, 1, rgba('#6fa6dd' if not deep else '#4a7cb5'))
        rect(draw, x + 2, y + 1, max(1, length - 3), 1, rgba('#8dbce9' if not deep else '#5e8ec4'))
    return img


def _tree() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    rect(draw, 14, 22, 4, 9, rgba('#6b452d'))
    rect(draw, 13, 22, 1, 9, rgba('#4e3020'))
    ellipse(draw, (4, 2, 28, 26), rgba('#2f6a38'))
    ellipse(draw, (7, 4, 25, 22), rgba('#3d8146'), None)
    ellipse(draw, (9, 5, 23, 20), rgba('#4a9852'), None)
    rng = random.Random(41)
    for _ in range(16):
        x, y = rng.randrange(8, 24), rng.randrange(5, 21)
        px(draw, x, y, rgba('#63b36a' if rng.random() > 0.45 else '#2a5e32'))
    # 树冠外圈加深，强化像素轮廓
    for x, y in [(6, 10), (5, 14), (6, 19), (9, 23), (13, 25), (19, 25), (23, 22), (26, 18), (27, 13), (26, 8), (22, 4), (17, 2), (11, 3)]:
        px(draw, x, y, rgba('#1e4b28'))
    return img


def _pine() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    rect(draw, 14, 25, 4, 6, rgba('#5c3d2b'))
    for i, (half, y) in enumerate([(12, 5), (10, 11), (8, 17), (6, 22)]):
        color = ['#1e4d31', '#27603b', '#2f7244', '#38824d'][i]
        draw.polygon([(16 - half, y + 7), (16 + half, y + 7), (16, y)], fill=rgba(color), outline=INK)
    for x, y in [(16, 3), (14, 10), (18, 10), (12, 17), (20, 17)]:
        px(draw, x, y, rgba('#59a567'))
    return img


def _bush() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    ellipse(draw, (5, 12, 27, 29), rgba('#2f6d39'))
    ellipse(draw, (8, 11, 24, 26), rgba('#3f8247'), None)
    for x, y in [(10, 15), (16, 13), (21, 17), (13, 22), (20, 23)]:
        px(draw, x, y, rgba('#62a968'))
    return img


def _flowerbed() -> Image.Image:
    img = _grass()
    draw = ImageDraw.Draw(img)
    rng = random.Random(55)
    for _ in range(9):
        x, y = rng.randrange(3, 29), rng.randrange(4, 28)
        color = rng.choice(['#f0b7d0', '#f5e6a8', '#b7c8f0', '#f0a0a0'])
        for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            px(draw, x + dx, y + dy, rgba(color))
        px(draw, x, y, rgba('#e8c14a'))
    return img


def _rock() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    draw.polygon([(5, 26), (7, 15), (13, 9), (23, 11), (28, 19), (26, 27)], fill=rgba('#777b84'), outline=INK)
    draw.polygon([(9, 16), (14, 11), (21, 13), (24, 18)], fill=rgba('#9aa0aa'), outline=None)
    rect(draw, 10, 23, 12, 2, rgba('#5d6169'))
    return img


def _mountain() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    draw.polygon([(2, 30), (16, 3), (30, 30)], fill=rgba('#6d7180'), outline=INK)
    draw.polygon([(11, 13), (16, 3), (21, 13), (18, 11), (16, 14), (14, 11)], fill=rgba('#d9e1ea'), outline=None)
    draw.polygon([(16, 3), (30, 30), (22, 30)], fill=rgba('#555967'), outline=None)
    return img


def _wall_brick() -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba('#b39468'))
    draw = ImageDraw.Draw(img)
    for row in range(0, 32, 8):
        rect(draw, 0, row + 7, 32, 1, rgba('#826a49'))
        offset = 0 if (row // 8) % 2 == 0 else 8
        for x in range(offset, 32, 16):
            rect(draw, x, row, 1, 7, rgba('#826a49'))
    dither(img, 61, [rgba('#c4a97c'), rgba('#a08157')], 40)
    return img


def _wall_wood() -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba('#8b5c3a'))
    draw = ImageDraw.Draw(img)
    for x in range(0, 32, 8):
        rect(draw, x, 0, 1, 32, rgba('#5f3b25'))
        rect(draw, x + 2, 0, 1, 32, rgba('#a06e45'))
    for y in range(3, 32, 11):
        rect(draw, 0, y, 32, 1, rgba('#6d452c'))
    return img


def _roof(color: str, dark: str) -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba(color))
    draw = ImageDraw.Draw(img)
    for y in range(0, 32, 8):
        rect(draw, 0, y + 6, 32, 2, rgba(dark))
        offset = 0 if (y // 8) % 2 == 0 else 5
        for x in range(offset, 32, 10):
            rect(draw, x, y, 1, 7, rgba(dark))
    rect(draw, 0, 0, 32, 2, shade(rgba(color), 24))
    return img


def _door() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    outline_rect(draw, 7, 3, 18, 29, rgba('#7a4a2a'))
    rect(draw, 8, 4, 16, 28, rgba('#8c5a35'))
    for x in (11, 16, 21):
        rect(draw, x, 5, 1, 26, rgba('#5d3820'))
    rect(draw, 20, 17, 2, 2, rgba('#e8c14a'))
    rect(draw, 7, 3, 18, 2, rgba('#4e2d1b'))
    return img


def _window(round_shape: bool = False) -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    if round_shape:
        draw.ellipse((5, 5, 27, 27), fill=rgba('#4e7fb0'), outline=INK, width=2)
        rect(draw, 15, 6, 2, 20, rgba('#d8c79a'))
        rect(draw, 6, 15, 20, 2, rgba('#d8c79a'))
        draw.ellipse((9, 8, 15, 14), fill=rgba('#8fb9dc'), outline=None)
    else:
        outline_rect(draw, 6, 6, 20, 20, rgba('#4e7fb0'))
        rect(draw, 7, 7, 18, 18, rgba('#5f93c4'))
        rect(draw, 15, 7, 2, 18, rgba('#d8c79a'))
        rect(draw, 7, 15, 18, 2, rgba('#d8c79a'))
        rect(draw, 9, 9, 5, 4, rgba('#a8cae8'))
    return img


def _fence() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    for x in (5, 15, 25):
        rect(draw, x, 10, 3, 20, rgba('#8d6238'))
        rect(draw, x, 10, 1, 20, rgba('#b38454'))
    for y in (13, 21):
        rect(draw, 4, y, 24, 2, rgba('#9a6c3f'))
        rect(draw, 4, y, 24, 1, rgba('#bb8a56'))
    return img


def _sign() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    rect(draw, 15, 18, 2, 12, rgba('#6b452d'))
    outline_rect(draw, 5, 6, 22, 15, rgba('#b38454'))
    rect(draw, 7, 8, 18, 11, rgba('#c79a66'))
    for y in (11, 14):
        rect(draw, 10, y, 12, 1, rgba('#75502f'))
    return img


def _well() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    ellipse(draw, (4, 8, 28, 30), rgba('#8b8f99'))
    ellipse(draw, (8, 12, 24, 26), rgba('#2f5e91'))
    rect(draw, 6, 7, 3, 12, rgba('#6b452d'))
    rect(draw, 23, 7, 3, 12, rgba('#6b452d'))
    rect(draw, 5, 5, 22, 3, rgba('#7a4f2f'))
    rect(draw, 15, 7, 2, 8, rgba('#d8c79a'))
    return img


def _table() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    outline_rect(draw, 4, 7, 24, 13, rgba('#a9744f'))
    rect(draw, 5, 8, 22, 11, rgba('#c08a5d'))
    rect(draw, 6, 18, 3, 9, rgba('#7d5234'))
    rect(draw, 23, 18, 3, 9, rgba('#7d5234'))
    rect(draw, 10, 11, 12, 5, rgba('#8d5e3e'))
    return img


def _bed(double: bool = False) -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    w = 28 if double else 20
    x = 2 if double else 6
    outline_rect(draw, x, 3, w, 27, rgba('#8b5c3a'))
    rect(draw, x + 2, 5, w - 4, 23, rgba('#d6e4ef'))
    rect(draw, x + 2, 11, w - 4, 17, rgba('#4d74a8'))
    rect(draw, x + 4, 6, w - 8, 4, rgba('#f4f7fa'))
    if double:
        rect(draw, x + w // 2 - 1, 12, 1, 14, rgba('#3f5e86'))
    return img


def _counter(wood: bool = False) -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    color = '#b07a4e' if wood else '#8b5c3a'
    outline_rect(draw, 0, 7, 32, 18, rgba(color))
    rect(draw, 1, 8, 30, 5, rgba('#c99462'))
    rect(draw, 2, 15, 28, 8, rgba('#7d5234'))
    for x in (6, 15, 24):
        rect(draw, x, 16, 8, 6, rgba('#94643f'))
    return img


def _shelf() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    outline_rect(draw, 2, 1, 28, 30, rgba('#6b452d'))
    for y in (3, 12, 21):
        rect(draw, 4, y, 24, 8, rgba('#4e3020'))
        for i, color in enumerate(['#a84242', '#4d74a8', '#c9a24a', '#4a8a5a']):
            rect(draw, 5 + i * 6, y + 1, 5, 5, rgba(color))
    return img


def _fireplace() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    outline_rect(draw, 3, 2, 26, 29, rgba('#8b8f99'))
    rect(draw, 7, 10, 18, 20, rgba('#27252c'))
    draw.polygon([(10, 28), (13, 17), (16, 23), (19, 15), (23, 28)], fill=rgba('#e88932'), outline=None)
    draw.polygon([(13, 28), (16, 20), (19, 28)], fill=rgba('#f5d06f'), outline=None)
    return img


def _stairs() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    for i in range(4):
        y = 6 + i * 6
        rect(draw, 5, y, 22, 6, rgba('#9aa0aa'))
        rect(draw, 5, y, 22, 1, rgba('#c2c7d0'))
    return img


def _crystal_wall() -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba('#2e2447'))
    draw = ImageDraw.Draw(img)
    for poly, color in [
        ([(4, 30), (9, 8), (17, 2), (19, 30)], '#6c4fa3'),
        ([(18, 30), (20, 10), (28, 5), (30, 30)], '#523b85'),
        ([(8, 10), (16, 4), (13, 18)], '#9a7bd1'),
        ([(21, 12), (27, 7), (26, 20)], '#8465bd'),
    ]:
        draw.polygon(poly, fill=rgba(color), outline=rgba('#1d1730'))
    return img


def _crystal_floor(glow: bool = False) -> Image.Image:
    base = '#3b2f57' if not glow else '#4a3a70'
    img = Image.new('RGBA', (TILE, TILE), rgba(base))
    draw = ImageDraw.Draw(img)
    rng = random.Random(73 if not glow else 79)
    for _ in range(24):
        x, y = rng.randrange(32), rng.randrange(32)
        px(draw, x, y, rgba('#6c5795' if not glow else '#9a7bd1'))
    for _ in range(4 if glow else 2):
        x, y = rng.randrange(4, 28), rng.randrange(4, 28)
        px(draw, x, y, rgba('#c4a7ff'))
        px(draw, x - 1, y, rgba('#8d6fc4'))
        px(draw, x + 1, y, rgba('#8d6fc4'))
    return img


def _cave_floor() -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba('#3a3b45'))
    draw = ImageDraw.Draw(img)
    rng = random.Random(83)
    for _ in range(70):
        x, y = rng.randrange(32), rng.randrange(32)
        px(draw, x, y, rgba(rng.choice(['#444651', '#32333c', '#4c4e5a'])))
    for _ in range(3):
        x, y = rng.randrange(4, 24), rng.randrange(4, 24)
        draw.line((x, y, x + rng.randrange(3, 8), y + rng.randrange(2, 6)), fill=rgba('#2a2b32'))
    return img


def _cave_wall() -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba('#26262f'))
    draw = ImageDraw.Draw(img)
    draw.polygon([(0, 0), (32, 0), (32, 22), (26, 18), (20, 25), (12, 19), (5, 26), (0, 20)], fill=rgba('#343541'))
    draw.polygon([(3, 0), (12, 0), (9, 15), (4, 12)], fill=rgba('#434452'), outline=None)
    draw.polygon([(20, 0), (30, 0), (28, 12), (23, 9)], fill=rgba('#3d3e4b'), outline=None)
    for x, y in [(8, 8), (17, 5), (24, 10), (13, 14)]:
        px(draw, x, y, rgba('#585a69'))
    return img


def _sand() -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba('#d9c088'))
    dither(img, 91, [rgba('#c9ad75'), rgba('#e4d09c'), rgba('#bda06a')], 90)
    return img


def _bridge() -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba('#a9744f'))
    draw = ImageDraw.Draw(img)
    for y in range(0, 32, 8):
        rect(draw, 0, y, 32, 1, rgba('#6b452d'))
        for x in range(2, 32, 7):
            px(draw, x, y + 4, rgba('#7d5234'))
    rect(draw, 0, 0, 3, 32, rgba('#6b452d'))
    rect(draw, 29, 0, 3, 32, rgba('#6b452d'))
    return img


def _pillar() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    outline_rect(draw, 8, 2, 16, 28, rgba('#a7abb4'))
    rect(draw, 10, 4, 4, 24, rgba('#c9cdd5'))
    rect(draw, 20, 4, 3, 24, rgba('#848994'))
    rect(draw, 5, 0, 22, 4, rgba('#b9bdc6'))
    rect(draw, 5, 28, 22, 4, rgba('#8b8f99'))
    return img


def _pot() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    ellipse(draw, (9, 12, 23, 29), rgba('#b06a45'))
    rect(draw, 8, 10, 16, 12, rgba('#c47a52'))
    ellipse(draw, (9, 7, 23, 15), rgba('#8f5337'))
    rect(draw, 10, 8, 12, 2, rgba('#6b452d'))
    return img


def _barrel() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    outline_rect(draw, 7, 6, 18, 24, rgba('#9a6c3f'))
    rect(draw, 8, 7, 16, 22, rgba('#b38454'))
    for y in (9, 16, 23):
        rect(draw, 8, y, 16, 2, rgba('#6d452c'))
    rect(draw, 13, 7, 2, 22, rgba('#c99a68'))
    return img


def _grave() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((8, 5, 24, 29), radius=6, fill=rgba('#9aa0aa'), outline=INK, width=1)
    rect(draw, 15, 9, 2, 12, rgba('#6f747e'))
    rect(draw, 11, 13, 10, 2, rgba('#6f747e'))
    rect(draw, 4, 28, 24, 3, rgba('#5f636b'))
    return img


def _torch() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    rect(draw, 15, 14, 2, 16, rgba('#6b452d'))
    draw.polygon([(12, 16), (18, 16), (20, 9), (16, 2), (13, 9)], fill=rgba('#e88932'), outline=INK)
    draw.polygon([(14, 15), (17, 15), (17, 9), (15, 5)], fill=rgba('#f5d06f'), outline=None)
    return img


def _statue() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    rect(draw, 7, 25, 18, 6, rgba('#8b8f99'))
    draw.polygon([(11, 25), (16, 4), (21, 25)], fill=rgba('#b9bdc6'), outline=INK)
    ellipse(draw, (12, 3, 20, 11), rgba('#c9cdd5'), INK)
    draw.polygon([(10, 14), (4, 10), (8, 20)], fill=rgba('#a7abb4'), outline=INK)
    draw.polygon([(22, 14), (28, 10), (24, 20)], fill=rgba('#a7abb4'), outline=INK)
    return img


def _tall_grass() -> Image.Image:
    img = _grass()
    draw = ImageDraw.Draw(img)
    rng = random.Random(101)
    for _ in range(11):
        x, y = rng.randrange(2, 29), rng.randrange(12, 29)
        for k in range(3):
            px(draw, x, y - k, rgba('#2f6d39'))
        px(draw, x, y - 3, rgba('#5fa45e'))
    return img


def _mushroom_decor() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    for x, y, s in [(9, 20, 4), (20, 23, 3), (15, 15, 2)]:
        rect(draw, x - 1, y, 2, s + 2, rgba('#e8dcc0'))
        ellipse(draw, (x - s - 1, y - s, x + s + 1, y + 2), rgba('#b54a4a'))
        px(draw, x - 1, y - 2, rgba('#f0c9c9'))
    return img


def _log() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((3, 14, 29, 27), radius=5, fill=rgba('#7a4f2f'), outline=INK)
    rect(draw, 6, 17, 20, 2, rgba('#9a6c3f'))
    rect(draw, 6, 21, 16, 1, rgba('#5d3820'))
    ellipse(draw, (23, 16, 29, 25), rgba('#b38454'), INK)
    return img


def _platform() -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba('#8b5c3a'))
    draw = ImageDraw.Draw(img)
    for y in range(0, 32, 8):
        rect(draw, 0, y, 32, 1, rgba('#5d3820'))
    rect(draw, 15, 0, 2, 32, rgba('#5d3820'))
    return img


def _stone_wall() -> Image.Image:
    img = Image.new('RGBA', (TILE, TILE), rgba('#6f737d'))
    draw = ImageDraw.Draw(img)
    for row in range(0, 32, 10):
        rect(draw, 0, row + 9, 32, 1, rgba('#4b4e56'))
        offset = 0 if (row // 10) % 2 == 0 else 8
        for x in range(offset, 32, 16):
            rect(draw, x, row, 1, 9, rgba('#4b4e56'))
    dither(img, 111, [rgba('#81858f'), rgba('#5f636b')], 40)
    return img


def _banner() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    rect(draw, 3, 3, 12, 2, rgba('#6b452d'))
    draw.polygon([(5, 5), (21, 5), (21, 27), (13, 23), (5, 27)], fill=rgba('#8f3030'), outline=INK)
    rect(draw, 11, 9, 4, 10, rgba('#e8c14a'))
    return img


def _bookshelf() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    outline_rect(draw, 1, 1, 30, 30, rgba('#6b452d'))
    for y in (3, 12, 21):
        rect(draw, 3, y, 26, 8, rgba('#4e3020'))
        rng = random.Random(y * 17)
        x = 4
        while x < 28:
            w = rng.randrange(2, 5)
            rect(draw, x, y + 1, w, 6, rgba(rng.choice(['#a84242', '#4d74a8', '#c9a24a', '#4a8a5a', '#7a4f8f'])))
            x += w + 1
    return img


def _lantern() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    rect(draw, 15, 17, 2, 14, rgba('#4e3020'))
    draw.polygon([(8, 17), (24, 17), (21, 8), (11, 8)], fill=rgba('#e8c14a'), outline=INK)
    rect(draw, 10, 9, 12, 7, rgba('#f5e6a8'))
    rect(draw, 6, 16, 20, 2, rgba('#4e3020'))
    return img


def _anvil() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    rect(draw, 13, 20, 6, 9, rgba('#4e3020'))
    draw.polygon([(5, 12), (27, 12), (23, 19), (9, 19)], fill=rgba('#4b4e56'), outline=INK)
    draw.polygon([(17, 12), (27, 12), (23, 16), (17, 16)], fill=rgba('#676b75'), outline=None)
    rect(draw, 8, 28, 16, 3, rgba('#3a3b45'))
    return img


def _crystal_altar() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    rect(draw, 6, 24, 20, 6, rgba('#6c5795'))
    draw.polygon([(16, 4), (24, 14), (16, 26), (8, 14)], fill=rgba('#b79be8'), outline=INK)
    draw.polygon([(16, 7), (21, 14), (16, 22), (11, 14)], fill=rgba('#e0d0ff'), outline=None)
    return img


def _void() -> Image.Image:
    return Image.new('RGBA', (TILE, TILE), rgba('#101017'))



def _chest() -> Image.Image:
    img = canvas(TILE, TILE)
    draw = ImageDraw.Draw(img)
    outline_rect(draw, 5, 12, 22, 16, rgba('#a9744f'))
    rect(draw, 6, 13, 20, 14, rgba('#c08a5d'))
    rect(draw, 5, 10, 22, 7, rgba('#8b5c3a'))
    rect(draw, 6, 11, 20, 5, rgba('#b07a4e'))
    for x in (9, 22):
        rect(draw, x, 10, 2, 18, rgba('#c9a24a'))
    rect(draw, 14, 16, 4, 5, rgba('#c9a24a'))
    px(draw, 15, 17, rgba('#4e3020'))
    rect(draw, 5, 27, 22, 2, rgba('#6b452d'))
    return img


def draw_tile(name: str) -> Image.Image:
    if name == 'grass':
        return _grass()
    if name == 'grass_flower':
        return _grass_flower()
    if name == 'grass_dark':
        return _base_ground('#3e783d', 13, ['#4a8746', '#336334', '#57954f'])
    if name == 'path':
        return _path(False)
    if name == 'path_worn':
        return _path(True)
    if name == 'dirt':
        return _base_ground('#8b6a45', 19, ['#9a7850', '#7a5b3b', '#a8865c'])
    if name == 'stone_floor':
        img = _base_ground('#8a8f9a', 29, ['#959aa5', '#7d828c', '#a0a5af'])
        draw = ImageDraw.Draw(img)
        for v in range(0, 32, 16):
            rect(draw, v, 0, 1, 32, rgba('#70747d'))
            rect(draw, 0, v, 32, 1, rgba('#70747d'))
        return img
    if name == 'wood_floor':
        img = _base_ground('#a9744f', 31, ['#b7845c', '#96633f', '#c08e64'])
        draw = ImageDraw.Draw(img)
        for y in range(0, 32, 8):
            rect(draw, 0, y, 32, 1, rgba('#7d5234'))
            rect(draw, (y // 8 % 2) * 8 + 4, y, 1, 7, rgba('#8d5e3e'))
            rect(draw, 2, y + 3, 1, 1, rgba('#c99a6c'))
        return img
    if name == 'rug' or name == 'rug_red':
        img = Image.new('RGBA', (TILE, TILE), rgba('#7a2f3f'))
        draw = ImageDraw.Draw(img)
        rect(draw, 2, 2, 28, 28, rgba('#9c4054'))
        rect(draw, 5, 5, 22, 22, rgba('#7a2f3f'))
        rect(draw, 7, 7, 18, 18, rgba('#b05868'))
        rect(draw, 10, 10, 12, 12, rgba('#7a2f3f'))
        return img
    if name == 'water':
        return _water(False)
    if name == 'water_deep':
        return _water(True)
    if name == 'water_lily':
        img = _water(False)
        draw = ImageDraw.Draw(img)
        ellipse(draw, (6, 8, 22, 22), rgba('#3f8a4a'), rgba('#2b6335'))
        draw.pieslice((6, 8, 22, 22), 300, 340, fill=rgba('#285489'))
        px(draw, 12, 13, rgba('#f0b7d0'))
        return img
    if name == 'tree':
        return _tree()
    if name == 'pine':
        return _pine()
    if name == 'bush':
        return _bush()
    if name == 'flowerbed':
        return _flowerbed()
    if name == 'rock':
        return _rock()
    if name == 'mountain':
        return _mountain()
    if name == 'wall_brick':
        return _wall_brick()
    if name == 'wall_wood':
        return _wall_wood()
    if name == 'roof_red':
        return _roof('#a33b3b', '#7b2929')
    if name == 'roof_blue':
        return _roof('#3b5aa3', '#293f78')
    if name == 'door':
        return _door()
    if name == 'window':
        return _window(False)
    if name == 'window_round':
        return _window(True)
    if name == 'fence':
        return _fence()
    if name == 'sign':
        return _sign()
    if name == 'well':
        return _well()
    if name == 'table':
        return _table()
    if name == 'bed':
        return _bed(False)
    if name == 'bed_double':
        return _bed(True)
    if name == 'counter':
        return _counter(False)
    if name == 'counter_wood':
        return _counter(True)
    if name == 'shelf':
        return _shelf()
    if name == 'bookshelf':
        return _bookshelf()
    if name == 'fireplace':
        return _fireplace()
    if name == 'stairs':
        return _stairs()
    if name == 'crystal_wall':
        return _crystal_wall()
    if name == 'crystal_floor':
        return _crystal_floor(False)
    if name == 'crystal_glow':
        return _crystal_floor(True)
    if name == 'cave_floor':
        return _cave_floor()
    if name == 'cave_wall':
        return _cave_wall()
    if name == 'sand':
        return _sand()
    if name == 'water_edge':
        img = _water(False)
        draw = ImageDraw.Draw(img)
        for x in range(0, 32, 4):
            rect(draw, x, 26, 3, 6, rgba('#d9c088'))
        return img
    if name == 'bridge':
        return _bridge()
    if name == 'pillar':
        return _pillar()
    if name == 'pot':
        return _pot()
    if name == 'barrel':
        return _barrel()
    if name == 'grave':
        return _grave()
    if name == 'torch':
        return _torch()
    if name == 'statue':
        return _statue()
    if name == 'void':
        return _void()
    if name == 'tall_grass':
        return _tall_grass()
    if name == 'mushroom_decor':
        return _mushroom_decor()
    if name == 'log':
        return _log()
    if name == 'platform':
        return _platform()
    if name == 'stone_wall':
        return _stone_wall()
    if name == 'banner':
        return _banner()
    if name == 'lantern':
        return _lantern()
    if name == 'anvil':
        return _anvil()
    if name == 'crystal_altar':
        return _crystal_altar()
    if name == 'chest':
        return _chest()
    if name == 'flower_red':
        img = _grass()
        draw = ImageDraw.Draw(img)
        ellipse(draw, (12, 12, 20, 20), rgba('#c74a4a'), rgba('#8f3030'))
        px(draw, 16, 16, rgba('#f0d06f'))
        return img
    if name == 'flower_blue':
        img = _grass()
        draw = ImageDraw.Draw(img)
        for x, y in [(11, 15), (20, 20), (16, 8)]:
            ellipse(draw, (x - 2, y - 2, x + 2, y + 2), rgba('#6a8fd8'), rgba('#415f9c'))
        return img
    raise ValueError(f'未知图块：{name}')


def build_tileset(output: Path) -> Image.Image:
    columns = 16
    rows = math.ceil(len(TILE_NAMES) / columns)
    sheet = canvas(columns * TILE, rows * TILE)
    for index, name in enumerate(TILE_NAMES):
        tile = draw_tile(name)
        sheet.paste(tile, ((index % columns) * TILE, (index // columns) * TILE))
    output.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output)
    return sheet


# ---------------------------------------------------------------------------
# Characters
# ---------------------------------------------------------------------------


@dataclass
class CharacterSpec:
    hair: str
    hair_dark: str
    skin: str
    outfit: str
    outfit_dark: str
    trim: str
    pants: str
    boots: str
    cape: str | None = None
    hat: str | None = None
    robe: bool = False
    dress: bool = False
    beard: bool = False
    mustache: bool = False
    apron: str | None = None
    hood: bool = False
    ears: bool = False


CHARACTER_SPECS: dict[str, CharacterSpec] = {
    'hero': CharacterSpec('#6b4a2f', '#4e3020', '#f0c9a0', '#3f6fae', '#2c4f80', '#d8c79a', '#4b4e5a', '#3a3040', cape='#a33b3b'),
    'selene': CharacterSpec('#d8d0e8', '#b3a8cc', '#f4d3b5', '#6c4fa3', '#4c3678', '#e8c14a', '#4c3678', '#3a2a55', hat='mage', robe=True, cape='#8a6bc0'),
    'gareth': CharacterSpec('#3a3040', '#252029', '#e8bd94', '#8a8f9a', '#5f636b', '#c9a24a', '#3a3040', '#252029', hat='helm', cape='#8f3030'),
    'elder': CharacterSpec('#d8d0c0', '#a8a08e', '#e8c9a8', '#8a6a4a', '#6b4a2f', '#d8c79a', '#6b4a2f', '#4e3020', robe=True, beard=True),
    'merchant': CharacterSpec('#7a5a3a', '#553b25', '#f0c9a0', '#3f7d4a', '#2b5a34', '#d8c79a', '#4b4e5a', '#3a3040', mustache=True, apron='#c9a24a'),
    'innkeeper': CharacterSpec('#b06a45', '#8f4e30', '#f4d3b5', '#c47a52', '#8f5337', '#f4ead0', '#7d5234', '#4e3020', apron='#f4ead0'),
    'herbalist': CharacterSpec('#4a6b3a', '#344d28', '#e8c9a8', '#6a8f4a', '#4a6b34', '#d8c79a', '#5d4a34', '#3a2a1e', dress=True),
    'blacksmith': CharacterSpec('#3a3028', '#25201a', '#d8a878', '#6b6f78', '#44474e', '#8a8f9a', '#4b4e5a', '#3a3040', apron='#6b452d'),
    'guard': CharacterSpec('#4b3a2a', '#332618', '#e8bd94', '#3b5aa3', '#293f78', '#c9cdd5', '#3a3040', '#252029', hat='helm', cape='#3b5aa3'),
    'villager': CharacterSpec('#8a6a4a', '#6b4a2f', '#f0c9a0', '#c9b48a', '#a08f66', '#8a6a4a', '#6b5a44', '#4e3020'),
    'girl': CharacterSpec('#d08aa0', '#a86078', '#f4d3b5', '#e8a0b8', '#c07a92', '#f4ead0', '#a86078', '#8f4e5e', dress=True),
    'hunter': CharacterSpec('#5a4a3a', '#3a3028', '#e8c9a8', '#4a6b3a', '#344d28', '#8a6a4a', '#4e3a28', '#2f251a', hood=True, cape='#344d28'),
    'cat': CharacterSpec('#d8a86a', '#b38454', '#f4e0c0', '#d8a86a', '#b38454', '#f4e0c0', '#d8a86a', '#b38454'),
    'star_seer': CharacterSpec('#d8e4f0', '#8fa8c8', '#efd0b4', '#2f3f6b', '#1e2b4f', '#e8c14a', '#2f3f6b', '#1a2038', cape='#4a5f9e', robe=True, hood=True),
}

CHARACTER_NAMES = {
    'hero': '艾伦',
    'selene': '塞琳',
    'gareth': '加雷斯',
    'elder': '村长',
    'merchant': '商人',
    'innkeeper': '旅店老板',
    'herbalist': '草药师',
    'blacksmith': '铁匠',
    'guard': '卫兵',
    'villager': '村民',
    'girl': '小女孩',
    'hunter': '猎人',
    'cat': '小猫',
    'star_seer': '星见者',
}


def _draw_cat(draw: ImageDraw.ImageDraw, frame: int) -> None:
    bob = 1 if frame in (1, 3) else 0
    y = 16 - bob
    ellipse(draw, (7, y + 6, 25, y + 20), rgba('#d8a86a'), INK)
    ellipse(draw, (9, y + 2, 23, y + 14), rgba('#d8a86a'), INK)
    draw.polygon([(10, y + 4), (13, y - 2), (15, y + 5)], fill=rgba('#d8a86a'), outline=INK)
    draw.polygon([(17, y + 5), (19, y - 2), (22, y + 4)], fill=rgba('#d8a86a'), outline=INK)
    px(draw, 13, y + 8, rgba('#2f6d39'))
    px(draw, 20, y + 8, rgba('#2f6d39'))
    px(draw, 16, y + 10, rgba('#8f4e5e'))
    rect(draw, 24, y + 11, 4, 2, rgba('#b38454'))
    rect(draw, 26, y + 8, 2, 3, rgba('#b38454'))
    rect(draw, 11, y + 18, 2, 4, rgba('#b38454'))
    rect(draw, 20, y + 18, 2, 4, rgba('#b38454'))


def draw_character_frame(spec: CharacterSpec, direction: str, frame: int) -> Image.Image:
    img = canvas(32, 32)
    draw = ImageDraw.Draw(img)
    if spec is CHARACTER_SPECS['cat']:
        _draw_cat(draw, frame)
        return img

    step = -1 if frame == 1 else 1 if frame == 3 else 0
    bob = -1 if frame in (1, 3) else 0
    skin = rgba(spec.skin)
    hair = rgba(spec.hair)
    hair_dark = rgba(spec.hair_dark)
    outfit = rgba(spec.outfit)
    outfit_dark = rgba(spec.outfit_dark)
    trim = rgba(spec.trim)
    pants = rgba(spec.pants)
    boots = rgba(spec.boots)

    def ypos(y: int) -> int:
        return y + bob

    # 披风 / 长发先画在后层
    if spec.cape:
        cape = rgba(spec.cape)
        draw.polygon([(9, ypos(16)), (23, ypos(16)), (25, ypos(28)), (16, ypos(25)), (7, ypos(28))], fill=cape, outline=INK)
    if direction == 'up' and (spec.dress or spec.robe):
        rect(draw, 10, ypos(15), 12, 14, outfit_dark)

    # 腿部
    if not spec.robe and not spec.dress:
        left_y = 24 + (1 if step > 0 else 0)
        right_y = 24 + (1 if step < 0 else 0)
        rect(draw, 11, ypos(left_y), 4, 4, pants)
        rect(draw, 18, ypos(right_y), 4, 4, pants)
        rect(draw, 11, ypos(left_y + 4), 4, 2, boots)
        rect(draw, 18, ypos(right_y + 4), 4, 2, boots)
    elif spec.dress:
        draw.polygon([(9, ypos(15)), (23, ypos(15)), (26, ypos(29)), (6, ypos(29))], fill=outfit, outline=INK)
        rect(draw, 12, 27 + bob, 3, 2, boots)
        rect(draw, 18, 27 + bob, 3, 2, boots)
    else:
        rect(draw, 9, ypos(26), 4, 2, boots)
        rect(draw, 19, ypos(26), 4, 2, boots)

    # 手臂
    arm_y = ypos(16)
    rect(draw, 7, arm_y, 3, 7, outfit_dark)
    rect(draw, 22, arm_y, 3, 7, outfit_dark)
    rect(draw, 7, arm_y + 7, 3, 2, skin)
    rect(draw, 22, arm_y + 7, 3, 2, skin)

    # 身体
    if not spec.robe and not spec.dress:
        outline_rect(draw, 9, ypos(15), 14, 9, outfit)
    else:
        outline_rect(draw, 9, ypos(15), 14, 10, outfit)
    rect(draw, 10, ypos(21), 12, 2, trim)
    if spec.apron:
        rect(draw, 11, ypos(18), 10, 8, rgba(spec.apron))
        rect(draw, 15, ypos(17), 2, 2, trim)
    if spec.robe:
        rect(draw, 10, ypos(18), 2, 5, outfit_dark)
        rect(draw, 20, ypos(18), 2, 5, outfit_dark)

    # 头部
    if direction == 'up':
        outline_rect(draw, 10, ypos(5), 12, 10, hair)
        rect(draw, 11, ypos(6), 10, 8, hair)
        rect(draw, 10, ypos(13), 12, 2, hair_dark)
    else:
        outline_rect(draw, 10, ypos(5), 12, 10, skin)
        rect(draw, 10, ypos(5), 12, 4, hair)
        rect(draw, 9, ypos(8), 2, 5, hair)
        rect(draw, 21, ypos(8), 2, 5, hair)
        if direction == 'down':
            px(draw, 13, ypos(11), INK)
            px(draw, 18, ypos(11), INK)
            rect(draw, 15, ypos(14), 2, 1, rgba('#b06a5a'))
        else:
            px(draw, 19, ypos(11), INK)
            rect(draw, 21, ypos(12), 1, 2, skin)
        # 腮红
        px(draw, 11, ypos(12), rgba('#e8a0a0'))
        px(draw, 20, ypos(12), rgba('#e8a0a0'))

    if spec.beard:
        draw.polygon([(11, ypos(12)), (21, ypos(12)), (20, ypos(18)), (16, ypos(20)), (12, ypos(18))], fill=rgba('#e8e2d6'), outline=INK)
    if spec.mustache:
        rect(draw, 13, ypos(13), 6, 2, hair_dark)

    if spec.hood:
        draw.polygon([(8, ypos(14)), (11, ypos(3)), (21, ypos(3)), (24, ypos(14)), (21, ypos(12)), (11, ypos(12))], fill=rgba(spec.outfit_dark), outline=INK)

    if spec.hat == 'mage':
        draw.polygon([(6, ypos(6)), (26, ypos(6)), (16, ypos(-4))], fill=rgba(spec.outfit), outline=INK)
        rect(draw, 4, ypos(5), 24, 3, rgba(spec.outfit_dark))
        rect(draw, 12, ypos(6), 8, 2, trim)
        px(draw, 21, ypos(2), rgba('#e8c14a'))
    elif spec.hat == 'helm':
        outline_rect(draw, 9, ypos(3), 14, 8, rgba('#a7abb4'))
        rect(draw, 10, ypos(4), 12, 3, rgba('#c9cdd5'))
        rect(draw, 11, ypos(7), 10, 2, rgba('#2b2d33'))
        rect(draw, 15, ypos(3), 2, 7, rgba('#8b8f99'))
        rect(draw, 12, ypos(10), 8, 2, rgba('#a7abb4'))

    if spec.ears:
        px(draw, 8, ypos(8), skin)
        px(draw, 23, ypos(8), skin)

    if direction == 'right':
        img = ImageOps.mirror(img)
    return img


def build_character_sheet(char_id: str, output: Path) -> Image.Image:
    spec = CHARACTER_SPECS[char_id]
    sheet = canvas(4 * TILE, 4 * TILE)
    directions = ['down', 'right', 'up', 'left']
    for row, direction in enumerate(directions):
        for col in range(4):
            if direction == 'left':
                frame = ImageOps.mirror(draw_character_frame(spec, 'right', col))
            else:
                frame = draw_character_frame(spec, direction, col)
            sheet.paste(frame, (col * TILE, row * TILE))
    output.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output)
    return sheet


def draw_portrait(spec: CharacterSpec) -> Image.Image:
    img = canvas(64, 64)
    draw = ImageDraw.Draw(img)
    skin = rgba(spec.skin)
    hair = rgba(spec.hair)
    hair_dark = rgba(spec.hair_dark)
    outfit = rgba(spec.outfit)
    outfit_dark = rgba(spec.outfit_dark)
    # 背景圆
    draw.ellipse((3, 3, 61, 61), fill=rgba('#2a2438'), outline=rgba('#c9a24a'), width=1)
    # 肩部
    draw.polygon([(10, 64), (16, 48), (48, 48), (54, 64)], fill=outfit, outline=INK)
    rect(draw, 26, 50, 12, 8, rgba(spec.trim))
    if spec.cape:
        draw.polygon([(8, 64), (13, 50), (20, 52), (14, 64)], fill=rgba(spec.cape), outline=INK)
        draw.polygon([(56, 64), (51, 50), (44, 52), (50, 64)], fill=rgba(spec.cape), outline=INK)
    # 脖子 / 脸
    rect(draw, 27, 44, 10, 8, shade(skin, -18))
    draw.rounded_rectangle((17, 14, 47, 48), radius=11, fill=skin, outline=INK, width=1)
    # 头发
    draw.rounded_rectangle((14, 8, 50, 30), radius=10, fill=hair, outline=INK, width=1)
    rect(draw, 15, 23, 5, 18, hair_dark)
    rect(draw, 44, 23, 5, 18, hair_dark)
    rect(draw, 21, 20, 22, 5, shade(hair, 12))
    # 脸
    px(draw, 25, 32, INK)
    px(draw, 38, 32, INK)
    px(draw, 26, 31, rgba('#f4f7fa'))
    px(draw, 39, 31, rgba('#f4f7fa'))
    rect(draw, 29, 39, 6, 1, rgba('#b06a5a'))
    px(draw, 22, 37, rgba('#e8a0a0'))
    px(draw, 42, 37, rgba('#e8a0a0'))
    # 胡须
    if spec.beard:
        draw.polygon([(20, 38), (44, 38), (42, 56), (32, 62), (22, 56)], fill=rgba('#e8e2d6'), outline=INK)
        rect(draw, 30, 42, 4, 2, rgba('#b06a5a'))
    if spec.mustache:
        rect(draw, 26, 38, 12, 3, hair_dark)
    if spec.hat == 'mage':
        draw.polygon([(10, 18), (54, 18), (32, -2), (32, -2)], fill=outfit, outline=INK)
        rect(draw, 6, 16, 52, 5, outfit_dark)
        rect(draw, 28, 8, 8, 3, rgba('#e8c14a'))
    if spec.hat == 'helm':
        draw.rounded_rectangle((14, 8, 50, 30), radius=9, fill=rgba('#a7abb4'), outline=INK, width=1)
        rect(draw, 18, 24, 28, 5, rgba('#2b2d33'))
        rect(draw, 31, 8, 3, 17, rgba('#8b8f99'))
    if spec.hood:
        draw.polygon([(12, 28), (16, 6), (48, 6), (52, 28), (46, 24), (18, 24)], fill=rgba(spec.outfit_dark), outline=INK)
    if spec.hair == CHARACTER_SPECS['cat'].hair:
        # 猫耳
        draw.polygon([(14, 18), (18, 2), (27, 15)], fill=hair, outline=INK)
        draw.polygon([(50, 18), (46, 2), (37, 15)], fill=hair, outline=INK)
    return img


def build_portrait(char_id: str, output: Path) -> Image.Image:
    portrait = draw_portrait(CHARACTER_SPECS[char_id])
    output.parent.mkdir(parents=True, exist_ok=True)
    portrait.save(output)
    return portrait


def build_battle_character(char_id: str, output: Path) -> Image.Image:
    frame = draw_character_frame(CHARACTER_SPECS[char_id], 'down', 0)
    frame = frame.resize((96, 96), Image.Resampling.NEAREST)
    output.parent.mkdir(parents=True, exist_ok=True)
    frame.save(output)
    return frame


# ---------------------------------------------------------------------------
# Enemies
# ---------------------------------------------------------------------------


def _enemy_canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = canvas(128, 128)
    return img, ImageDraw.Draw(img)


def _eyes(draw: ImageDraw.ImageDraw, cx: int, y: int, spacing: int = 16, color: str = '#f0d06f') -> None:
    rect(draw, cx - spacing - 4, y, 8, 7, rgba(color))
    rect(draw, cx + spacing - 4, y, 8, 7, rgba(color))
    rect(draw, cx - spacing - 1, y + 2, 3, 4, INK)
    rect(draw, cx + spacing - 1, y + 2, 3, 4, INK)


def draw_enemy(enemy_id: str) -> Image.Image:
    img, draw = _enemy_canvas()
    if enemy_id in ('slime', 'blue_slime'):
        body = '#4f9a6a' if enemy_id == 'slime' else '#4f7db8'
        dark = '#2f6a45' if enemy_id == 'slime' else '#2f4f80'
        draw.ellipse((16, 46, 112, 116), fill=rgba(body), outline=INK, width=2)
        draw.ellipse((28, 52, 100, 108), fill=shade(rgba(body), 18), outline=None)
        draw.ellipse((36, 82, 92, 112), fill=rgba(dark), outline=None)
        _eyes(draw, 64, 62, 17)
        rect(draw, 56, 82, 16, 4, rgba('#2b2d33'))
        rect(draw, 62, 90, 4, 2, rgba('#2b2d33'))
        if enemy_id == 'blue_slime':
            draw.polygon([(48, 40), (56, 24), (64, 38), (72, 22), (80, 40)], fill=rgba('#e8c14a'), outline=INK)
    elif enemy_id == 'bat':
        draw.polygon([(4, 44), (34, 56), (42, 34), (52, 60), (64, 52), (76, 60), (86, 34), (94, 56), (124, 44), (98, 86), (78, 74), (64, 96), (50, 74), (30, 86)], fill=rgba('#5b3f8f'), outline=INK)
        draw.ellipse((46, 46, 82, 92), fill=rgba('#3f2a6b'), outline=INK)
        rect(draw, 52, 32, 6, 18, rgba('#3f2a6b'))
        rect(draw, 70, 32, 6, 18, rgba('#3f2a6b'))
        _eyes(draw, 64, 60, 9, '#f06f6f')
        draw.polygon([(56, 82), (60, 92), (64, 82)], fill=rgba('#f4f7fa'), outline=INK)
        draw.polygon([(64, 82), (68, 92), (72, 82)], fill=rgba('#f4f7fa'), outline=INK)
    elif enemy_id == 'wolf':
        draw.ellipse((18, 54, 112, 100), fill=rgba('#6f737d'), outline=INK, width=2)
        draw.ellipse((78, 36, 122, 80), fill=rgba('#7d828c'), outline=INK, width=2)
        draw.polygon([(82, 44), (84, 24), (94, 42)], fill=rgba('#6f737d'), outline=INK)
        draw.polygon([(106, 42), (112, 24), (116, 44)], fill=rgba('#6f737d'), outline=INK)
        draw.polygon([(18, 62), (4, 44), (10, 70)], fill=rgba('#6f737d'), outline=INK)
        _eyes(draw, 100, 54, 9, '#f06f6f')
        draw.polygon([(116, 60), (126, 64), (116, 68)], fill=rgba('#2b2d33'), outline=None)
        for x in (30, 48, 84, 104):
            rect(draw, x, 94, 8, 22, rgba('#5f636b'))
            rect(draw, x, 112, 10, 5, rgba('#3a3b45'))
    elif enemy_id == 'goblin':
        draw.ellipse((46, 34, 82, 66), fill=rgba('#6a8f4a'), outline=INK, width=2)
        draw.rounded_rectangle((42, 62, 86, 96), radius=8, fill=rgba('#8a5c3a'), outline=INK, width=2)
        for x in (48, 70):
            rect(draw, x, 96, 6, 18, rgba('#6a8f4a'))
            rect(draw, x - 2, 110, 10, 5, rgba('#3a2a1e'))
        rect(draw, 34, 70, 10, 24, rgba('#6a8f4a'))
        rect(draw, 84, 70, 10, 24, rgba('#6a8f4a'))
        draw.polygon([(92, 62), (110, 32), (118, 38), (104, 70)], fill=rgba('#7a4f2f'), outline=INK)
        draw.polygon([(28, 68), (12, 58), (20, 78)], fill=rgba('#6a8f4a'), outline=INK)
        _eyes(draw, 64, 46, 9, '#f0d06f')
        rect(draw, 56, 56, 16, 3, rgba('#2b2d33'))
    elif enemy_id == 'mushroom':
        draw.ellipse((26, 20, 102, 70), fill=rgba('#b54a4a'), outline=INK, width=2)
        outline_rect(draw, 46, 64, 36, 48, rgba('#e8dcc0'))
        draw.ellipse((54, 58, 82, 70), fill=rgba('#e8dcc0'), outline=INK)
        for x, y in [(38, 34), (60, 28), (86, 38), (48, 50), (76, 52)]:
            draw.ellipse((x - 5, y - 4, x + 5, y + 4), fill=rgba('#f0d8c8'), outline=None)
        _eyes(draw, 64, 78, 8, '#2b2d33')
        rect(draw, 58, 92, 12, 2, rgba('#2b2d33'))
        for x, y in [(34, 96), (88, 90)]:
            rect(draw, x, y, 4, 10, rgba('#4a8a5a'))
    elif enemy_id == 'spider':
        draw.ellipse((40, 44, 88, 92), fill=rgba('#4a2f5e'), outline=INK, width=2)
        draw.ellipse((50, 28, 78, 56), fill=rgba('#5e3f78'), outline=INK, width=2)
        for side in (-1, 1):
            for i in range(4):
                x = 64 + side * 24
                y = 52 + i * 12
                draw.line((64 + side * 14, 62, x, y), fill=INK, width=3)
                draw.line((x, y, x + side * 18, y + 12), fill=INK, width=3)
        _eyes(draw, 64, 38, 7, '#f06f6f')
        rect(draw, 55, 48, 18, 2, rgba('#2b2d33'))
        draw.ellipse((54, 82, 74, 96), fill=rgba('#8a4fa8'), outline=INK)
    elif enemy_id == 'skeleton':
        draw.ellipse((48, 22, 80, 54), fill=rgba('#e8e2d6'), outline=INK, width=2)
        outline_rect(draw, 54, 44, 20, 46, rgba('#e8e2d6'))
        for y in (52, 62, 72):
            rect(draw, 54, y, 20, 3, rgba('#a8a08e'))
        for x in (40, 72):
            rect(draw, x, 48, 8, 34, rgba('#e8e2d6'))
            rect(draw, x, 80, 8, 6, rgba('#e8e2d6'))
        rect(draw, 52, 90, 8, 22, rgba('#e8e2d6'))
        rect(draw, 68, 90, 8, 22, rgba('#e8e2d6'))
        _eyes(draw, 64, 32, 7, '#4f7db8')
        rect(draw, 56, 44, 16, 3, rgba('#2b2d33'))
        draw.polygon([(82, 58), (112, 26), (118, 32), (88, 66)], fill=rgba('#a7abb4'), outline=INK)
    elif enemy_id == 'golem':
        draw.rounded_rectangle((28, 30, 100, 112), radius=8, fill=rgba('#777b84'), outline=INK, width=2)
        draw.rounded_rectangle((20, 54, 46, 94), radius=6, fill=rgba('#5f636b'), outline=INK, width=2)
        draw.rounded_rectangle((82, 54, 108, 94), radius=6, fill=rgba('#5f636b'), outline=INK, width=2)
        draw.rounded_rectangle((40, 18, 88, 44), radius=8, fill=rgba('#8a8f99'), outline=INK, width=2)
        _eyes(draw, 64, 28, 9, '#f0d06f')
        rect(draw, 40, 72, 48, 6, rgba('#3a3b45'))
        for x, y in [(36, 44), (88, 68), (44, 94), (82, 94)]:
            px(draw, x, y, rgba('#a0a5af'))
        rect(draw, 56, 98, 16, 4, rgba('#f0d06f'))
    elif enemy_id == 'wraith':
        draw.polygon([(64, 12), (96, 44), (104, 96), (88, 84), (78, 104), (64, 88), (50, 104), (40, 84), (24, 96), (32, 44)], fill=rgba('#3b4a78'), outline=INK)
        draw.ellipse((42, 26, 86, 66), fill=rgba('#585f8f'), outline=INK)
        draw.ellipse((48, 20, 80, 56), fill=rgba('#2a2438'), outline=None)
        _eyes(draw, 64, 38, 8, '#7fe0e8')
        draw.ellipse((58, 52, 70, 60), fill=rgba('#1a1624'), outline=None)
        for x, y in [(38, 70), (52, 80), (76, 78), (90, 70)]:
            px(draw, x, y, rgba('#7f8fd0'))
    elif enemy_id == 'imp':
        draw.ellipse((44, 34, 84, 72), fill=rgba('#b54a4a'), outline=INK, width=2)
        draw.rounded_rectangle((40, 68, 88, 106), radius=8, fill=rgba('#8f3030'), outline=INK)
        draw.polygon([(42, 40), (30, 10), (52, 30)], fill=rgba('#8f3030'), outline=INK)
        draw.polygon([(86, 40), (98, 10), (76, 30)], fill=rgba('#8f3030'), outline=INK)
        draw.polygon([(36, 74), (6, 58), (20, 82), (8, 94), (38, 90)], fill=rgba('#5e3f78'), outline=INK)
        draw.polygon([(92, 74), (122, 58), (108, 82), (120, 94), (90, 90)], fill=rgba('#5e3f78'), outline=INK)
        _eyes(draw, 64, 48, 9, '#f0d06f')
        draw.polygon([(54, 62), (60, 70), (64, 62)], fill=rgba('#f4f7fa'), outline=INK)
        draw.polygon([(64, 62), (68, 70), (74, 62)], fill=rgba('#f4f7fa'), outline=INK)
        rect(draw, 44, 104, 12, 10, rgba('#8f3030'))
        rect(draw, 72, 104, 12, 10, rgba('#8f3030'))
    elif enemy_id == 'treant':
        draw.rounded_rectangle((44, 40, 84, 118), radius=10, fill=rgba('#6b452d'), outline=INK, width=2)
        for x, y in [(50, 54), (70, 48), (56, 78), (74, 88), (50, 100)]:
            px(draw, x, y, rgba('#4e3020'))
        draw.ellipse((9, 6, 119, 62), fill=rgba('#2f6a38'), outline=INK, width=2)
        draw.ellipse((20, 10, 78, 52), fill=rgba('#3f8247'), outline=None)
        draw.ellipse((62, 8, 112, 48), fill=rgba('#3f8247'), outline=None)
        draw.line((44, 66, 14, 46), fill=INK, width=8)
        draw.line((84, 66, 114, 44), fill=INK, width=8)
        draw.line((30, 46, 14, 46), fill=rgba('#6b452d'), width=6)
        draw.line((98, 44, 114, 44), fill=rgba('#6b452d'), width=6)
        _eyes(draw, 64, 60, 10, '#f06f6f')
        draw.rectangle((56, 76, 72, 81), fill=rgba('#2b2d33'), outline=INK)
        for x in (52, 70):
            rect(draw, x, 110, 8, 14, rgba('#4e3020'))
    elif enemy_id == 'crystal_golem':
        draw.polygon([(64, 6), (108, 34), (112, 104), (64, 122), (16, 104), (20, 34)], fill=rgba('#6c4fa3'), outline=INK)
        draw.polygon([(64, 16), (96, 40), (98, 94), (64, 108), (30, 94), (32, 40)], fill=rgba('#8465bd'), outline=None)
        draw.polygon([(64, 28), (88, 48), (64, 92), (40, 48)], fill=rgba('#b79be8'), outline=INK)
        draw.polygon([(64, 38), (80, 52), (64, 80), (48, 52)], fill=rgba('#e0d0ff'), outline=None)
        draw.ellipse((56, 16, 72, 32), fill=rgba('#f0d06f'), outline=INK)
        _eyes(draw, 64, 44, 8, '#2a2438')
        for x, y in [(28, 58), (100, 58), (34, 100), (94, 100)]:
            draw.polygon([(x, y - 8), (x + 6, y), (x, y + 8), (x - 6, y)], fill=rgba('#c4a7ff'), outline=INK)
    elif enemy_id == 'shadow_knight':
        draw.rounded_rectangle((36, 26, 92, 106), radius=8, fill=rgba('#2b2d33'), outline=INK, width=2)
        draw.ellipse((44, 14, 84, 50), fill=rgba('#3a3040'), outline=INK)
        rect(draw, 48, 28, 32, 5, rgba('#8f3030'))
        _eyes(draw, 64, 30, 8, '#f06f6f')
        draw.polygon([(32, 48), (8, 34), (20, 62)], fill=rgba('#3a3040'), outline=INK)
        draw.polygon([(96, 48), (120, 34), (108, 62)], fill=rgba('#3a3040'), outline=INK)
        draw.polygon([(92, 54), (122, 10), (126, 16), (98, 66)], fill=rgba('#5f636b'), outline=INK)
        draw.polygon([(30, 60), (56, 62), (52, 112), (34, 112)], fill=rgba('#8f3030'), outline=INK)
    else:
        draw.ellipse((20, 20, 108, 108), fill=rgba('#8a4fa8'), outline=INK, width=2)
        _eyes(draw, 64, 50, 12)
    return img


def build_enemy(enemy_id: str, output: Path) -> Image.Image:
    img = draw_enemy(enemy_id)
    output.parent.mkdir(parents=True, exist_ok=True)
    img.save(output)
    return img


# ---------------------------------------------------------------------------
# Backgrounds
# ---------------------------------------------------------------------------


def _vertical_gradient(size: tuple[int, int], top: str, bottom: str) -> Image.Image:
    width, height = size
    img = Image.new('RGBA', size)
    draw = ImageDraw.Draw(img)
    start = rgba(top)
    end = rgba(bottom)
    for y in range(height):
        t = y / max(1, height - 1)
        color = tuple(int(start[i] + (end[i] - start[i]) * t) for i in range(4))
        draw.line((0, y, width, y), fill=color)
    return img


def build_background(kind: str) -> Image.Image:
    width, height = 960, 540
    if kind == 'plains':
        img = _vertical_gradient((width, height), '#7fb8e0', '#e8d8a8')
        draw = ImageDraw.Draw(img)
        for x, y, r in [(140, 120, 60), (240, 100, 42), (700, 90, 52), (820, 130, 44)]:
            draw.ellipse((x - r, y - r // 2, x + r, y + r // 2), fill=rgba('#f4f7fa'))
        draw.polygon([(0, 300), (180, 180), (360, 300)], fill=rgba('#8aa4a8'), outline=None)
        draw.polygon([(260, 310), (500, 150), (760, 310)], fill=rgba('#7a9498'), outline=None)
        draw.polygon([(620, 310), (820, 190), (960, 300)], fill=rgba('#8aa4a8'), outline=None)
        draw.rectangle((0, 300, width, height), fill=rgba('#5f9e52'))
        draw.rectangle((0, 330, width, height), fill=rgba('#4f8f48'))
        rng = random.Random(201)
        for _ in range(160):
            x, y = rng.randrange(width), rng.randrange(320, height)
            draw.line((x, y, x + 2, y - rng.randrange(3, 9)), fill=rgba('#6faa5e'))
        for x, y, s in [(90, 330, 1.0), (840, 340, 0.8), (760, 370, 0.6)]:
            draw.rectangle((x - 6 * s, y, x + 6 * s, y + 70 * s), fill=rgba('#5d3d28'))
            draw.ellipse((x - 40 * s, y - 60 * s, x + 40 * s, y + 20 * s), fill=rgba('#2f6a38'))
        draw.rectangle((0, 470, width, height), fill=rgba('#3f7a3e'))
    elif kind == 'forest':
        img = _vertical_gradient((width, height), '#2f4f42', '#17261f')
        draw = ImageDraw.Draw(img)
        rng = random.Random(211)
        for i in range(18):
            x = rng.randrange(0, width)
            w = rng.randrange(18, 46)
            draw.rectangle((x, 0, x + w, height), fill=rgba('#1c2f25'))
            draw.ellipse((x - 90, -60, x + w + 90, 180), fill=rgba('#254734'))
        for x, y in [(180, 0), (520, 0), (780, 0)]:
            draw.polygon([(x - 60, 0), (x + 20, height), (x + 100, height)], fill=rgba('#5f8f6a'))
        draw.rectangle((0, 430, width, height), fill=rgba('#2b3f2a'))
        rng = random.Random(212)
        for _ in range(120):
            x, y = rng.randrange(width), rng.randrange(420, height)
            draw.line((x, y, x + rng.randrange(-3, 4), y - rng.randrange(4, 14)), fill=rgba('#3f6a3f'))
        for x, y in [(110, 470), (300, 500), (650, 460), (850, 495)]:
            draw.ellipse((x - 8, y - 8, x + 8, y + 8), fill=rgba('#7f8fd0'))
            draw.ellipse((x - 3, y - 3, x + 3, y + 3), fill=rgba('#c4d0ff'))
    elif kind == 'cave':
        img = _vertical_gradient((width, height), '#242033', '#120f1a')
        draw = ImageDraw.Draw(img)
        rng = random.Random(221)
        for i in range(16):
            x = rng.randrange(0, width)
            w = rng.randrange(30, 110)
            draw.polygon([(x, 0), (x + w, 0), (x + w - 20, rng.randrange(100, 300)), (x + 20, rng.randrange(80, 260))], fill=rgba('#312b47'))
        for x, y, s in [(150, 420, 1.0), (800, 430, 1.2), (560, 470, 0.7), (300, 460, 0.5)]:
            draw.polygon([(x, y - 90 * s), (x + 40 * s, y), (x, y + 20 * s), (x - 40 * s, y)], fill=rgba('#6c4fa3'), outline=rgba('#c4a7ff'))
            draw.polygon([(x, y - 60 * s), (x + 18 * s, y - 8 * s), (x, y + 4 * s), (x - 18 * s, y - 8 * s)], fill=rgba('#b79be8'), outline=None)
        draw.rectangle((0, 470, width, height), fill=rgba('#1e1a2b'))
        rng = random.Random(222)
        for _ in range(70):
            x, y = rng.randrange(width), rng.randrange(430, height)
            draw.line((x, y, x + rng.randrange(-5, 6), y + rng.randrange(2, 8)), fill=rgba('#3a3450'))
    else:
        raise ValueError(f'未知战斗背景：{kind}')
    return img


def build_title_background() -> Image.Image:
    width, height = 960, 540
    img = _vertical_gradient((width, height), '#0d1230', '#3a2c5a')
    draw = ImageDraw.Draw(img)
    rng = random.Random(301)
    for _ in range(150):
        x, y = rng.randrange(width), rng.randrange(0, 330)
        size = rng.choice([1, 1, 1, 2])
        color = rng.choice(['#f4f7fa', '#b7c8f0', '#f5e6a8'])
        rect(draw, x, y, size, size, rgba(color))
    # 月亮
    draw.ellipse((650, 60, 850, 260), fill=rgba('#f5e6a8'), outline=rgba('#e0d0ff'), width=2)
    draw.ellipse((690, 80, 810, 220), fill=rgba('#f4f2d8'), outline=None)
    draw.ellipse((720, 100, 780, 160), fill=rgba('#e8e2c0'), outline=None)
    # 云
    for x, y, s in [(100, 150, 1.2), (380, 90, 0.8), (760, 300, 0.6)]:
        draw.ellipse((x, y, x + 180 * s, y + 40 * s), fill=rgba('#2a2450'))
    # 远山与森林
    draw.polygon([(0, 380), (180, 250), (360, 380)], fill=rgba('#1a1636'))
    draw.polygon([(240, 390), (500, 220), (760, 390)], fill=rgba('#14112b'))
    draw.polygon([(620, 390), (820, 270), (960, 380)], fill=rgba('#1a1636'))
    # 城堡剪影
    draw.rectangle((420, 300, 540, 420), fill=rgba('#0d0b1c'))
    for x, h in [(400, 40), (440, 60), (470, 40), (500, 60), (530, 40), (560, 52)]:
        draw.rectangle((x, 310 - h, x + 18, 320), fill=rgba('#0d0b1c'))
        draw.polygon([(x - 4, 310 - h), (x + 22, 310 - h), (x + 9, 310 - h - 22)], fill=rgba('#0d0b1c'))
    draw.rectangle((460, 340, 500, 420), fill=rgba('#2a2450'))
    # 森林
    rng = random.Random(302)
    for x in range(0, 960, 34):
        top = 360 - rng.randrange(0, 70)
        draw.polygon([(x - 26, 440), (x, top), (x + 26, 440)], fill=rgba('#080a14'))
    draw.rectangle((0, 410, width, height), fill=rgba('#080a14'))
    # 雾与光
    for y in range(400, 540, 10):
        draw.rectangle((0, y, width, y + 4), fill=(120, 140, 220, 14))
    draw.ellipse((690, 60, 810, 180), fill=(245, 230, 168, 28))
    return img



def build_fishing_background() -> Image.Image:
    """钓鱼小游戏夜景背景：月夜湖面、远山与木栈桥。"""
    width, height = 960, 540
    img = _vertical_gradient((width, height), '#0c1430', '#24325c')
    draw = ImageDraw.Draw(img)
    rng = random.Random(401)
    for _ in range(170):
        x, y = rng.randrange(width), rng.randrange(0, 290)
        size = rng.choice([1, 1, 1, 2])
        color = rng.choice(['#f4f7fa', '#b7c8f0', '#f5e6a8'])
        rect(draw, x, y, size, size, rgba(color))
    # 月亮与月晕
    draw.ellipse((690, 50, 850, 210), fill=(245, 230, 168, 30))
    draw.ellipse((720, 78, 820, 178), fill=rgba('#f5e6a8'), outline=rgba('#e0d0ff'), width=2)
    draw.ellipse((742, 92, 798, 148), fill=rgba('#f8f4dc'), outline=None)
    draw.ellipse((760, 104, 782, 126), fill=rgba('#e8e2c0'), outline=None)
    # 远山
    draw.polygon([(0, 300), (160, 190), (330, 300)], fill=rgba('#131a36'))
    draw.polygon([(240, 310), (470, 150), (710, 310)], fill=rgba('#0f1530'))
    draw.polygon([(600, 310), (800, 210), (960, 300)], fill=rgba('#131a36'))
    # 岸边树影
    for x, s in [(40, 1.0), (120, 0.7), (860, 0.9), (930, 0.6)]:
        rect(draw, int(x - 5 * s), 250, int(10 * s), 90, rgba('#0b1024'))
        draw.ellipse((x - 42 * s, 200, x + 42 * s, 285), fill=rgba('#0e1a2a'))
    # 湖面
    draw.rectangle((0, 300, width, height), fill=rgba('#16284a'))
    for y in range(310, height, 18):
        draw.rectangle((0, y, width, y + 6), fill=(30, 52, 92, 120))
    # 月光倒影
    rng = random.Random(402)
    for _ in range(120):
        y = rng.randrange(310, height - 10)
        x = 770 - int((y - 300) * 0.35) + rng.randrange(-70, 70)
        w = rng.randrange(12, 44)
        draw.rectangle((x, y, x + w, y + 2), fill=rgba('#f5e6a8'))
    # 近岸与芦苇
    draw.polygon([(0, 380), (210, 360), (330, 400), (0, 470)], fill=rgba('#1d2b2a'))
    draw.polygon([(960, 390), (760, 370), (640, 420), (960, 500)], fill=rgba('#1d2b2a'))
    for x in range(20, 280, 26):
        draw.line((x, 400, x + rng.randrange(-6, 7), 340), fill=rgba('#2f4a3a'), width=2)
    # 木栈桥
    draw.polygon([(300, 540), (390, 540), (530, 400), (470, 390)], fill=rgba('#4a3428'))
    for i in range(6):
        t = i / 6
        x1 = 390 - t * 80
        x2 = 470 + t * 60
        y = 540 - t * 150
        draw.line((x1, y, x2, y - 6), fill=rgba('#2b1e18'), width=3)
    for x in (360, 430):
        draw.rectangle((x, 470, x + 8, 528), fill=rgba('#2b1e18'))
    return img


def build_fishing_spot_sheet(output: Path) -> None:
    """生成地图上的垂钓点精灵：128x128 行走图布局，仅首帧绘制钓竿与浮漂。"""
    sheet = canvas(128, 128)
    frame = canvas(32, 32)
    draw = ImageDraw.Draw(frame)
    # 木栈桥一角
    rect(draw, 4, 24, 24, 5, rgba('#7a4f2f'))
    rect(draw, 6, 27, 20, 2, rgba('#4a3020'))
    rect(draw, 8, 28, 3, 4, rgba('#4a3020'))
    rect(draw, 21, 28, 3, 4, rgba('#4a3020'))
    # 钓竿
    draw.line((10, 24, 25, 6), fill=rgba('#d8c08a'), width=2)
    draw.line((25, 6, 28, 14), fill=rgba('#d8c08a'), width=1)
    # 鱼线与红白浮漂
    draw.line((28, 14, 27, 23), fill=rgba('#c8d2e0'), width=1)
    draw.ellipse((24, 21, 29, 27), fill=rgba('#f4f7fa'), outline=INK)
    rect(draw, 25, 22, 4, 2, rgba('#c74a4a'))
    # 水桶
    rect(draw, 15, 17, 6, 7, rgba('#6c7a8a'))
    rect(draw, 15, 17, 6, 2, rgba('#9fb0c0'))
    sheet.alpha_composite(frame, (0, 0))
    output.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output)


# ---------------------------------------------------------------------------
# UI icons
# ---------------------------------------------------------------------------


def _icon_canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = canvas(32, 32)
    return img, ImageDraw.Draw(img)


def draw_icon(name: str) -> Image.Image:
    img, draw = _icon_canvas()
    if name in ('herb', 'forest-herb'):
        rect(draw, 15, 16, 2, 12, rgba('#4a8a5a'))
        for x, y, direction in [(14, 13, -1), (18, 13, 1), (14, 8, -1), (18, 8, 1)]:
            box = (x - 6, y - 4, x, y + 5) if direction < 0 else (x, y - 4, x + 6, y + 5)
            draw.ellipse(box, fill=rgba('#6fbf6a'), outline=rgba('#2f6a38'))
        return img
    if name in ('potion', 'ether', 'elixir', 'antidote'):
        liquid = {
            'potion': '#c74a4a',
            'ether': '#4f7db8',
            'elixir': '#c9a24a',
            'antidote': '#6fbf6a',
        }[name]
        outline_rect(draw, 11, 10, 10, 18, rgba('#d8e4ef'))
        rect(draw, 12, 18, 8, 9, rgba(liquid))
        rect(draw, 13, 12, 6, 3, rgba('#f4f7fa'))
        rect(draw, 13, 6, 6, 4, rgba('#8b5c3a'))
        px(draw, 14, 20, rgba('#f4f7fa'))
        return img
    if name == 'phoenix':
        draw.polygon([(16, 4), (24, 12), (20, 14), (28, 22), (16, 18), (4, 22), (12, 14), (8, 12)], fill=rgba('#e88932'), outline=rgba('#8f3030'))
        rect(draw, 14, 24, 4, 6, rgba('#e8c14a'))
        return img
    if name == 'bomb':
        draw.ellipse((7, 12, 25, 28), fill=rgba('#3a3040'), outline=INK)
        rect(draw, 15, 6, 3, 6, rgba('#6b452d'))
        draw.polygon([(18, 6), (24, 2), (22, 8)], fill=rgba('#e88932'), outline=rgba('#8f3030'))
        px(draw, 12, 17, rgba('#8b8f99'))
        return img
    if name in ('wooden-sword', 'iron-sword', 'silver-sword', 'flame-blade', 'knight-lance', 'holy-lance'):
        blade = {
            'wooden-sword': '#a9744f',
            'iron-sword': '#a7abb4',
            'silver-sword': '#e8ecf2',
            'flame-blade': '#e88932',
            'knight-lance': '#8a8f9a',
            'holy-lance': '#f5e6a8',
        }[name]
        draw.polygon([(8, 26), (22, 6), (26, 10), (12, 28)], fill=rgba(blade), outline=INK)
        draw.polygon([(7, 24), (11, 28), (7, 30)], fill=rgba('#6b452d'), outline=INK)
        rect(draw, 10, 22, 10, 3, rgba('#c9a24a'))
        if name == 'flame-blade':
            px(draw, 22, 8, rgba('#f5d06f'))
        return img
    if name in ('oak-staff', 'moon-staff', 'crystal-staff'):
        orb = {'oak-staff': '#6fbf6a', 'moon-staff': '#b79be8', 'crystal-staff': '#c4a7ff'}[name]
        rect(draw, 15, 8, 3, 22, rgba('#7a4f2f'))
        draw.ellipse((10, 2, 22, 14), fill=rgba(orb), outline=INK)
        px(draw, 14, 6, rgba('#f4f7fa'))
        return img
    if name in ('cloth-robe', 'leather-armor', 'iron-armor', 'mage-robe', 'moon-robe', 'knight-plate'):
        color = {
            'cloth-robe': '#c9b48a',
            'leather-armor': '#9a6c3f',
            'iron-armor': '#8a8f9a',
            'mage-robe': '#6c4fa3',
            'moon-robe': '#8465bd',
            'knight-plate': '#a7abb4',
        }[name]
        draw.polygon([(8, 10), (12, 6), (20, 6), (24, 10), (28, 28), (22, 28), (22, 18), (10, 18), (10, 28), (4, 28)], fill=rgba(color), outline=INK)
        rect(draw, 13, 16, 6, 2, rgba('#c9a24a'))
        return img
    if name in ('power-ring', 'guard-ring'):
        color = '#e88932' if name == 'power-ring' else '#4f7db8'
        draw.ellipse((8, 10, 24, 26), outline=rgba('#c9a24a'), width=4)
        draw.polygon([(16, 4), (20, 10), (12, 10)], fill=rgba(color), outline=INK)
        return img
    if name in ('speed-boots',):
        draw.polygon([(8, 20), (18, 20), (20, 26), (26, 26), (26, 30), (6, 30), (6, 24)], fill=rgba('#8b5c3a'), outline=INK)
        rect(draw, 9, 22, 8, 2, rgba('#c9a24a'))
        return img
    if name in ('mana-amulet', 'life-amulet', 'lucky-charm'):
        color = {'mana-amulet': '#4f7db8', 'life-amulet': '#c74a4a', 'lucky-charm': '#4a8a5a'}[name]
        draw.arc((8, 4, 24, 20), 0, 180, fill=rgba('#c9a24a'), width=2)
        draw.polygon([(16, 14), (23, 21), (16, 30), (9, 21)], fill=rgba(color), outline=INK)
        px(draw, 14, 19, rgba('#f4f7fa'))
        return img
    if name in ('moon-crystal', 'crystal-shard'):
        color = '#b79be8' if name == 'moon-crystal' else '#7f8fd0'
        draw.polygon([(16, 2), (26, 12), (16, 30), (6, 12)], fill=rgba(color), outline=INK)
        draw.polygon([(16, 6), (21, 12), (16, 24), (11, 12)], fill=rgba('#e0d0ff'), outline=None)
        return img
    if name == 'ancient-key':
        draw.ellipse((7, 8, 19, 20), outline=rgba('#c9a24a'), width=3)
        rect(draw, 17, 13, 12, 3, rgba('#c9a24a'))
        rect(draw, 25, 16, 3, 4, rgba('#c9a24a'))
        rect(draw, 21, 16, 3, 3, rgba('#c9a24a'))
        return img
    if name == 'cat-bell':
        draw.ellipse((7, 7, 25, 25), fill=rgba('#e8c14a'), outline=INK)
        rect(draw, 15, 12, 2, 8, rgba('#8f5337'))
        px(draw, 13, 18, rgba('#8f5337'))
        return img
    if name == 'iron-ore':
        draw.polygon([(6, 24), (10, 10), (22, 8), (28, 20), (22, 28)], fill=rgba('#777b84'), outline=INK)
        for x, y in [(13, 14), (20, 12), (18, 22)]:
            draw.ellipse((x - 3, y - 3, x + 3, y + 3), fill=rgba('#e88932'), outline=None)
        return img
    if name == 'wolf-pelt':
        draw.polygon([(6, 22), (10, 8), (16, 12), (22, 8), (26, 22), (16, 28)], fill=rgba('#8a8f99'), outline=INK)
        for x, y in [(12, 16), (20, 16), (16, 22)]:
            px(draw, x, y, rgba('#5f636b'))
        return img
    if name == 'silver-coin':
        draw.ellipse((6, 6, 26, 26), fill=rgba('#c9cdd5'), outline=INK)
        draw.ellipse((10, 10, 22, 22), fill=rgba('#e8ecf2'), outline=None)
        rect(draw, 15, 11, 2, 10, rgba('#8a8f9a'))
        px(draw, 13, 14, rgba('#8a8f9a'))
        return img
    if name == 'physical':
        draw.polygon([(6, 26), (22, 6), (26, 10), (10, 28)], fill=rgba('#c9cdd5'), outline=INK)
        rect(draw, 7, 22, 8, 3, rgba('#8f5337'))
        return img
    if name == 'fire':
        draw.polygon([(16, 2), (24, 14), (21, 14), (28, 26), (16, 22), (4, 26), (11, 14), (8, 14)], fill=rgba('#e88932'), outline=rgba('#8f3030'))
        draw.polygon([(16, 10), (20, 18), (16, 24), (12, 18)], fill=rgba('#f5d06f'), outline=None)
        return img
    if name == 'ice':
        for angle in range(0, 360, 60):
            rad = math.radians(angle)
            draw.line((16, 16, 16 + int(12 * math.cos(rad)), 16 + int(12 * math.sin(rad))), fill=rgba('#8fd0e8'), width=2)
        draw.ellipse((12, 12, 20, 20), fill=rgba('#e8f4ff'), outline=rgba('#4f7db8'))
        return img
    if name == 'thunder':
        draw.polygon([(18, 2), (8, 18), (15, 18), (12, 30), (24, 12), (17, 12)], fill=rgba('#f5d06f'), outline=rgba('#8f6a20'))
        return img
    if name == 'weather-clear':
        draw.ellipse((8, 8, 24, 24), fill=rgba('#f5d06f'), outline=rgba('#c9a24a'))
        for angle in range(0, 360, 45):
            rad = math.radians(angle)
            draw.line((16, 16, 16 + int(13 * math.cos(rad)), 16 + int(13 * math.sin(rad))), fill=rgba('#f5e6a8'), width=2)
        return img
    if name in ('weather-rain', 'weather-storm', 'weather-fog'):
        draw.ellipse((5, 8, 21, 20), fill=rgba('#aeb8c8'), outline=rgba('#5f6b7d'))
        draw.ellipse((12, 4, 26, 18), fill=rgba('#c8d2e0'), outline=rgba('#5f6b7d'))
        if name == 'weather-fog':
            for y in (20, 24, 28):
                draw.line((5, y, 27, y), fill=rgba('#bfc9d8'), width=2)
        elif name == 'weather-storm':
            draw.polygon([(17, 16), (11, 25), (15, 25), (13, 31), (22, 21), (17, 21)], fill=rgba('#f5d06f'), outline=rgba('#8f6a20'))
        else:
            for x in (9, 15, 21):
                draw.line((x, 21, x - 2, 28), fill=rgba('#8fc4ef'), width=2)
        return img
    if name == 'weather-snow':
        for angle in range(0, 360, 60):
            rad = math.radians(angle)
            draw.line((16, 16, 16 + int(12 * math.cos(rad)), 16 + int(12 * math.sin(rad))), fill=rgba('#d8ecff'), width=2)
            px(draw, 16 + int(8 * math.cos(rad)), 16 + int(8 * math.sin(rad)), rgba('#f4f7fa'))
        draw.ellipse((13, 13, 19, 19), fill=rgba('#e8f4ff'), outline=rgba('#8fc4ef'))
        return img
    if name == 'holy':
        rect(draw, 14, 4, 4, 24, rgba('#f5e6a8'))
        rect(draw, 6, 12, 20, 4, rgba('#f5e6a8'))
        draw.ellipse((10, 8, 22, 20), outline=rgba('#f4f7fa'), width=2)
        return img
    if name == 'dark':
        draw.ellipse((6, 6, 26, 26), fill=rgba('#3a2a55'), outline=INK)
        draw.ellipse((13, 12, 25, 24), fill=rgba('#1a1624'), outline=None)
        px(draw, 11, 11, rgba('#b79be8'))
        return img
    if name == 'heal':
        rect(draw, 13, 5, 6, 22, rgba('#6fbf6a'))
        rect(draw, 5, 13, 22, 6, rgba('#6fbf6a'))
        rect(draw, 14, 7, 4, 18, rgba('#a8e0a0'))
        return img
    if name == 'buff':
        draw.polygon([(16, 4), (28, 18), (21, 18), (21, 28), (11, 28), (11, 18), (4, 18)], fill=rgba('#f5d06f'), outline=rgba('#8f6a20'))
        return img
    if name == 'quest':
        draw.rounded_rectangle((6, 4, 26, 28), radius=3, fill=rgba('#e8dcc0'), outline=INK)
        for y in (9, 15, 21):
            rect(draw, 10, y, 12, 2, rgba('#8a6a4a'))
        return img
    if name == 'save':
        draw.rounded_rectangle((5, 5, 27, 27), radius=3, fill=rgba('#4f7db8'), outline=INK)
        rect(draw, 10, 6, 12, 8, rgba('#d8e4ef'))
        rect(draw, 9, 18, 14, 9, rgba('#e8ecf2'))
        return img
    if name in ('fish-minnow', 'fish-trout', 'fish-carp', 'fish-moon', 'fish-koi'):
        body_color = {
            'fish-minnow': '#a9c8d8',
            'fish-trout': '#7fa8c8',
            'fish-carp': '#e8b04a',
            'fish-moon': '#7f8fd0',
            'fish-koi': '#e88932',
        }[name]
        accent = {
            'fish-minnow': '#e8f4ff',
            'fish-trout': '#c94f6a',
            'fish-carp': '#f5d06f',
            'fish-moon': '#c4a7ff',
            'fish-koi': '#f5e6a8',
        }[name]
        # 鱼身与尾鳍
        draw.ellipse((8, 11, 25, 22), fill=rgba(body_color), outline=INK)
        draw.polygon([(8, 16), (2, 9), (3, 23)], fill=rgba(body_color), outline=INK)
        draw.polygon([(14, 11), (17, 6), (20, 11)], fill=rgba(body_color), outline=INK)
        draw.polygon([(17, 22), (20, 26), (22, 22)], fill=rgba(body_color), outline=INK)
        # 鱼眼与鳞片高光
        draw.ellipse((21, 14, 24, 17), fill=rgba('#f4f7fa'), outline=INK)
        px(draw, 22, 15, rgba('#1a1624'))
        draw.arc((11, 12, 19, 20), 250, 70, fill=rgba(accent), width=2)
        if name == 'fish-trout':
            draw.line((11, 16, 22, 16), fill=rgba(accent), width=2)
        elif name == 'fish-carp':
            for x, y in [(12, 14), (16, 18), (20, 14)]:
                px(draw, x, y, rgba(accent))
        elif name == 'fish-moon':
            draw.ellipse((14, 14, 18, 18), fill=rgba(accent), outline=None)
        elif name == 'fish-koi':
            px(draw, 13, 14, rgba(accent))
            px(draw, 18, 18, rgba(accent))
            px(draw, 21, 13, rgba(accent))
        else:
            px(draw, 15, 15, rgba(accent))
        return img
    # 默认：彩色宝珠
    draw.ellipse((6, 6, 26, 26), fill=rgba('#8465bd'), outline=INK)
    px(draw, 12, 12, rgba('#f4f7fa'))
    return img


def build_icons(output_dir: Path, names: list[str]) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    for name in names:
        draw_icon(name).save(output_dir / f'{name}.png')
