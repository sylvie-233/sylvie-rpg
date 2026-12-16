"""生成世界交互对象图集（waystone / herb / ore / crate / mushroom / lake_flower / secret）。

运行：python scripts/generate-world-objects.py
输出：rpg-monorepo/contents/moonlit/game/assets/atlases/world-objects.png 与 .json
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "rpg-monorepo/contents/moonlit/game/assets/atlases"
OUT.mkdir(parents=True, exist_ok=True)

FRAME = 32
OBJECTS = [
    ("waystone", "#7fd6ff", "#3b7fa8"),
    ("herb", "#6fd36f", "#2f7a45"),
    ("ore", "#b8c4d4", "#5a6b82"),
    ("crate", "#c99458", "#7a5228"),
    ("mushroom", "#e58aa8", "#8a3d58"),
    ("lake_flower", "#ffd166", "#4f9d69"),
    ("secret", "#d7b4ff", "#6d4b9b"),
]


def draw_object(kind: str, accent: str, dark: str) -> Image.Image:
    im = Image.new("RGBA", (FRAME, FRAME), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if kind == "waystone":
        d.ellipse((12, 20, 28, 30), fill=(20, 30, 45, 120))
        d.polygon([(16, 4), (24, 10), (25, 24), (16, 28), (8, 23), (9, 10)], fill=accent, outline=dark)
        d.line([(16, 7), (16, 24)], fill=(240, 252, 255, 220), width=2)
        d.line([(12, 14), (20, 14)], fill=dark, width=1)
    elif kind == "herb":
        d.rectangle((14, 20, 18, 29), fill=dark)
        d.ellipse((7, 12, 16, 22), fill=accent, outline=dark)
        d.ellipse((16, 10, 25, 21), fill="#8be08b", outline=dark)
        d.ellipse((11, 6, 21, 16), fill=accent, outline=dark)
    elif kind == "ore":
        d.polygon([(5, 27), (7, 15), (14, 9), (23, 12), (28, 22), (24, 28)], fill=dark)
        d.polygon([(8, 22), (11, 14), (17, 12), (20, 20), (16, 26)], fill=accent, outline="#e6f0ff")
        d.polygon([(12, 23), (15, 15), (18, 23)], fill="#7ea6ff")
    elif kind == "crate":
        d.rectangle((5, 11, 27, 28), fill=accent, outline=dark)
        d.line([(5, 17), (27, 17)], fill=dark, width=2)
        d.line([(10, 11), (10, 28)], fill=dark, width=2)
        d.line([(22, 11), (22, 28)], fill=dark, width=2)
        d.rectangle((4, 8, 28, 12), fill="#b07b45", outline=dark)
    elif kind == "mushroom":
        d.rectangle((14, 18, 19, 28), fill="#f1e4d0", outline=dark)
        d.pieslice((5, 5, 27, 25), 180, 360, fill=accent, outline=dark)
        d.ellipse((10, 12, 14, 16), fill="#fff5f8")
        d.ellipse((18, 10, 22, 14), fill="#fff5f8")
    elif kind == "lake_flower":
        d.line([(16, 18), (16, 29)], fill="#3f8a5a", width=2)
        d.ellipse((7, 16, 17, 23), fill="#5fb57a", outline="#2f6d48")
        d.ellipse((15, 17, 25, 24), fill="#5fb57a", outline="#2f6d48")
        d.ellipse((11, 4, 21, 14), fill=accent, outline="#b8862f")
        d.ellipse((14, 7, 18, 11), fill="#fff2b0")
    else:
        d.rectangle((5, 6, 27, 28), fill=(40, 32, 58, 200), outline=dark)
        d.line([(10, 10), (20, 24)], fill=accent, width=2)
        d.line([(21, 11), (12, 25)], fill=accent, width=2)
        d.ellipse((13, 12, 19, 18), fill="#fff2ff", outline=dark)
        d.ellipse((7, 23, 13, 29), fill=accent)
    return im


sheet = Image.new("RGBA", (FRAME * len(OBJECTS), FRAME), (0, 0, 0, 0))
frames = {}
for index, (kind, accent, dark) in enumerate(OBJECTS):
    sheet.paste(draw_object(kind, accent, dark), (index * FRAME, 0))
    frames[kind] = {
        "frame": {"x": index * FRAME, "y": 0, "w": FRAME, "h": FRAME},
        "rotated": False,
        "trimmed": False,
        "spriteSourceSize": {"x": 0, "y": 0, "w": FRAME, "h": FRAME},
        "sourceSize": {"w": FRAME, "h": FRAME},
    }

sheet.save(OUT / "world-objects.png")
import json
(OUT / "world-objects.json").write_text(
    json.dumps(
        {
            "frames": frames,
            "animations": {},
            "animationSettings": {},
            "meta": {
                "app": "Sylvie World Objects",
                "version": "1.0",
                "image": "world-objects.png",
                "format": "RGBA8888",
                "size": {"w": FRAME * len(OBJECTS), "h": FRAME},
                "scale": "1",
            },
        },
        ensure_ascii=False,
        indent=2,
    )
    + "\n",
    encoding="utf-8",
)
print(f"generated {len(OBJECTS)} world object frames")
