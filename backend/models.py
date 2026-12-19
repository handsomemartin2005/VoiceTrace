"""Optional CPU voice separation and Mandarin lyrics. All audio stays local."""
from __future__ import annotations

import errno
import math
import os
from pathlib import Path
import re
import sys
import tempfile
import threading
import time
from urllib.error import URLError
from urllib.request import urlopen

DEMUCS_ASSET = "hdemucs_high_trained.pt"
DEMUCS_URL = "https://download.pytorch.org/torchaudio/models/" + DEMUCS_ASSET
SUPPORTED_ASR = ("tiny", "base", "small", "medium", "large-v3")
ROOT = Path(__file__).resolve().parents[1]


def configure_storage(root=None):
    """Pin all library and temporary paths before importing optional packages.

    A successful write probe is required. Never ask tempfile for a fallback directory.
    The optional root argument allows testing against a throwaway portable installation.
    """
    root = Path(root if root is not None else ROOT).resolve()
    hf = root / "models" / "huggingface"
    temp = root / "tmp"
    cache = root / "cache"
    locations = {
        "TMP": temp, "TEMP": temp, "TMPDIR": temp,
        "TORCH_HOME": root / "models" / "torch",
        "HF_HOME": hf, "HF_HUB_CACHE": hf / "hub",
        "HF_XET_CACHE": hf / "xet", "HF_ASSETS_CACHE": hf / "assets",
        "HUGGINGFACE_HUB_CACHE": hf / "hub", "HUGGINGFACE_ASSETS_CACHE": hf / "assets",
        "XDG_CACHE_HOME": cache, "PIP_CACHE_DIR": cache / "pip",
    }
    for folder in dict.fromkeys(locations.values()):
        try:
            # Also reject junctions that would put downloaded files outside the package.
            if not folder.resolve().is_relative_to(root):
                raise OSError("Directory points outside application root")
            folder.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=folder, prefix=".vt-probe-") as probe:
                probe.write(b"ok")
                probe.flush()
        except OSError as exc:
            raise OSError(f"软件目录不可写或指向外部位置（{folder}）。请将软件移到可写磁盘再启动。") from exc
    os.environ.update({name: str(folder) for name, folder in locations.items()})
    os.environ["HF_TOKEN_PATH"] = str(hf / "token")
    # gettempdir() caches its previous result and may otherwise silently use a system path.
    tempfile.tempdir = str(temp)
    return root


def split_words(segments, duration):
    """Map Whisper words to lyric units. Timings within multi-character words are interpolated."""
    output = []
    last_end = 0
    for segment in segments:
        for word in segment.words or ():
            if word.start is None or word.end is None:
                continue
            if not (math.isfinite(word.start) and math.isfinite(word.end)):
                continue
            parts = re.findall(r"[A-Za-z0-9]+(?:['’][A-Za-z]+)*|[^\W_]", word.word or "")
            begin = max(0, last_end, round(1000 * word.start))
            finish = min(int(1000 * duration), round(1000 * word.end))
            if not parts or finish - begin < len(parts):
                continue
            for i, unit in enumerate(parts, 1):
                end = begin + round((finish - begin) * i / len(parts))
                output.append({"text": unit, "start": (begin if i == 1 else last_end) / 1000,
                               "end": end / 1000})
                last_end = end
    return output


def _reason(exc):
    """Short error categories only. Never pass exception messages, paths or model URLs to the UI."""
    if isinstance(exc, OSError) and exc.errno == errno.ENOSPC:
        return "磁盘空间不足，请清理缓存盘后重试。"
    if isinstance(exc, PermissionError):
        return "无法写入模型缓存，请检查当前用户的目录权限。"
    if isinstance(exc, (ModuleNotFoundError, ImportError)) or getattr(exc, "winerror", 0) in (126, 127, 193, 1114):
        return "组件或运行库没有成功加载，请检查 64 位 Python、增强依赖和微软 VC++ x64 运行库。"
    if isinstance(exc, MemoryError) or "out of memory" in str(exc).lower():
        return "可用内存不足，试试只启用一项增强功能。"
    if (isinstance(exc, (TimeoutError, URLError, ConnectionError, EOFError))
            or "http" in type(exc).__name__.lower() or "timeout" in type(exc).__name__.lower()
            or "EntryNotFound" in type(exc).__name__ or "OfflineMode" in type(exc).__name__):
        return "模型获取未完成，请检查网络和缓存空间，再重新启动增强服务。"
    return "模型加载失败，请核对组件版本和模型缓存，重新启动增强服务。"


def _download_demucs(target, report):
    """Stream the official weight file to a sibling temp file; never cache partial downloads."""
    target.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(1, 4):
        stage = f"人声分离 · 下载 Demucs 权重（第 {attempt} 次）"
        report(stage)
        tmp = None
        try:
            with urlopen(DEMUCS_URL, timeout=40) as source:
                if not source.geturl().lower().startswith("https://") or source.status != 200:
                    raise URLError("Unexpected download response")
                expected = int(source.headers.get("Content-Length") or 0)
                cap = 1024 * 1024 * 1024
                if not 0 <= expected <= cap:
                    raise ValueError("Invalid response size")
                total = 0
                with tempfile.NamedTemporaryFile(dir=target.parent, prefix="demucs-", suffix=".tmp",
                                                 delete=False) as fh:
                    tmp = Path(fh.name)
                    while True:
                        chunk = source.read(1024 * 1024)
                        if not chunk:
                            break
                        total += len(chunk)
                        if total > cap:
                            raise ValueError("Response exceeds model size limit")
                        fh.write(chunk)
                        report(f"{stage} · {total // 1048576} MiB", min(1., total/expected) if expected else None)
                if total < 1024*1024 or (expected and total != expected):
                    raise EOFError("Incomplete model file")
            os.replace(tmp, target)
            return
        except (URLError, TimeoutError, ConnectionError, EOFError):
            if attempt == 3:
                raise
            time.sleep(attempt)
        finally:
            if tmp is not None:
                tmp.unlink(missing_ok=True)


def _join_stems(out, size, fade, infer, progress):
    """Overlap-add over the exact signal duration, including a short final tail."""
    total, overlap = len(out), len(fade)
    if size < 2 * overlap or not overlap:
        raise ValueError("Invalid overlap")
    for pos in range(0, total, size-overlap):
        stop = min(total, pos + size)
        voice = infer(pos, stop)
        if len(voice) != stop - pos:
            raise ValueError("Invalid separated chunk size")
        if pos:
            voice[:overlap] *= fade
        if stop < total:
            voice[-overlap:] *= 1 - fade
        out[pos:stop] += voice
        progress(stop / total)
        if stop == total:
            break


def _whisper_snapshot(name, report, root=None):
    if name not in SUPPORTED_ASR:
        raise ValueError("Unsupported Whisper model")
    from huggingface_hub import snapshot_download
    from tqdm.auto import tqdm

    repo = "Systran/faster-whisper-" + name
    files = ["config.json", "model.bin", "tokenizer.json", "vocabulary.*", "preprocessor_config.json"]
    cache = (root if root is not None else ROOT) / "models" / "huggingface" / "hub"
    kwargs = dict(repo_id=repo, allow_patterns=files, token=False, cache_dir=str(cache))

    def ready(path):
        folder = Path(path)
        return (all((folder / name).is_file() and (folder / name).stat().st_size > 0 for name in files[:3])
                and any(f.is_file() for f in folder.glob("vocabulary.*"))
                and (name != "large-v3" or (folder / "preprocessor_config.json").is_file()))

    # Avoid any Hub call on repeat launches when the local snapshot is complete.
    try:
        local = snapshot_download(local_files_only=True, **kwargs)
        if ready(local):
            return local
    except (OSError, ValueError, RuntimeError):
        pass
    except Exception as exc:
        # Some huggingface_hub versions use a distinct non-OSError for a cache miss.
        if "EntryNotFound" not in type(exc).__name__:
            raise

    class HubProgress(tqdm):
        def __init__(self, *args, **kw):
            # HF 1.x may pass a custom tqdm name not understood by vanilla tqdm.
            kw.pop("name", None)
            kw["disable"] = False
            kw["file"] = sink
            super().__init__(*args, **kw)

        def update(self, n=1):
            result = super().update(n)
            if self.total:
                unit = "字节" if getattr(self, "unit", None) == "B" else "项"
                report(f"中文歌词 · 下载 Whisper {name}（{int(self.n)}/{int(self.total)} {unit}）",
                       min(1., self.n/self.total))
            return result

    report(f"中文歌词 · 下载 Whisper {name}")
    # Hub resumes incomplete blobs and manages its own local snapshot revision.
    with open(os.devnull, "w", encoding="utf-8") as sink:
        path = snapshot_download(tqdm_class=HubProgress, max_workers=2, **kwargs)
    if not ready(path):
        raise EOFError("Whisper snapshot is incomplete")
    return path


class LocalModels:
    def __init__(self, root=None):
        self.root = configure_storage(root)
        self.demucs = None
        self.whisper = None
        self._lock = threading.Lock()
        self._loading = False
        self._notes = []
        self._stage, self._progress = "", None
        self._job_stage, self._job_progress = "", None

    def status(self, busy=False):
        with self._lock:
            job = busy and self._job_stage
            return {"loading": self._loading, "notes": list(self._notes),
                    "stage": self._job_stage if job else self._stage,
                    "progress": self._job_progress if job else self._progress}

    def note(self, message):
        with self._lock:
            self._notes.append(message)
            self._notes = self._notes[-12:]
        if sys.stdout:
            print(message, flush=True)

    def _report(self, stage, progress=None):
        with self._lock:
            self._stage, self._progress = stage, progress

    def job(self, stage="", progress=None):
        with self._lock:
            self._job_stage, self._job_progress = stage, progress

    def _demucs(self):
        import torch
        from torchaudio.models import hdemucs_high

        torch.set_num_threads(min(4, os.cpu_count() or 1))
        # Same source order and checkpoint as torchaudio 2.8 HDEMUCS_HIGH_MUSDB_PLUS.
        # Explicit weights_only loading and a bounded download let the UI report real bytes.
        folder = self.root / "models" / "torch"
        path = folder / DEMUCS_ASSET
        if not path.is_file() or path.stat().st_size < 1024*1024:
            _download_demucs(path, self._report)
        self._report("人声分离 · 正在载入 Demucs 权重")
        net = hdemucs_high(sources=["drums", "bass", "other", "vocals"])
        weights = torch.load(path, map_location="cpu", weights_only=True)
        net.load_state_dict(weights)
        return net.eval().cpu()

    def _asr(self, name):
        from faster_whisper import WhisperModel
        folder = _whisper_snapshot(name, self._report, self.root)
        self._report(f"中文歌词 · 正在载入 Whisper {name}")
        return WhisperModel(str(folder), device="cpu", compute_type="int8", local_files_only=True,
                            cpu_threads=min(4, os.cpu_count() or 1))

    def load(self, enable_demucs, whisper_name, background=False):
        if not enable_demucs and not whisper_name:
            return
        tasks = []
        if enable_demucs:
            tasks.append(("人声分离", "demucs", self._demucs))
        if whisper_name:
            tasks.append(("中文歌词", "whisper", lambda: self._asr(whisper_name)))
        with self._lock:
            if self._loading:
                raise RuntimeError("Models already loading")
            self._loading = True
            self._stage, self._progress = "正在准备增强模型", None

        def run():
            try:
                for title, field, get in tasks:
                    self._report(f"{title} · 正在检查组件与本地缓存")
                    try:
                        value = get()
                        if value is None:
                            raise ValueError("Missing model")
                        setattr(self, field, value)
                        self.note(f"{title}已就绪。")
                    except Exception as exc:
                        self.note(f"{title}未启用（{type(exc).__name__}）。" + _reason(exc))
            finally:
                with self._lock:
                    self._loading = False
                    self._stage, self._progress = "", None

        if background:
            t = threading.Thread(target=run, name="voice-model-loader", daemon=True)
            t.start()
            return t
        run()

    def transcribe(self, mono16):
        import numpy as np
        samples = np.frombuffer(mono16, dtype="<i2").astype(np.float32) / 32768.
        duration = len(samples) / 16000.
        self.job("正在识别中文歌词")
        segments, _ = self.whisper.transcribe(samples, language="zh", task="transcribe",
                                              beam_size=5, word_timestamps=True, vad_filter=False,
                                              condition_on_previous_text=False)

        def track():
            for segment in segments:
                if math.isfinite(segment.end):
                    self.job("正在识别中文歌词", min(1., max(0., segment.end/duration)))
                yield segment

        return split_words(track(), duration)

    def vocals(self, stereo44):
        """Process 8 s chunks, crossfade 1 s overlap and resample the vocal stem to 16 kHz."""
        import numpy as np
        import torch
        import torchaudio.functional as AF

        rate, size, overlap = 44100, 44100 * 8, 44100
        data = np.frombuffer(stereo44, dtype="<i2").reshape(-1, 2).astype(np.float32)
        total = len(data)
        idx = self.demucs.sources.index("vocals")
        with torch.inference_mode():
            mix = torch.from_numpy(data).T.div_(32768.)
            ref = mix.mean(0)
            std, mean = torch.std_mean(ref)
            if not math.isfinite(std.item()) or std.item() < 1e-7:
                raise ValueError("Silent input")
            del ref
            mix.sub_(mean).div_(std)
            out = torch.zeros(total, dtype=torch.float32)
            fade = torch.linspace(0, 1, overlap)

            def infer(pos, stop):
                count = stop - pos
                chunk = mix[:, pos:stop].contiguous()
                if count < size:
                    chunk = torch.nn.functional.pad(chunk, (0, size-count))
                return self.demucs(chunk[None])[0, idx, :, :count].mean(0)

            _join_stems(out, size, fade, infer, lambda p: self.job("正在分离人声", p))
            del mix, data
            out.mul_(std).add_(mean)
            out = AF.resample(out, rate, 16000)
            peak = float(out.abs().max())
            if not math.isfinite(peak) or peak < 1e-7:
                raise ValueError("Invalid stem")
            out.mul_(32767. / max(1., peak))
            return out.round().numpy().astype("<i2").tobytes()
