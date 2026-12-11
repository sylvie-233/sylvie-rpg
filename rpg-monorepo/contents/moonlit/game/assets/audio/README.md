# 月影物语音频资源

由 `game/src/audio-assets.ts` 通过 Vite glob 自动注册，替换文件时保持文件名不变即可。

## BGM

| 文件 | 游戏内用途 |
| --- | --- |
| `bgm/title.mp3` | 标题画面、星落湖畔、结局（悠闲轻快） |
| `bgm/town.mp3` | 风见村与各室内场景（休闲小镇） |
| `bgm/plains.m4a` | 清风平原（奇幻冒险） |
| `bgm/forest.mp3` | 月影森林（丛林探险） |
| `bgm/dungeon.mp3` | 幽晶洞窟（地牢探险） |
| `bgm/ruins.m4a` | 蚀月遗迹（恐怖氛围） |
| `bgm/battle.mp3` | 普通战斗与 BOSS 战（战斗） |

## SFX

| 文件 | 游戏内用途 |
| --- | --- |
| `sfx/encounter.wav` | 进入战斗时的怪物叫声 |
| `sfx/crit.ogg` | 暴击命中 |

BGM 按 `MAP_BGM` 随地图切换并循环播放；音量由素材增益、BGM 分组音量和主音量共同决定，默认值已按背景音乐水平压低，可在设置中调整。
