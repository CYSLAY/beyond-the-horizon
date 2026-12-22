# 视界之外 · Beyond the Horizon

[在线飞行](https://cyslay.github.io/beyond-the-horizon/) · [下载单文件 HTML](https://github.com/CYSLAY/beyond-the-horizon/releases/latest/download/Beyond-the-Horizon.html)

从一颗岩石小行星旁出发，穿过星空，近看黑洞周围弯曲的光弧。沿途可以绕行环星，也可以飞到吸积盘上方俯瞰。

![飞船从小行星旁望向黑洞，远处的吸积盘横贯视野](preview/flight.png)

## 第一次飞行

使用支持 WebGL 2 的桌面浏览器，建议开启图形加速。按 **W** 前进并启动配乐。按 **F** 全屏，再按 **H** 隐藏仪表。接近黑洞后，按 **O** 自动环绕。

按 **P** 暂停，在「观测点」选择「掠过光弧 · 环星同框」或「小行星近景」，点击「继续飞行」即可切换位置。

| 按键 | 操作 |
| --- | --- |
| W / S | 前进 / 后退 |
| A / D | 左移 / 右移，锁定时绕黑洞飞行 |
| Q / E | 下降 / 上升 |
| 方向键或鼠标拖动 | 自由转向 |
| Shift / 空格 | 加速 / 制动 |
| L / O | 切换黑洞锁定 / 自动环绕 |
| C / H | 切换镜头 / 隐藏或显示仪表 |
| M / F | 声音开关 / 全屏 |
| P / R | 暂停与设置 / 回到起点 |

## 离线运行与构建

下载 HTML 后直接用浏览器打开即可。模型、贴图生成代码、着色器和配乐均包含在文件中，游玩时无需联网。

从源码构建只需 Python 3。运行 `python3 build.py`，会同时生成本地的 `视界之外.html` 和用于 GitHub Pages 的 `docs/index.html`。二者内容相同。

安装 Node.js、Chrome 和 Playwright 后，可运行 `node tests/fly.cjs` 验证飞行、镜头与音频，运行 `node tests/offline.cjs` 验证断网运行及 WebGL 恢复。

## 画面与声音

黑洞采用非旋转黑洞的光线弯曲模型。为便于探索，游戏加快了航行时间，接近天体时自动减速，并提供近距保护。

渲染使用 [Three.js](vendor/LICENSE)。原创配乐《余晖》以钢琴、管风琴、小提琴和大提琴录音采样制作，详见[音乐与采样来源](music/README.md)。
