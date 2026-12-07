# 地图 DSL 模板

用 JSON 描述地图布局与对象，由脚本生成标准 Tiled JSON，并自动更新内容包地图元数据。

## 命令

```bash
# 只校验，不写文件
python scripts/generate-map.py rpg-monorepo/templates/map/example-meadow.map.json --check

# 生成/覆盖地图
python scripts/generate-map.py rpg-monorepo/templates/map/example-meadow.map.json --force
```

默认输出：

- `rpg-monorepo/contents/moonlit/game/assets/maps/<id>.json`
- 更新 `rpg-monorepo/contents/moonlit/content/src/data/maps.json`

资源清单由 Vite glob 自动收集新地图，无需手改 import。

## 布局格式

```json
{
  "id": "my_map",
  "name": "我的地图",
  "width": 24,
  "height": 16,
  "base": "grass",
  "legend": { ".": "grass", "#": "path", "T": "tree" },
  "layout": [
    "TTTTTTTT",
    "T......T",
    "TTTTTTTT"
  ],
  "objects": [],
  "meta": {
    "safe": false,
    "encounterRate": 0.08,
    "encounters": []
  }
}
```

- `width` / `height` 可省略，默认取最长行 / 行数；不足部分用 `base` 图块补齐。
- `legend` 可覆盖默认图块映射；键必须是单字符。
- 地形图块（草地/道路/水/地板等）进入 ground 层；树/墙/家具等进入 decor + 碰撞层。
- 图块名见 `scripts/pixel_art.py` 的 `TILE_NAMES`。

## 对象类型

| type | 字段 |
| --- | --- |
| `spawn` | `name`, `x`, `y` |
| `npc` | `name`, `label`, `x`, `y`, `dialogue`, `sprite`, `hideFlag?`, `solid?` |
| `chest` | `name`, `x`, `y`, `itemId`, `count?` |
| `sign` | `name`, `x`, `y`, `text` |
| `savepoint` | `name`, `x`, `y`, `tile?` |
| `spring` | `name`, `x`, `y` |
| `transition` | `name`, `x`, `y`, `width?`, `height?`, `targetMap`, `targetSpawn`, `requiresFlag?`, `blockedText?`, `tile?` |

`x` / `y` 为图块坐标（0 开始）。`transition` 可额外指定 `tile`（如 `"door"`）在目标格放置图块。
