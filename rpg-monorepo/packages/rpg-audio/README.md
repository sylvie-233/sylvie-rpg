# @sylvie/rpg-audio

可复用 RPG 音频模块，不依赖 Phaser / React；优先播放外部音频文件，缺失时回退程序化合成。

## 能力

- 音量分组：master / bgm / sfx / voice
- 静音、淡入淡出、设置同步
- 外部 BGM 文件循环播放，外部 SFX 播放
- 按 URL 缓存并解码 `AudioBuffer`，同一文件只下载一次
- 程序化 SFX（光标、确认、攻击、治疗、升级、金币、开门、胜利等）
- 程序化循环 BGM（title / field / battle / boss / gameover / ending）作为回退
- 无 `AudioContext` 环境自动回退 `SilentAudioManager`
- `unlock()` 处理浏览器自动播放限制

## 示例

```ts
import { createAudioManager } from '@sylvie/rpg-audio';

const audio = createAudioManager(
  {
    muted: false,
    masterVolume: 0.7,
    bgmVolume: 0.35,
    sfxVolume: 0.55,
    voiceVolume: 0.7,
  },
  {
    bgm: {
      title: { url: '/audio/title.mp3', volume: 0.7 },
      battle: { url: '/audio/battle.mp3', volume: 0.6 },
    },
    sfx: {
      encounter: { url: '/audio/encounter.wav', volume: 0.5 },
    },
  },
);
audio.unlock();
audio.playBgm('title');
audio.playSfx('encounter');
```

`volume` 是相对 BGM/SFX 分组的增益，可按素材响度调整；文件不存在或解码失败时，同名曲目回退到 `BGM_DEFS`，同名音效回退到 `SFX_DEFS`。

也可注入自定义 `AudioService` 替换后端（例如接入云音频或平台音频 API）。
