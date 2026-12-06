"""生成《月影物语》桌面应用图标（PNG / ICO）。

用法（仓根目录）：
    python scripts/generate-icons.py

输出：rpg-monorepo/apps/desktop/assets/icon.png、icon-256.png、icon.ico
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'rpg-monorepo' / 'apps' / 'desktop' / 'assets'

SIZE = 512


def rgba(hex_value: str) -> tuple[int, int, int, int]:
    value = hex_value.lstrip('#')
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16), 255)


def build_icon() -> Image.Image:
    img = Image.new('RGBA', (SIZE, SIZE), rgba('#0d1230'))
    draw = ImageDraw.Draw(img)

    # 夜空渐变
    top = rgba('#0b0f28')
    bottom = rgba('#3a2c5a')
    for y in range(SIZE):
        t = y / (SIZE - 1)
        color = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(4))
        draw.line((0, y, SIZE, y), fill=color)

    # 星星
    stars = [
        (86, 96, 3, '#f4f7fa'),
        (150, 64, 2, '#b7c8f0'),
        (390, 70, 2, '#f5e6a8'),
        (430, 150, 3, '#f4f7fa'),
        (70, 220, 2, '#b7c8f0'),
        (330, 116, 1, '#f4f7fa'),
        (460, 260, 1, '#f5e6a8'),
        (120, 340, 2, '#b7c8f0'),
    ]
    for x, y, size, color in stars:
        draw.ellipse((x - size, y - size, x + size, y + size), fill=rgba(color))

    # 月晕
    glow = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse((250, 34, 486, 270), fill=(245, 230, 168, 70))
    glow = glow.filter(ImageFilter.GaussianBlur(32))
    img.alpha_composite(glow)

    # 月亮 + 月牙
    draw = ImageDraw.Draw(img)
    draw.ellipse((268, 52, 468, 252), fill=rgba('#f5e6a8'))
    draw.ellipse((318, 42, 500, 224), fill=rgba('#171a3a'))
    draw.ellipse((300, 92, 344, 136), fill=rgba('#efe2b8'))

    # 水晶
    crystal = [(256, 208), (332, 292), (300, 424), (256, 472), (212, 424), (180, 292)]
    draw.polygon(crystal, fill=rgba('#6c4fa3'), outline=rgba('#d8c8ff'))
    draw.polygon([(256, 224), (308, 292), (256, 406), (204, 292)], fill=rgba('#b79be8'))
    draw.polygon([(256, 242), (292, 296), (256, 390), (220, 296)], fill=rgba('#e0d0ff'))

    # 水面
    for i in range(8):
        y = 430 + i * 7
        width = 170 - i * 12
        draw.arc((256 - width, y - 12, 256 + width, y + 12), 200, 340, fill=(183, 155, 232, 90), width=3)

    # 外框
    draw.rounded_rectangle((18, 18, SIZE - 18, SIZE - 18), radius=96, outline=rgba('#c9a24a'), width=6)
    draw.rounded_rectangle((30, 30, SIZE - 30, SIZE - 30), radius=84, outline=(245, 230, 168, 90), width=2)

    # 四角小装饰
    for angle in (45, 135, 225, 315):
        rad = math.radians(angle)
        cx = 256 + int(212 * math.cos(rad))
        cy = 256 + int(212 * math.sin(rad))
        draw.polygon(
            [(cx, cy - 10), (cx + 10, cy), (cx, cy + 10), (cx - 10, cy)],
            fill=rgba('#c9a24a'),
        )

    return img


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    icon = build_icon()
    icon.save(OUTPUT / 'icon.png')
    icon.resize((256, 256), Image.Resampling.LANCZOS).save(OUTPUT / 'icon-256.png')
    icon.save(
        OUTPUT / 'icon.ico',
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print(f'应用图标已生成 -> {OUTPUT}')


if __name__ == '__main__':
    main()
