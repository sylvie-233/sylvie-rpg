# @sylvie/rpg-phaser-cutscene

可复用 Phaser 剧情演出导演：按顺序执行镜头平移/缩放、震动、闪白、淡入淡出、等待与宿主自定义命令。不绑定任何具体游戏、内容包或贴图，可接入任意 Phaser 场景。

## 在任意 Phaser 场景接入

在 `Scene.create()` 中创建导演，并传入场景里的自定义命令：

```ts
import Phaser from 'phaser';
import { PhaserCutsceneDirector } from '@sylvie/rpg-phaser-cutscene';

export class StoryScene extends Phaser.Scene {
  private cutscene!: PhaserCutsceneDirector;

  create(): void {
    this.cutscene = new PhaserCutsceneDirector(this, {
      fallbackTimeoutMs: 500,
      commands: {
        // 动画结束后刷新地图、切换图块或重建对象
        'world.refresh': async () => {
          await this.reloadMapState();
        },
        // 宿主可读取任意参数
        'audio.duck': ({ volume }) => {
          this.registry.set('audioDuck', volume);
        },
      },
    });
  }
}
```

导演在构造时保存 `this.cameras.main` 的初始 `scrollX` / `scrollY` / `zoom`，之后 `camera.reset` 或 `resetCamera()` 可回到这组初始镜头状态。导演只使用 Phaser 的相机 API，不依赖 DOM、Phaser 场景具体实现或真实 Canvas。

## 与 cutscene command 步骤配合

内容包的剧情演出步骤中 `type: 'command'` 会给出 `command` 与 `args`（见 `@sylvie/types` 的 `CutsceneStepDef`）。宿主执行到该步骤时直接调用 `director.run`：

```ts
// 例如：内容运行时 / 场景桥接中执行 command 步骤
async function runCutsceneCommandStep(
  director: PhaserCutsceneDirector,
  step: Extract<CutsceneStepDef, { type: 'command' }>,
): Promise<void> {
  const task = director.run(step.command, step.args ?? {});
  if (step.wait === false) {
    void task; // 不等待，发出后立即继续
    return;
  }
  await task;
}
```

一个典型的「镜头动画 -> 地图变样 -> 恢复镜头」演出可以拆成多个 command 步骤：

```json
[
  { "type": "command", "command": "camera.fade", "args": { "direction": "out", "duration": 400 } },
  { "type": "command", "command": "world.refresh", "args": { "variant": "ruined" } },
  { "type": "command", "command": "camera.reset", "args": { "duration": 0, "resetFX": true } },
  { "type": "command", "command": "camera.fade", "args": { "direction": "in", "duration": 400 } },
  { "type": "command", "command": "camera.shake", "args": { "duration": 500, "intensity": 0.02 } },
  { "type": "command", "command": "wait", "args": { "duration": 300 } }
]
```

- 电影黑屏、章节标题、地图切换、事件音效等宿主专属逻辑，通过 `commands` 注册自定义命令实现（如 `world.refresh`、`overlay.showVideo`），内置命令保持引擎无关。
- 自定义命令优先于内置命令；构造选项 `commands` 与 `registerCommand()` 都可覆盖同名内置命令。
- 同一套导演可同时服务地图演出与战斗舞台场景；每个场景各建一个实例即可。

## 内置命令

所有参数都会做有限数值 / 颜色校验，非法或缺失时使用安全默认值；命令不会抛出未捕获错误。

| 命令 | 参数 | 默认值 | 行为 |
| --- | --- | --- | --- |
| `camera.pan` / `camera.move` | `x`, `y`, `duration?`, `ease?` | 当前位置、`1000`、`Linear` | 调用 `camera.pan(x, y, duration, ease, true, ...)` |
| `camera.zoom` | `zoom`, `duration?`, `ease?` | 当前倍率、`1000`、`Linear` | 调用 `camera.zoomTo(...)` |
| `camera.shake` | `duration?`, `intensity?`, `force?` | `100`、`0.05`、`false` | 调用 `camera.shake(...)` 并等待结束 |
| `camera.flash` | `duration?`, `color?`, `force?` | `250`、白色、`false` | 调用 `camera.flash(...)` 并等待结束 |
| `camera.fade` | `direction?`, `duration?`, `color?`, `force?` | `out`、`1000`、白色 | `direction: 'in'` 调用 `fadeIn`，否则 `fadeOut`；等待结束 |
| `camera.reset` | `duration?`, `ease?`, `resetFX?` | `1000`、`Linear`、`false` | 并行 `pan` + `zoomTo` 回到构造时保存的初始 scroll/zoom；`resetFX: true` 时先调用 `camera.resetFX()` |
| `wait` | `duration?` | `0` | 优先 `scene.time.delayedCall`，不可用时 `setTimeout`；`<= 0` 立即完成 |

补充说明：

- `ease` 仅接受 Phaser `EaseMap` 中的名称（如 `Linear`、`Sine.easeInOut`、`Cubic.easeOut`、`Back.easeIn`），未知名称回退到 `Linear`。
- 颜色支持 `'#rrggbb'`、`'#rgb'`、`0xRRGGBB` 数字与 `[r, g, b]` 三元组；非法值回退到白色 `0xffffff`（可用 `parseCutsceneColor(value, fallback)` 指定 fallback）。
- Phaser 的 `fadeIn` / `fadeOut` 本身会强制开始，不接受 `force` 参数；`camera.fade` 仍接受 `force` 字段以兼容内容参数，但不产生额外效果。
- 未知命令会 `console.warn` 并立即完成，不会卡住演出队列。

### 缓动完成等待与兜底

Phaser 相机缓动的回调每帧触发（`progress` 从 0 到 1）。导演只在 `progress >= 1` 时视为完成，同时在 `duration + fallbackTimeoutMs`（默认 `fallbackTimeoutMs = 500`，整体至少 50ms）后强制完成，避免场景切换、缓动被 `resetFX` 或新缓动打断时 Promise 永远 pending。`duration <= 0` 时仍会调用一次相机方法，但立即完成而不等待回调。

## 可复用方法

除 `run(command, args)` 外，也可以直接调用：

```ts
await director.focus(320, 180, { duration: 600, ease: 'Sine.easeInOut', zoom: 1.5 });
await director.pan(320, 180, { duration: 600 });
await director.zoom(1.5, { duration: 400 });
await director.shake({ duration: 300, intensity: 0.02 });
await director.flash({ duration: 200, color: '#fff', force: true });
await director.fade({ direction: 'out', duration: 400, color: '#000' });
await director.resetCamera({ duration: 400, ease: 'Cubic.easeOut', resetFX: true });
await director.wait(300);
director.registerCommand('world.refresh', async (args) => { /* ... */ });
```

`focus(x, y, options)` 平移镜头到目标坐标；传入 `zoom` 时与平移并行缩放。`pan` / `zoom` 的 `force` 默认 `true`，确保新缓动立即开始。

## 自定义命令

```ts
director.registerCommand('video.play', async (args, { scene, director }) => {
  // 可访问当前场景与导演；抛出异常会被捕获并记录 console.error，不影响后续步骤
});
```

- `CutsceneCommandHandler = (args, { scene, director }) => Promise<void> | void`。
- 处理函数抛出的同步异常与 rejected Promise 都会被捕获（`console.error`），`run()` 始终 resolve。
- 传入非对象 `args` 时会被归一化为 `{}`。

## 测试

```bash
pnpm --filter @sylvie/rpg-phaser-cutscene typecheck
pnpm --filter @sylvie/rpg-phaser-cutscene lint
pnpm --filter @sylvie/rpg-phaser-cutscene test
```

测试使用轻量 fake scene/camera（不加载真实 Phaser/Canvas），覆盖内置命令参数与回退、自定义命令覆盖、未知命令不阻塞、等待与兜底超时、颜色/数值解析等。
