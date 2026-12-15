# 内容编辑器部署（Docker Compose）

用于部署八个 Next.js Web 编辑器：

| 服务 | 容器 | 默认端口 | 说明 |
| --- | --- | --- | --- |
| 地图编辑器 | `sylvie-map-editor` | `5175` | Tiled 风格地图编辑、对象引用校验 |
| 对话编辑器 | `sylvie-dialogue-editor` | `5176` | React Flow 节点图、内容引用校验、模拟预览 |
| 精灵表编辑器 | `sylvie-sprite-editor` | `5177` | 精灵表切分/打包、动画预览、图集写回 |
| 任务编辑器 | `sylvie-quest-editor` | `5178` | 任务阶段、目标条件、奖励与 JSON 写回 |
| 数据表编辑器 | `sylvie-data-editor` | `5179` | 物品 / 技能 / 敌人数据表、CSV 导入导出 |
| 图鉴/成就编辑器 | `sylvie-achievement-editor` | `5180` | 成就条件树、引用校验、图鉴预览 |
| 剧情演出编辑器 | `sylvie-cutscene-editor` | `5181` | 触发条件、步骤时间线、媒体预览与播放器 |
| 小游戏编辑器 | `sylvie-minigame-editor` | `5182` | 小游戏定义、钓鱼配置、概率与收购价预览 |

八个服务共用镜像 `sylvie-editors:local`，构建上下文为 `rpg-monorepo/`，Dockerfile 为 `rpg-monorepo/docker/editors.Dockerfile`。

## 快速开始

```powershell
# 可选：复制环境变量
Copy-Item scripts/.env.example scripts/.env

# 推荐：使用根目录运维脚本
pwsh ./manage.ps1 up

# 或直接使用 Compose（默认值即可启动）
docker compose -f scripts/docker-compose.yml up -d --build

# 使用自定义 scripts/.env
docker compose --env-file scripts/.env -f scripts/docker-compose.yml up -d --build
```

访问：

- 地图编辑器：<http://localhost:5175>
- 对话编辑器：<http://localhost:5176>
- 精灵表编辑器：<http://localhost:5177>
- 任务编辑器：<http://localhost:5178>
- 数据表编辑器：<http://localhost:5179>
- 图鉴/成就编辑器：<http://localhost:5180>
- 剧情演出编辑器：<http://localhost:5181>
- 小游戏编辑器：<http://localhost:5182>

停止：

```powershell
pwsh ./manage.ps1 down
```

## 内容持久化

Compose 将宿主目录挂载到八个容器：

```text
rpg-monorepo/contents  ->  /app/contents
```

因此编辑器保存的地图、对话、元数据与图集会直接写回宿主仓库：

- `contents/<game>/content/src/data/dialogues.json`
- `contents/<game>/content/src/data/quests.json`
- `contents/<game>/content/src/data/items.json` / `skills.json` / `enemies.json` / `shops.json` / `recipes.json`
- `contents/<game>/content/src/data/achievements.json`
- `contents/<game>/content/src/data/cutscenes.json`
- `contents/<game>/content/src/data/minigames.json`
- `contents/<game>/content/src/data/maps.json`
- `contents/<game>/game/assets/maps/*.json`
- `contents/<game>/game/assets/atlases/*.png|*.json`

`<game>` 由环境变量 `SYLVIE_GAME` 决定（默认 `moonlit`）；例如 `SYLVIE_GAME=my-rpg` 或 `manage.ps1 ... -Game my-rpg`。八个容器共享同一目录，编辑器通过 `@sylvie/rpg-content-tools/editor-project` 动态加载对应内容包并叠加磁盘 JSON，因此新增游戏目录无需重建镜像（需确保内容包入口存在；`pnpm new:game` 已生成）。修改 `SYLVIE_CONTENT_DIR` 可指定其它 contents 根目录。

剧情演出编辑器还会只读扫描 `contents/<game>/ui/assets/cutscenes/` 下的 `.webm` / `.mp4` / `.png` / `.jpg` / `.jpeg` / `.webp` 媒体文件，并通过 `/api/media` 支持视频 Range 预览；媒体文件不由编辑器写回。

> 在 Linux 上容器以 root 运行，写回宿主文件时可能变成 root 所有。可在部署机调整目录权限，或改为与宿主用户匹配的 UID 运行。

## 构建时变量

编辑器之间的跳转地址是 Next.js `NEXT_PUBLIC_*`，在构建时内联：

```dotenv
MAP_EDITOR_PUBLIC_URL=http://localhost:5175
DIALOGUE_EDITOR_PUBLIC_URL=http://localhost:5176
QUEST_EDITOR_PUBLIC_URL=http://localhost:5178
DATA_EDITOR_PUBLIC_URL=http://localhost:5179
ACHIEVEMENT_EDITOR_PUBLIC_URL=http://localhost:5180
CUTSCENE_EDITOR_PUBLIC_URL=http://localhost:5181
MINIGAME_EDITOR_PUBLIC_URL=http://localhost:5182
```

任务、数据表与成就编辑器会通过这些地址互相跳转（引用位置、物品/敌人/任务深链）。

剧情演出编辑器端口可通过 `CUTSCENE_EDITOR_PORT`（默认 `5181`）调整；小游戏编辑器端口可通过 `MINIGAME_EDITOR_PORT`（默认 `5182`）调整。地图/对话编辑器会使用 `NEXT_PUBLIC_MINIGAME_EDITOR_URL` 深链到小游戏编辑器。

如果部署到其它域名/端口，修改 `scripts/.env` 后必须重新构建：

```powershell
pwsh ./manage.ps1 build -Force
pwsh ./manage.ps1 up
```

## 运维脚本

在仓库根目录执行：

```powershell
pwsh ./manage.ps1 status
pwsh ./manage.ps1 up
pwsh ./manage.ps1 up -Target map
pwsh ./manage.ps1 up -Target dialogue
pwsh ./manage.ps1 up -Target sprite
pwsh ./manage.ps1 up -Target cutscene
pwsh ./manage.ps1 up -Target minigame
pwsh ./manage.ps1 up -Target minigame -Game my-rpg
pwsh ./manage.ps1 restart -Target map
pwsh ./manage.ps1 build -Force
pwsh ./manage.ps1 logs -Target dialogue -Follow
pwsh ./manage.ps1 logs -Target cutscene -Follow
pwsh ./manage.ps1 logs -Target minigame -Follow
pwsh ./manage.ps1 validate
pwsh ./manage.ps1 backup
pwsh ./manage.ps1 dev
pwsh ./manage.ps1 open -Target map
pwsh ./manage.ps1 shell -Target map
pwsh ./manage.ps1 pull
```

说明：

- `up` 会构建并等待容器 healthcheck；
- `dev` 不经过 Docker，在本机新窗口启动目标 Next dev server；
- `validate` 在宿主执行 `pnpm validate:content`；
- `backup` 按当前 `SYLVIE_GAME` 打包该游戏的 `content/src/data/*.json`、`game.config.json`、全部 Tiled 地图与精灵图集到 `backups/`；
- `-Game <slug>` 可临时切换编辑的 `contents/<slug>`（会设置 `SYLVIE_GAME`）；
- `down` 只移除容器，不会删除内容目录。

## 内容与镜像的关系

- 所有 `src/data/*.json` 与地图/图集在运行时从挂载目录读取，编辑后无需重建镜像；
- 内容包的 `src/content.ts` 通过动态 `tsx` 加载（`serverExternalPackages: ['tsx']`）；修改 TS 入口逻辑后重启容器即可，修改 JSON 无需重启；
- 新增游戏项目使用 `pnpm new:game <slug>` 生成（含内容包入口与 JSON 表）；若在容器外新增，挂载目录同步后编辑器即可通过 `SYLVIE_GAME=<slug>` 切换；
- 内容目录发生跨编辑器改名后，刷新对应页面即可重新读取引用。

## 排障

```powershell
pwsh ./manage.ps1 status
pwsh ./manage.ps1 logs -Target map -Follow
pwsh ./manage.ps1 logs -Target dialogue -Follow
pwsh ./manage.ps1 logs -Target sprite -Follow
pwsh ./manage.ps1 logs -Target cutscene -Follow
pwsh ./manage.ps1 logs -Target minigame -Follow
```

如果 `up` 等待健康检查超时，优先检查：

1. `scripts/.env` 中的端口是否被占用；
2. `SYLVIE_CONTENT_DIR` 是否包含 `<game>/content` 与 `<game>/game/assets`，且 `SYLVIE_GAME` 指向存在的游戏目录；
3. 容器日志中是否有 `next start` 或内容读取错误。
