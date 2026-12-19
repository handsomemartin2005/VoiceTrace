# VoiceTrace · 声迹

声迹是一款在本机运行的声乐练习工具。录一段清唱，或导入带伴奏的音视频，在音高曲线上选中想复听的乐句，查看演唱点评，再把练习结果保存下来。导入参考谱后，还可以查看演唱音高与谱面的偏差。

## 快速开始

- **Windows 用户**可以[下载项目 ZIP](https://github.com/handsomemartin2005/VoiceTrace/archive/refs/heads/main.zip)，解压到可写目录，运行 `VoiceTrace.exe`，按提示选择本机组件。首次安装依赖和下载模型需要联网。
- **只体验网页功能**可以直接打开 `index.html`，导入浏览器支持的音频。需要 FFmpeg 解码、人声分离或自动识别歌词时，请从启动器或下方的本机服务打开页面。

### 唱片档案与经典版

打开本分支构建的 `index.html` 即可体验唱片档案。拖动唱片盒查看封面，用左右箭头换碟。在波形上单击选句或拖选区间，点击「展开音轨分析」看音高与响度。三个示范由浏览器合成，唱名跟随音符。示范音高曲线来自合成参数，选区结论由本机引擎计算，不能据此评价真人演唱。

「导入音频」支持浏览器能解码的 0.1 至 180 秒音频，最大 64 MiB。导入后按五秒分段练唱，不自动生成歌词。音轨和收藏仅留在本次页面，关闭前请导出所需报告。

录音、工程、训练、长音频及增强功能请点右上角「经典版」在新标签页打开。两个页面的会话互相独立，需要重新导入。仓库现有 `VoiceTrace.exe` 仍内嵌原版页面，需在发版时另行构建和验收。

### 第一次练习（经典版）

1. 在「分析台」选择「清唱」或「带伴奏」，点击「录音」或「导入音视频」。建议先试一段 20 秒左右的清唱。
2. 选中一个乐句反复听，结合音高曲线和「演唱点评」找出想改进的部分。伴奏和背景噪声可能影响音高估计。
3. 在「练习室」针对性练习，或在「技巧库」查看说明。用同一首歌、同一调性和相近的录音条件再录一次，方便比较。
4. 保存练习记录和笔记。要保留声音供下次复听，请另行导出 `.vtrace` 工程，之后可用「导入音视频」重新打开。

## 从源码运行

以下命令适用于 Windows PowerShell，使用 64 位 Python 3.12。网页无需前端构建步骤。

```powershell
git clone https://github.com/handsomemartin2005/VoiceTrace.git
cd VoiceTrace
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install imageio-ffmpeg==0.6.0
.\.venv\Scripts\python.exe backend/server.py --open
```

服务仅监听本机，默认地址为 http://127.0.0.1:8765/ 。端口被占用时会在 8765–8795 之间寻找可用端口，以终端输出为准。按 Ctrl+C 停止服务。

### 可选模型

先停止服务，按需安装下面的依赖。版本取自 [Windows 安装脚本](windows/setup.py)。

```powershell
# 中文歌词识别
.\.venv\Scripts\python.exe -m pip install faster-whisper==1.2.1 numpy==1.26.4 ctranslate2==4.6.2 av==15.1.0 onnxruntime==1.23.2 tokenizers==0.22.1 huggingface-hub==0.36.0 tqdm==4.67.1

# Hybrid Demucs 人声分离（CPU）
.\.venv\Scripts\python.exe -m pip install numpy==1.26.4
.\.venv\Scripts\python.exe -m pip install torch==2.8.0+cpu torchaudio==2.8.0+cpu --extra-index-url https://download.pytorch.org/whl/cpu

# 同时启用两个模型
.\.venv\Scripts\python.exe backend/server.py --open --demucs --whisper small
```

只需要其中一项时，保留对应的启动参数即可。歌词识别可选 `tiny`、`base`、`small`、`medium` 或 `large-v3`。首次加载会从 Hugging Face 或 PyTorch 下载权重。点击页面上的「本机分析」查看组件状态。

## 数据与文件

- 本机服务接收的单个媒体文件上限为 200 MiB、10 分钟。较长的演唱请分段导入。
- 练习记录在当前浏览器内保存指标和笔记，不保存录音。切换浏览器或端口后，记录会分开显示。清除浏览器数据前可导出记录 JSON。
- **`.vtrace` 工程包含音频**，分享前请确认录音内容。选区点评可单独导出为 HTML，逐字歌词可导出为 LRC。

## 仓库内容

| 文件 | 用途 |
| --- | --- |
| [index.html](index.html) | 界面、音频分析 Worker、练习记录和导出功能 |
| [backend/server.py](backend/server.py) | 本机 HTTP 服务、媒体解码和处理接口 |
| [backend/models.py](backend/models.py) | 模型下载、加载、人声分离与歌词识别 |
| [windows/setup.py](windows/setup.py) | Windows 启动器调用的依赖安装与自检脚本 |
| `VoiceTrace.exe` | 预编译的 Windows 启动器，当前仓库未包含其构建源码 |

仓库不包含本机 Python 环境、模型权重、缓存和安装日志。
