# 贡献指南

## 环境

- Node.js ≥ 20.11、pnpm ≥ 9
- 业务代码在 `rpg-monorepo/`，仓库根只放文档、脚本与运维入口

```bash
cd rpg-monorepo
pnpm install
pnpm dev:desktop
```

## CI

`.github/workflows/ci.yml` 在 push / PR 时执行：

- `pnpm install --frozen-lockfile`
- `pnpm typecheck` / `lint` / `test`
- `pnpm validate:content` / `assets:check`
- JSON Schema 与类型同步检查
- 八个编辑器生产构建

本地提交前至少跑一遍上述命令；桌面端修改额外运行 `pnpm build:desktop` 与 `pnpm test:e2e`。

## 提交前检查

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm validate:content
```

涉及桌面端修改时再运行：

```bash
pnpm build:desktop
pnpm test:e2e
```

## 分层约定

- `packages/rpg-*` 是可复用框架，不得 import `contents/*`，不得绑定本作数据或贴图；
- `packages/types` 是跨层契约，新增跨层交互优先扩展类型与 `GameController`；
- 内容数据只放在 `contents/<game>/content/src/data`；
- React UI 禁止 import Phaser / 场景；
- 新逻辑按领域放进细粒度包，`rpg-core` / `rpg-phaser` 只做兼容转发。

## 新增模块清单

1. 在对应领域包实现纯逻辑，通过参数 / 回调注入依赖；
2. 补最小单测，不依赖 DOM / Phaser / 本作内容；
3. 在 `rpg-session` 或本作适配层接入；
4. 更新包 `README.md`、`docs/模块API.md` 与 `docs/架构与复用.md`；
5. 如果修改共享类型，运行全仓 `pnpm typecheck` 并重新生成 Schema：

```bash
pnpm generate:schema
```

## 内容修改

- 优先使用 Web 编辑器修改 JSON / 地图 / 图集；
- 修改后运行 `pnpm validate:content`；
- 新增资源后可用 `pnpm assets:check` 与 `pnpm assets:placeholders`；
- 编辑器保存会直接写回 `contents/<game>/`（由 `SYLVIE_GAME` 选择，默认 `moonlit`），提交前检查 diff。
- 新游戏使用 `pnpm new:game <slug> "显示名"` 生成，不要把游戏专用代码放入 `packages/` 或 `apps/desktop`。

## 编辑器修改

- 编辑器统一使用 Next.js App Router，不打包 Electron；
- 端口：地图 5175、对话 5176、精灵表 5177、任务 5178、数据表 5179、成就 5180；
- 修改后至少运行对应应用的 `typecheck`、`lint`、`test` 与 `build`；
- 跨编辑器链接使用 `NEXT_PUBLIC_*_EDITOR_URL`；后端项目解析统一使用 `@sylvie/rpg-content-tools/editor-project`，不要在编辑器里硬编码 `contents/moonlit`。

## 提交

- 提交信息使用中文，按 `feat` / `fix` / `docs` / `test` / `refactor` 前缀；
- 一个提交聚焦一个功能或修复；
- 不提交真实存档、密钥、`.env` 或编辑器挂载产生的临时文件。
