<p align="center">
  <img src="docs/ui/voicetrace.svg" width="100%" alt="VoiceTrace · Local vocal analysis and practice">
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong>
</p>

<h3 align="center">Hear what changes, one phrase at a time.</h3>

**[Download v2.5.0](https://github.com/handsomemartin2005/VoiceTrace/releases/download/v2.5.0/VoiceTrace.zip)** · Record a take, browse a local folder or mark mixed-voice candidates across a track. The basic app works offline. To upgrade from Windows versions 2.1–2.4, back up projects, exit the previous launcher and service, then select the existing installation folder in the new launcher. Use a separate folder for rollback.

**VoiceTrace** analyzes singing on your computer. Follow the pitch trace to a phrase, slow it down, loop it, then hear it in context. With a reference score, you can also compare pitch and note timing.

<p align="center">
  <a href="https://github.com/handsomemartin2005/VoiceTrace/archive/refs/heads/main.zip"><strong>Download ZIP</strong></a>　·　
  <a href="#start">First practice</a>　·　
  <a href="#setup">Local server</a>　·　
  <a href="#develop">Development</a>　·　
  <a href="https://github.com/handsomemartin2005/VoiceTrace/issues/new/choose">Report an issue</a>
</p>

![Record Archive showing the synthetic Dusk Route demo, waveform and selection analysis](docs/ui/archive-after.png)

<a id="start"></a>

## First practice · Listen to the last note

**Extract the ZIP and open `index.html` in a browser.** Choose **导入我的录音** to import a recording and see feedback on the first segment, or **看 5 秒示范** for a five-second pitch example. For the steps below, open **唱片档案** (Record Archive). These exercises work without Python, model downloads or microphone access.

1. **Listen first.** In *Dusk Route* (暮色航线), the first chorus (副歌 01) is already selected at `00:15–00:20`. Click **试听选区** to play it. Does the last long note dip as it ends?
2. **Follow the trace.** Click **展开音轨分析** to expand the track. The orange line shows the demo pitch. Gray bars mark the reference notes. On the final *do* (哆), the line begins to fall below the bar around `00:19.3`.
3. **Listen in context.** Drag across that last note. Click **听选区** to hear it alone, then **带前后听** to hear the transition. Try singing the note straight, then sliding down deliberately. Compare the two endings.

![Pitch view from 15 to 20 seconds in Dusk Route. The orange trace dips at the end of the final do.](docs/ui/pitch-trace.png)

The demo trace comes from the synthesis parameters. The local engine analyzes the audio in each selection. To try your own voice, click **导入音频** and choose a cappella (**清唱**) or with accompaniment (**带伴奏**). Start with a 20-second clip. Backing tracks, harmonies and noise can affect pitch tracking, so check what you hear against the line.

**Archive shortcuts**　<kbd>Space</kbd> Play or pause · <kbd>Enter</kbd> Play selection · <kbd>L</kbd> Loop · <kbd>←</kbd> <kbd>→</kbd> Change phrase · <kbd>S</kbd> Bookmark

**Want to record a take?** Use the recording option on the home screen or choose **经典版** (Classic) from the archive. In the Classic tab, open **分析台**, click **录音** and allow microphone access. Click **结束并分析** when you finish singing. If recording is unavailable, open the page through the [local server](#setup) and check your microphone permissions.

## Choose a workspace

| What you want to do | Where to start | What to expect |
| --- | --- | --- |
| Loop a phrase, follow pitch and loudness, sing along | **Record Archive** · Open `index.html` | Export the selection as a text report. Tracks, bookmarks and classroom assignments last only for this page session |
| Record, replay syllables, compare a score, take notes | Click **经典版** (Classic) at the top right · [Preview](docs/ui/archive-before.png) | Practice history, `.vtrace` projects, HTML feedback and LRC lyrics |
| Decode video, isolate vocals or transcribe Chinese lyrics | **Windows launcher** or [local server](#setup) · Choose processing options in Classic | Optional models download on first use and run locally |

- **Record Archive** accepts browser-decodable audio at least 0.1 seconds long, up to 256 MiB and six minutes. Open **音轨库 → 示例歌单** for 32 volume profiles. Match local files or a folder by song name and choose **分析** to analyze a track. Recordings are not bundled. Matches last for this session only. Demos show synchronized solfège. Imported tracks use five-second phrases without automatic lyrics. Standalone selections shorter than one second offer playback only.
- **Classic** opens in a separate tab. Import the track again there. The local service accepts up to 200 MiB and 10 minutes per file.
- **On Windows**, run `VoiceTrace.exe` after extraction. Choose an installation folder, then select the components you need. The executable currently in the repository embeds Classic. Open `index.html` from the extracted folder to use the Record Archive shown above.

### Before you close the tab

Practice history (**练习记录**) in Classic stores metrics and notes without the recording. History is separate for each browser and origin, including the port. You can export history as JSON before clearing browser data.

> **To keep the audio, save a project with 保存工程.** Reopen the `.vtrace` file with **打开工程**. Projects contain audio. Keep them out of public issues. When reporting a problem, use a synthesized example and hide file names and personal details in screenshots.

<a id="setup"></a>

## Run the local server

Use the server for FFmpeg decoding or optional models. These commands assume Windows PowerShell, Git and 64-bit Python 3.12. If you already have the source, open the repository root and start at the third line.

```powershell
git clone https://github.com/handsomemartin2005/VoiceTrace.git
Set-Location VoiceTrace
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install imageio-ffmpeg==0.6.0
.\.venv\Scripts\python.exe backend/server.py --open
```

The server listens only on `127.0.0.1`. It tries ports `8765` through `8795` in order. Use the page that opens automatically or the URL printed in the terminal, then click **经典版**. Press <kbd>Ctrl</kbd> + <kbd>C</kbd> to stop the server.

<details>
<summary><strong>Optional models · Chinese lyric transcription and vocal separation</strong></summary>

Press <kbd>Ctrl</kbd> + <kbd>C</kbd> to stop the server. Install either or both groups below. Versions match the [Windows setup script](windows/setup.py).

**Whisper** · Chinese lyric transcription

```powershell
.\.venv\Scripts\python.exe -m pip install faster-whisper==1.2.1 numpy==1.26.4 ctranslate2==4.6.2 av==15.1.0 onnxruntime==1.23.2 tokenizers==0.22.1 huggingface-hub==0.36.0 tqdm==4.67.1
```

**Hybrid Demucs** · Vocal separation (CPU)

```powershell
.\.venv\Scripts\python.exe -m pip install numpy==1.26.4
.\.venv\Scripts\python.exe -m pip install torch==2.8.0+cpu torchaudio==2.8.0+cpu --extra-index-url https://download.pytorch.org/whl/cpu
```

This starts both models. For just one, omit the other flag and its value, if any.

```powershell
.\.venv\Scripts\python.exe backend/server.py --open --demucs --whisper small
```

The first run downloads model weights. Whisper accepts `tiny`, `base`, `small`, `medium` or `large-v3`. Check component status at the top of Classic.

</details>

<a id="develop"></a>

## Development

The repository includes a ready-to-open web page. After editing the frontend sources, run these commands from the repository root. Run the build without arguments to regenerate `index.html`.

```sh
python -B build.py
python -B scripts/check_project.py
```

| Component | Source files |
| --- | --- |
| Record Archive and Classic | [Template](app.html) · [Archive](archive.js) · [Styles](archive.css) · [Classic](app.js) · [Page builder](build.py) |
| Pitch and selection analysis | [Worker](worker.js) · [Signal processing](dsp.js) · [High notes and mixed voice](high.js) · [Selection analysis](section.js) |
| Local processing and Windows | [Server](backend/server.py) · [Models](backend/models.py) · [Native launcher](windows/launcher.c) · [EXE builder](windows/build_exe.py) |

Run the full suite with `python -B scripts/check_source.py` on Linux x86-64 or an equivalent WSL environment. See the [testing guide](docs/TESTING.md) for tools and dependencies. Rebuilding the page leaves the checked-in EXE unchanged.

[Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · *Project guides are in Chinese.*
