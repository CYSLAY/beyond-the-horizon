# 余晖 · Afterlight

《视界之外》原创配乐。3/4 拍，每分钟 96 拍，96 小节。钢琴和管风琴轮流演奏主旋律，第二架钢琴维持八分音符脉动。第 17 小节开始第一轮渐强，第 33 小节回落，第 65 小节进入全奏。

游戏内置 `loop.mp3`，两端各有 250 毫秒的衔接区。实际播放和循环的区间为 0.25 至 180.25 秒。更改游戏代码后在项目根目录运行 `python3 build.py` 即可重新打包，无需重新混音。

## 录音来源

- [Versilian Community Sample Library](https://versilian-studios.com/vcsl/) 的 Kawai Grand Piano 和 Pipe Organ 单音采样。管风琴录音由 Simon Dalzell（Ivy Audio）制作，Versilian Studios LLC 发布。
- [VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) 的小提琴和大提琴声部。录音由 Sam Gossner 和 Simon Dalzell 制作。
- 上述乐器采样采用 CC0 1.0 授权。每个文件的来源与 SHA-256 见 `samples.json`。节拍声、低音补充和空间混响由代码生成。

## 重新渲染音乐

准备 Python 3.12、numpy、scipy、soundfile 和 imageio-ffmpeg。按 `samples.json` 的相对路径把对应 WAV 录音放入单独的源目录，游戏本身无需这些文件。以下命令在项目根目录运行。

```sh
python3 music/render.py /path/to/samples /path/to/stems
python3 music/master.py /path/to/stems
cp /path/to/stems/loop.mp3 music/loop.mp3
python3 build.py
```

混音同时输出供单独播放的 `afterlight.mp3` 与 24 位 `afterlight.wav`。
