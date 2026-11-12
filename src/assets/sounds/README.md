# 环境音源

| 文件 | 用途 | 来源 | 处理 |
|---|---|---|---|
| `rain.mp3` | 雨声 | [moodist](https://github.com/remvze/moodist) `public/sounds/rain/heavy-rain.mp3` | 单声道 80kbps、响度归一 -21 LUFS |
| `waves.mp3` | 海浪 | 同上 `public/sounds/nature/waves.mp3` | 截 60s、单声道 64kbps、-21 LUFS |
| `fire.mp3` | 壁炉 | 同上 `public/sounds/nature/campfire.mp3` | 截 60s、单声道 64kbps、-22 LUFS |
| `noise.mp3` | 白噪音 | 同上 `public/sounds/noise/white-noise.wav` | 单声道 96kbps、-24 LUFS |

moodist 代码是 MIT；音源按其 README 声明来自 **Pixabay Content License** 与 **CC0**，
这里只作为应用内置的环境音使用，不单独提供音频文件下载。

响度统一到同一档，切换音源时不会忽大忽小。文件缺失时播放器会自动回退到
Web Audio 实时合成（见 `src/hall/renderer.js` 的 `buildSynthGraph`）。
