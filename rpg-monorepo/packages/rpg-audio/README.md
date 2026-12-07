# @sylvie/rpg-audio

可复用 RPG 音频模块，不依赖 Phaser / React / 音频文件。

## 能力

- 音量分组：master / bgm / sfx / voice
- 静音、淡入淡出、设置同步
- 程序化 SFX（光标、确认、攻击、治疗、升级、金币、开门、胜利等）
- 程序化循环 BGM（title / field / battle / boss / gameover / ending）
- 无 `AudioContext` 环境自动回退 `SilentAudioManager`
- `unlock()` 处理浏览器自动播放限制

## 示例

```ts
import { createAudioManager } from '@sylvie/rpg-audio';

const audio = createAudioManager();
audio.setSettings({
  muted: false,
  masterVolume: 0.8,
  bgmVolume: 0.5,
  sfxVolume: 0.7,
  voiceVolume: 0.7,
});
audio.unlock();
audio.playBgm('field');
audio.playSfx('confirm');
```

也可注入自定义 `AudioService` 替换后端（例如接入音频文件或云音频）。
