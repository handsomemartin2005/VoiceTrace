<p align="center">
  <img src="docs/ui/voicetrace.svg" width="100%" alt="VoiceTrace 声迹 · 本机声乐分析与练习">
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a>
</p>

<h3 align="center">反复听一句，看清音高的变化。</h3>

**[下载 v2.5.0 运行包](https://github.com/handsomemartin2005/VoiceTrace/releases/download/v2.5.0/VoiceTrace.zip)** · 可直接录唱、检索本地文件夹、标记整首歌的混声候选片段。基础版离线可用。Windows 从 2.1–2.4 升级时请备份工程，关闭旧版及增强服务，运行新 EXE 并选择原安装目录。要回退，请将旧版安装到独立目录。

**VoiceTrace 声迹** 在本机分析你的演唱。沿着音高曲线找到想练的一句，慢放、循环，再听它和前后乐句的衔接。导入参考谱后，还能对照每个音的音高和起拍。

<p align="center">
  <a href="https://github.com/handsomemartin2005/VoiceTrace/archive/refs/heads/main.zip"><strong>下载项目 ZIP</strong></a>　·　
  <a href="#start">第一次练习</a>　·　
  <a href="#setup">本机服务</a>　·　
  <a href="#develop">开发指南</a>　·　
  <a href="https://github.com/handsomemartin2005/VoiceTrace/issues/new/choose">反馈问题</a>
</p>

![唱片档案中的合成示范《暮色航线》，右侧显示波形、选区和分析结果](docs/ui/archive-after.png)

<a id="start"></a>

## 第一次练习 · 听一听最后一个音

**解压项目 ZIP，双击 `index.html`。** 在首页点「导入我的录音」直接查看选段反馈，或点「看 5 秒示范」了解音高曲线。也可以点「唱片档案」跟着下方步骤练习，无需安装 Python、下载模型或打开麦克风。

1. **先听。** 在《暮色航线》里找到已选中的「副歌 01」`00:15–00:20`。点「试听选区」，听最后一个长音在收尾时有没有往下走。
2. **再看。** 点「展开音轨分析」。橙线是示范音高，灰条是参考音符。看右侧最后一个「哆」，约在 `00:19.3`，橙线开始滑向灰条下方。
3. **对照着听。** 拖选最后一个「哆」，点「听选区」，再点「带前后听」。试着把这个音唱平，再故意往下滑一次，比较两种收尾。

![《暮色航线》15 至 20 秒的音高工作台，最后一个哆的音高在收尾时下降](docs/ui/pitch-trace.png)

示范曲线按合成参数绘制，选区点评由本机引擎重算。换成自己的录音时，点击「导入音频」，按录音类型选择「清唱」或「带伴奏」，再选一段约 20 秒的音频。伴奏、和声和噪声都可能影响跟踪结果，建议结合原声复听。

**常用快捷键**　<kbd>Space</kbd> 播放或暂停　·　<kbd>Enter</kbd> 听完整选区　·　<kbd>L</kbd> 循环　·　<kbd>←</kbd> <kbd>→</kbd> 换句　·　<kbd>S</kbd> 收藏

**想直接录一段清唱？** 从首页选择录清唱，或从唱片档案打开「经典版」。在经典版新标签页的「分析台」点「录音」，允许麦克风访问。唱完点「结束并分析」。如果浏览器提示无法录音，请从[本机服务](#setup)打开页面，检查麦克风权限。

## 选择练习方式

| 想做什么 | 从哪里开始 | 使用提示 |
| --- | --- | --- |
| 听一句、看音高和响度、循环跟唱 | **唱片档案** · 打开 `index.html` | 导出选区文本报告。音轨、收藏和课堂作业只在当前页面有效 |
| 录音、逐字复听、对照参考谱、写练习笔记 | 点右上角「**经典版**」 · [预览界面](docs/ui/archive-before.png) | 练习记录、`.vtrace` 工程、HTML 点评和 LRC 歌词 |
| 从视频提取音频、分离人声、识别中文歌词 | **Windows 启动器** 或 [本机服务](#setup) · 在经典版中选择处理方式 | 可选模型首次加载需联网，此后在本机处理 |

- **唱片档案** 接受浏览器能解码的音频，最短 0.1 秒，最大 256 MiB，最长 6 分钟。在「音轨库 → 示例歌单」浏览 32 首歌的音量概览，可选多个本地文件或文件夹按歌名匹配，再点「分析」。歌单不含原曲，匹配仅在当前会话有效。内置示范按唱名同步，导入音频按五秒分段，不自动生成歌词。独立选区不足一秒时只提供回听。
- **经典版** 在新标签页中打开，需重新导入音频。经本机服务处理的媒体每个文件最多 200 MiB、10 分钟。
- **Windows 用户** 解压后运行 `VoiceTrace.exe`，先选安装目录，再按需选择组件。仓库中现有的 EXE 内嵌经典版。要使用上图的唱片档案，请打开 ZIP 中的 `index.html`。

### 离开前，保存你需要的内容

经典版的「练习记录」保留指标和笔记，不保存录音。记录按浏览器和站点来源分开，切换端口后可能看不到原来的记录。清理浏览器数据前可以导出记录 JSON。

> **要保留声音，请用「保存工程」。** 下次从「打开工程」载入 `.vtrace`。工程包含音频，请勿附在公开 Issue 中。反馈问题时可用合成示范复现，并遮住截图中的文件名和私人信息。

<a id="setup"></a>

## 启动本机服务

需要 FFmpeg 解码或可选模型时，可以从源码运行服务。下例使用 Windows PowerShell、Git 和 64 位 Python 3.12。已有源码时，直接进入仓库根目录，从第三行开始。

```powershell
git clone https://github.com/handsomemartin2005/VoiceTrace.git
Set-Location VoiceTrace
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install imageio-ffmpeg==0.6.0
.\.venv\Scripts\python.exe backend/server.py --open
```

服务仅监听 `127.0.0.1`，从端口 `8765` 开始，依次尝试到 `8795`。使用自动打开的页面，或访问终端打印的地址，再点「经典版」。按 <kbd>Ctrl</kbd> + <kbd>C</kbd> 停止服务。

<details>
<summary><strong>可选模型 · 中文歌词识别与人声分离</strong></summary>

先按 <kbd>Ctrl</kbd> + <kbd>C</kbd> 停止服务。按需安装一组或两组依赖，版本与 [Windows 安装脚本](windows/setup.py) 一致。

**Whisper** · 中文歌词识别

```powershell
.\.venv\Scripts\python.exe -m pip install faster-whisper==1.2.1 numpy==1.26.4 ctranslate2==4.6.2 av==15.1.0 onnxruntime==1.23.2 tokenizers==0.22.1 huggingface-hub==0.36.0 tqdm==4.67.1
```

**Hybrid Demucs** · 人声分离（CPU）

```powershell
.\.venv\Scripts\python.exe -m pip install numpy==1.26.4
.\.venv\Scripts\python.exe -m pip install torch==2.8.0+cpu torchaudio==2.8.0+cpu --extra-index-url https://download.pytorch.org/whl/cpu
```

下例同时启用两项。只需要一项时，去掉另一项的启动参数。

```powershell
.\.venv\Scripts\python.exe backend/server.py --open --demucs --whisper small
```

首次加载需要联网下载权重。Whisper 可选 `tiny`, `base`, `small`, `medium` 或 `large-v3`。在经典版顶部查看本机组件状态。

</details>

<a id="develop"></a>

## 从源码开发

仓库已包含可直接打开的网页。改动前端源码后，在仓库根目录运行以下命令，使用无参数构建生成 `index.html`。

```sh
python -B build.py
python -B scripts/check_project.py
```

| 模块 | 源码入口 |
| --- | --- |
| 唱片档案与经典版 | [页面模板](app.html) · [唱片档案](archive.js) · [样式](archive.css) · [经典版](app.js) · [网页构建](build.py) |
| 音高与选区分析 | [分析线程](worker.js) · [信号处理](dsp.js) · [高音与混声](high.js) · [选区重算](section.js) |
| 本机处理与 Windows | [服务](backend/server.py) · [模型](backend/models.py) · [原生启动器](windows/launcher.c) · [EXE 构建](windows/build_exe.py) |

完整回归在 Linux x86-64 或对应 WSL 环境运行 `python -B scripts/check_source.py`。工具链和测试依赖见[测试指南](docs/TESTING.md)。网页构建不会自动更新仓库中的 EXE。

[开发地图](docs/ARCHITECTURE.md) · [接口约定](docs/API.md) · [参与开发](CONTRIBUTING.md) · [变更记录](CHANGELOG.md)
