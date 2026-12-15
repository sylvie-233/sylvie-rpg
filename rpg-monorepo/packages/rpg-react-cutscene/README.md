# @sylvie/rpg-react-cutscene

可复用剧情演出 React UI：全屏透明舞台，支持视频、图片、文本字幕、等待、淡入淡出、闪光与宿主命令步骤。步骤运行规则（自动推进时长、是否等待确认、步骤摘要）来自 `@sylvie/rpg-cutscene`。

## 最小用法

```tsx
import { CutscenePlayer } from '@sylvie/rpg-react-cutscene';
import '@sylvie/rpg-react-cutscene/styles.css';

export function GameCutscene({ controller, view }: Props) {
  if (!view) {
    return null;
  }
  return (
    <CutscenePlayer
      view={view}
      onAdvance={() => controller.advanceCutscene()}
      onSkip={() => controller.skipCutscene()}
      onCommand={(command, args) => controller.runCutsceneCommand?.(command, args)}
      resolveAsset={(kind, src) => resolveGameAsset(kind, src)}
      volume={0.8}
      muted={false}
    />
  );
}
```

`view` 来自 `UiState.cutscene`（`CutsceneView`）。宿主需要实现 `GameController` 的 `advanceCutscene` / `skipCutscene` / 可选的 `runCutsceneCommand`；`resolveAsset` 用于把内容包中的资源键解析为真实 URL，未提供时 `data:` / `blob:` / `http(s):` 与相对路径直接使用。

## 交互

- 视频：自动播放并覆盖舞台；结束推进；加载失败时显示兜底文案，按 `fallbackDuration`（默认 800ms）后推进；自动播放被策略拒绝时会尝试静音重播。
- 图片 / 文本：存在正数 `duration` 时自动推进，否则点击、`Enter` 或 `Space` 推进；图片加载失败展示兜底文案但仍可继续。
- `wait` / `command`：透明步骤，地图会在下方透出；`command` 在 `wait !== false` 时等待 `onCommand` 返回的 Promise（异常也会继续），无 `onCommand` 时直接推进。
- `fade` / `flash`：按方向与时长播放 CSS 动画，动画时长结束后推进；CSS 动画在 `prefers-reduced-motion` 或 `data-rpg-reduced-motion="true"` 下停用，但计时照常。
- 可跳过时显示跳过按钮（`data-testid="cutscene-skip"`），按 `Escape` 也能跳过；跳过按钮点击不会误触图片/文本推进。
- 同一 `view.id + stepIndex` 只会推进一次，避免重复事件或卸载后的异步回调重复推进。
- 支持 `prefers-reduced-motion` 与 `data-rpg-reduced-motion="true"` 减少 CSS 动效。

## 工具函数

```ts
import {
  resolveCutsceneMedia,
  normalizeCutsceneVolume,
  canAdvanceOnConfirm,
  stepProgressLabel,
} from '@sylvie/rpg-react-cutscene';
```

## 样式

```ts
import '@sylvie/rpg-react-cutscene/styles.css';
```

样式使用中性冷色 + 金色点缀的通用 CSS 变量，不依赖具体游戏主题；根节点固定全屏，适用于 960×540 舞台或全屏窗口。
