# @sylvie/rpg-cutscene

可复用剧情演出模块：触发信号、步骤运行器与推进规则，不依赖具体游戏内容、Phaser 或 DOM。

- `diffCutsceneSignals(previous, next)`：比较前后状态快照，生成旗帜、成就与进入地图信号；
- `matchCutsceneTrigger(trigger, signal)`：判断触发条件是否命中信号，`manual` 不自动匹配；
- `collectTriggeredCutscenes(cutscenes, signals, played)`：按定义顺序收集自动触发的演出 id，支持 `once` 与对象/Set/数组形式的已播放记录；
- `CutsceneRunner`：管理播放状态、步骤推进、跳过与视图构建；
- `createCutsceneView(def, stepIndex)`：按步骤下标生成 `CutsceneView`，越界返回 `null`；
- `stepAutoAdvanceMs(step)` / `stepWaitsForInput(step)`：步骤自动推进时间与输入等待规则；
- `cutsceneStepSummary(step)`：步骤的中文简短摘要。

```ts
import {
  CutsceneRunner,
  collectTriggeredCutscenes,
  diffCutsceneSignals,
} from '@sylvie/rpg-cutscene';

const signals = diffCutsceneSignals(previous, next);
const triggered = collectTriggeredCutscenes(content.cutscenes, signals, played);

const runner = new CutsceneRunner();
if (runner.start(content.cutscenes?.[triggered[0] ?? ''])) {
  const view = runner.view();
  runner.advance();
}
```
