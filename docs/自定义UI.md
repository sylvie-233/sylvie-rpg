# 自定义 UI 与表现层扩展

本项目的 UI 采用「框架组件包 + 游戏自定义层」分层：`packages/rpg-react*` 提供通用原语与交互组件，`contents/<game>/ui` 与 `contents/<game>/game` 属于具体游戏，可自由修改；普通内容开发者在**不改框架包**的前提下可以完成大部分品牌、界面与玩法扩展。

## 1. 数据驱动的品牌与主题

在内容包的 `content/src/data/content-config.json`（或 `rules.branding`）中配置：

```json
{
  "rules": {
    "branding": {
      "kicker": "MY RPG",
      "title": "我的 RPG",
      "subtitle": "新的传说",
      "windowTitle": "我的 RPG · Demo",
      "tagline": [
        "这是由内容包驱动的冒险起点。",
        "与村民交谈，开始你的旅程。"
      ],
      "accentColor": "#c9a24a",
      "accentBright": "#f0d78a"
    }
  }
}
```

- `UiState.branding` 由 `RpgSession` 快照透传，支持 `translateDeep` 翻译（把对应原文加入 `locales[].messages` 即可）；
- 标题画面读取 `kicker/title/subtitle/tagline`；浏览器标题读取 `windowTitle`/`title`；
- `accentColor` 覆盖 CSS 变量 `--gold`，`accentBright` 覆盖 `--gold-bright`；
- 新游戏脚手架默认已经在 `content-config.json` 中生成这些字段，不需要修改 UI 代码。

## 2. 自定义界面：`openCustomScreen`

用于框架没有内置的界面（抽卡、猜谜、卡牌、特殊商店等）。

### 2.1 编写界面并注册

```tsx
// contents/my-rpg/ui/src/screens.tsx
import type { CustomScreenProps } from './custom-screen';

export function QuizScreen({
  state,
  controller,
  payload,
}: CustomScreenProps) {
  const answer = String(payload?.answer ?? '');
  return (
    <div className="rpg-custom-screen-layer">
      <div className="my-quiz-panel">
        <h2>猜谜</h2>
        <p>当前金币：{state.gold}</p>
        <button type="button" onClick={() => controller.closeCustomScreen()}>
          结束（答案：{answer}）
        </button>
      </div>
    </div>
  );
}
```

```ts
// contents/my-rpg/ui/src/index.ts
import { registerCustomScreen } from './custom-screen';
import { QuizScreen } from './screens';

registerCustomScreen('quiz', QuizScreen);

export { RpgOverlay } from './overlay';
// ...其它导出保持不变
```

### 2.2 在内容中触发

对话/剧情演出步骤/遭遇胜利效果均支持：

```json
{ "type": "openCustomScreen", "screenId": "quiz", "payload": { "answer": 42 } }
```

- 会话进入 `UiMode = 'custom'`，`UiState.customScreen = { id, payload? }`；
- `CustomScreenProps`：`{ state, controller, screenId, payload? }`；
- 按 Esc 调用 `controller.closeCustomScreen()` 返回探索；组件内部按钮也可主动关闭；
- 如果 `screenId` 未注册，`CustomScreenLayer` 会显示兜底面板并提示注册；
- 自定义界面组件与游戏其它 UI 共享 `GameController`、资源解析器与国际化上下文。

## 3. 自定义小游戏渲染器

小游戏逻辑插件（`@sylvie/rpg-minigame-*`）与 React 渲染器解耦：

```tsx
// contents/my-rpg/ui/src/card-game-screen.tsx
import { MiniGameRuntime } from '@sylvie/rpg-minigame';
import type { GameController, MiniGameView } from '@sylvie/types';

export function CardGameScreen({
  mini,
  controller,
}: {
  mini: MiniGameView;
  controller: GameController;
}) {
  // 用插件创建运行时、处理操作、结束调用 controller.finishMiniGame(result)
  return <div>我的卡牌小游戏</div>;
}
```

```ts
// contents/my-rpg/ui/src/minigame-screen.tsx 或入口
import { registerMiniGameRenderer } from './minigame-screen';
import { CardGameScreen } from './card-game-screen';

registerMiniGameRenderer('card-game', CardGameScreen);
```

- 内置 `fishing` 已自动注册；
- `MiniGameScreen` 依据 `UiState.minigame.kind` 查找渲染器；
- `registerMiniGameRenderer(kind, Component)` 可覆盖内置渲染器，用于完全自定义表现；
- 小游戏视图由 `RpgSession.getMiniGameView()` 提供：配置在 `mini.config`，配置中引用的物品在 `mini.items`，当前旗帜在 `mini.flags`；
- 奖励、金币、旗帜统一通过 `GameController.finishMiniGame(result)` 交给会话发放。

## 4. 定制本游戏的 UI / 场景层

新游戏由 `pnpm new:game` 生成独立的 `contents/<game>/game` 与 `contents/<game>/ui`：

- **主题与样式**：修改 `ui/src/styles.css`（布局/配色/动画）与 `ui/src/i18n.ts`（本游戏 UI 词条）；
- **界面结构**：修改 `ui/src/title-screen.tsx`、`main-menu.tsx`、`explore-hud.tsx`、`shop-screen.tsx`、`battle-screen.tsx` 等；
- **覆盖层路由**：`ui/src/overlay.tsx` 按 `UiState.mode` 切换界面（`title`/`explore`/`dialogue`/`cutscene`/`minigame`/`custom`/`menu`/`shop`/`battle`/`gameover`/`ending`）；
- **世界与桥接**：`game/src/scenes/*`、`game/src/bridge.ts`、`game/src/world-adapter.ts`、`game/src/assets.ts`；
- **资产**：`game/assets/*` 与 `ui/assets/*` 通过 Vite glob 自动收集，新增同名/新命名文件即可被识别；
- **桌面端外壳**：`apps/desktop` 通过 `SYLVIE_GAME` 自动加载对应 `contents/<game>/game` 与 `ui`，标题与打包信息来自 `game.config.json`，通常无需改 `apps/desktop`。

### 分层约定

- 跨层通信优先扩展 `@sylvie/types` 契约（如需要新增全局模式/控制器方法），而不是让 UI 直接 import Phaser 或游戏场景；
- UI 层禁止 import Phaser；Phaser 场景只通过 `RpgBridge` 的世界 API 与事件通道交互；
- 复用逻辑优先抽成 `@sylvie/rpg-*` 包并补测试；游戏特定代码留在 `contents/<game>/`；
- 新增全局 UI 模式或通用效果属于框架契约变更，应同时更新 `@sylvie/types`、`RpgSession`、编辑器和校验/Schema；单个游戏的界面请优先用 `openCustomScreen` 或自定义小游戏插件，无需改框架。

## 5. 常见定制示例

- **换标题/主题色**：只改 `content-config.json` 的 `rules.branding`；
- **加一个活动界面**：注册 `registerCustomScreen` + 内容效果 `openCustomScreen`；
- **做新小游戏**：新增 `MiniGamePlugin` + `registerMiniGameRenderer` + `minigames.json` 定义；
- **改 HUD 布局**：改 `contents/<game>/ui/src/explore-hud.tsx` 与 `styles.css`；
- **改世界对象外观**：在 `contents/<game>/ui` 调整资源或 `game/src/world-adapter.ts` 解析；
- **加自定义过场**：优先使用剧情演出编辑器（`cutscenes.json` + 镜头命令），复杂动画可在 `game/src/scenes` 自定义并通过 `world.*` 命令接入。
