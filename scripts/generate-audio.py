#!/usr/bin/env python3
"""生成《月影物语》的程序化外部音效 WAV。

默认只生成缺失文件；--force 覆盖。输出目录：
  rpg-monorepo/contents/moonlit/game/assets/audio/sfx

这些音效用于替代部分 WebAudio 程序化音效；文件缺失时游戏仍会回退到合成。
"""

from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

SR = 22050
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "rpg-monorepo/contents/moonlit/game/assets/audio/sfx"


def envelope(index: int, total: int, attack: float = 0.01, release: float = 0.25) -> float:
    attack_samples = max(1, int(total * attack))
    release_samples = max(1, int(total * release))
    if index < attack_samples:
        return index / attack_samples
    if index > total - release_samples:
        return (total - index) / release_samples
    return 1.0


def tone(freq: float, duration: float, volume: float = 0.3, kind: str = "sine") -> list[float]:
    total = int(SR * duration)
    samples: list[float] = []
    for index in range(total):
        phase = 2 * math.pi * freq * index / SR
        if kind == "square":
            value = 1.0 if math.sin(phase) >= 0 else -1.0
        elif kind == "triangle":
            value = 2 / math.pi * math.asin(math.sin(phase))
        else:
            value = math.sin(phase)
        samples.append(value * volume * envelope(index, total))
    return samples


def noise(duration: float, volume: float = 0.2, decay: float = 1.0) -> list[float]:
    total = int(SR * duration)
    rng = random.Random(1337)
    return [
        rng.uniform(-1.0, 1.0) * volume * ((total - index) / total) ** decay
        for index in range(total)
    ]


def mix(*tracks: list[float]) -> list[float]:
    length = max((len(track) for track in tracks), default=0)
    result = [0.0] * length
    for track in tracks:
        for index, value in enumerate(track):
            result[index] += value
    return result


def sequence(notes: list[tuple[float, float, float]], kind: str = "sine") -> list[float]:
    samples: list[float] = []
    for freq, duration, volume in notes:
        samples.extend(tone(freq, duration, volume, kind))
    return samples


def write_wav(name: str, samples: list[float], force: bool) -> bool:
    target = OUT / f"{name}.wav"
    if target.exists() and not force:
        return False
    OUT.mkdir(parents=True, exist_ok=True)
    frames = b"".join(
        struct.pack("<h", int(max(-1.0, min(1.0, value)) * 32767)) for value in samples
    )
    with wave.open(str(target), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(SR)
        handle.writeframes(frames)
    return True


def build_sfx() -> dict[str, list[float]]:
    return {
        "start": sequence([(523, 0.08, 0.25), (659, 0.08, 0.25), (784, 0.16, 0.28)], "triangle"),
        "cursor": tone(1200, 0.04, 0.22, "square"),
        "confirm": sequence([(880, 0.05, 0.24), (1320, 0.07, 0.22)], "square"),
        "menu": sequence([(660, 0.04, 0.2), (990, 0.05, 0.2)], "triangle"),
        "cancel": sequence([(440, 0.05, 0.22), (220, 0.08, 0.2)], "triangle"),
        "item": sequence([(660, 0.05, 0.22), (990, 0.08, 0.24)], "triangle"),
        "heal": sequence([(523, 0.08, 0.22), (659, 0.08, 0.24), (784, 0.12, 0.26)], "sine"),
        "victory": sequence(
            [(523, 0.1, 0.24), (659, 0.1, 0.24), (784, 0.1, 0.24), (1046, 0.24, 0.28)],
            "triangle",
        ),
        "flee": sequence([(880, 0.06, 0.2), (660, 0.06, 0.2), (440, 0.1, 0.2)], "triangle"),
        "defeat": sequence([(330, 0.14, 0.24), (262, 0.16, 0.24), (196, 0.3, 0.24)], "triangle"),
        "coin": sequence([(1046, 0.05, 0.2), (1568, 0.09, 0.2)], "square"),
        "door": mix(noise(0.16, 0.16, 1.5), tone(110, 0.16, 0.12, "triangle")),
        "hit": mix(noise(0.08, 0.28, 2.2), tone(140, 0.08, 0.16, "triangle")),
        "miss": noise(0.12, 0.16, 1.2),
        "poison": sequence([(330, 0.08, 0.18), (294, 0.08, 0.18), (262, 0.12, 0.18)], "square"),
        "guard": mix(noise(0.1, 0.2, 1.8), tone(220, 0.1, 0.16, "square")),
        "levelup": sequence(
            [(523, 0.06, 0.22), (659, 0.06, 0.22), (784, 0.06, 0.22), (1046, 0.18, 0.26)],
            "triangle",
        ),
        "save": sequence([(988, 0.05, 0.2), (1318, 0.08, 0.2)], "triangle"),
    }


def main() -> None:
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true", help="覆盖已存在的音效文件")
    args = parser.parse_args()

    generated: list[str] = []
    for name, samples in build_sfx().items():
        if write_wav(name, samples, args.force):
            generated.append(name)
    if generated:
        print(f"已生成 {len(generated)} 个音效：{', '.join(generated)}")
    else:
        print("没有缺失的音效文件。")


if __name__ == "__main__":
    main()
