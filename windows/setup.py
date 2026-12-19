"""Stage 2 of the optional Windows install. Invoked by VoiceTrace.exe after opt-in.

    .runtime/Scripts/python.exe -I -X utf8 windows/setup.py MODE

MODE bit 0 selects Whisper, bit 1 selects Demucs. Every mode includes FFmpeg.
No model weights or user audio are read here. Model download is handled by the
loopback backend after the requested packages pass their offline probes.
"""
from __future__ import annotations

import os
from contextlib import contextmanager
from importlib import metadata
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
PYPI = "https://pypi.org/simple"
CPU_INDEX = "https://download.pytorch.org/whl/cpu"

# CPython 3.12 x86-64 wheels. The +cpu suffix also prevents a fallback to CUDA.
# https://pytorch.org/get-started/previous-versions/#v280
# https://docs.astral.sh/uv/guides/integration/pytorch/
# https://pypi.org/project/faster-whisper/1.2.1/
# https://pypi.org/project/imageio-ffmpeg/0.6.0/
STAGES = {
    1: ("FFmpeg 解码", {"imageio-ffmpeg": "0.6.0"}),
    2: ("中文歌词识别", {
        "faster-whisper": "1.2.1", "numpy": "1.26.4", "ctranslate2": "4.6.2",
        "av": "15.1.0", "onnxruntime": "1.23.2", "tokenizers": "0.22.1",
        "huggingface-hub": "0.36.0", "tqdm": "4.67.1",
    }),
    3: ("人声分离", {
        "torch": "2.8.0+cpu", "torchaudio": "2.8.0+cpu", "numpy": "1.26.4",
    }),
}
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
VC_HINT = ("若日志出现 DLL、WinError 126、127 或 1114，请安装或修复微软 "
           "Visual C++ x64 运行库后重试。官方下载 https://aka.ms/vs/17/release/vc_redist.x64.exe")


def log(message):
    print(message, flush=True)


def phase(number):
    data = str(number).encode("ascii")
    for attempt in range(4):
        try:
            (ROOT / "phase.txt").write_bytes(data)
            return
        except PermissionError:
            if attempt == 3:
                raise
            time.sleep(.1)


def wanted(mode):
    return [1] + ([2] if mode & 1 else []) + ([3] if mode & 2 else [])


def installed(number):
    for name, expected in STAGES[number][1].items():
        try:
            current = metadata.version(name)
        except metadata.PackageNotFoundError:
            return False
        if current != expected:
            return False
    return True


def uv_args(number, *, compatibility=False):
    argv = [
        str(ROOT / "uv.exe"), "pip", "install", "--python", sys.executable,
        "--no-config", "--no-progress", "--no-python-downloads",
        "--only-binary", ":all:", "--default-index", PYPI,
    ]
    if number == 3:
        # Route torch and torchaudio to the CPU index. Keep other wheels on PyPI.
        argv.extend(["--index", CPU_INDEX] if compatibility else ["--torch-backend", "cpu"])
    argv.extend(f"{name}=={version}" for name, version in STAGES[number][1].items())
    return argv


def child_env(*, probe=False):
    """Build a private environment rooted at this copy of the application."""
    # Windows environment names are case-insensitive. Remove legacy cache aliases,
    # virtual environments and inherited package indexes. Keep TLS and proxy settings.
    env = {}
    for key, value in os.environ.items():
        name = key.upper()
        if name not in {"UV_NATIVE_TLS", "UV_SYSTEM_CERTS"} and (
                name.startswith(("PIP_", "UV_", "XDG_", "HF_", "HUGGINGFACE_", "HUGGING_FACE_",
                                 "TRANSFORMERS_", "TORCH_", "TORCHINDUCTOR_", "PYTORCH_",
                                 "WHISPER_", "FASTER_WHISPER_", "IMAGEIO_", "TRITON_"))
                or name in {"TEMP", "TMP", "TMPDIR", "FFREPORT", "APPDATA", "LOCALAPPDATA",
                            "HOME", "USERPROFILE", "PYTHONPYCACHEPREFIX", "PYTHONHOME",
                            "PYTHONUSERBASE", "PYTHONPATH", "VIRTUAL_ENV", "CONDA_PREFIX",
                            "SENTENCE_TRANSFORMERS_HOME", "NUMBA_CACHE_DIR", "CUDA_CACHE_PATH"}):
            continue
        env[key] = value
    # uv and pip are configured independently. Temp directories must exist before
    # Windows or tempfile might fall back to another drive.
    paths = {
        "UV_CACHE_DIR": "cache/uv", "UV_PYTHON_INSTALL_DIR": "managed-python",
        "UV_PYTHON_BIN_DIR": "bin", "UV_TOOL_BIN_DIR": "bin", "UV_TOOL_DIR": "tools",
        "UV_CREDENTIALS_DIR": "cache/uv-credentials", "PIP_CACHE_DIR": "cache/pip",
        "TMP": "tmp", "TEMP": "tmp", "TMPDIR": "tmp", "VIRTUAL_ENV": ".runtime",
        "TORCH_HOME": "models/torch", "HF_HOME": "models/huggingface",
        "XDG_CACHE_HOME": "cache", "XDG_DATA_HOME": "cache/data",
        "XDG_CONFIG_HOME": "cache/config", "XDG_STATE_HOME": "cache/state",
        "HOME": "cache/profile", "USERPROFILE": "cache/profile",
        "APPDATA": "cache/profile/Roaming", "LOCALAPPDATA": "cache/profile/Local",
        "PYTHONUSERBASE": "cache/python-user", "PYTHONPYCACHEPREFIX": "cache/bytecode",
    }
    env.update({name: str(ROOT / subdir) for name, subdir in paths.items()})
    env.update(UV_HTTP_TIMEOUT="180", UV_HTTP_RETRIES="3", UV_CONCURRENT_DOWNLOADS="3",
               UV_PYTHON_DOWNLOADS="never", UV_NO_PROGRESS="1", UV_NO_CONFIG="1",
               UV_NO_SYSTEM_CONFIG="1", UV_NO_MODIFY_PATH="1", UV_PYTHON_INSTALL_BIN="0",
               UV_PYTHON_INSTALL_REGISTRY="0", UV_PYTHON_NO_REGISTRY="1",
               UV_KEYRING_PROVIDER="disabled", PIP_CONFIG_FILE=os.devnull,
               PIP_DISABLE_PIP_VERSION_CHECK="1", HF_HUB_DISABLE_TELEMETRY="1",
               HF_HUB_DISABLE_IMPLICIT_TOKEN="1")
    if probe:
        env["HF_HUB_OFFLINE"] = "1"
    return env


def prepare_storage():
    for subdir in ("tmp", "cache/profile", "cache/uv", "cache/pip", "models/torch",
                   "models/huggingface"):
        (ROOT / subdir).mkdir(parents=True, exist_ok=True)


@contextmanager
def probe_environment():
    """Set all locations before importing FFmpeg, Torch or Hugging Face."""
    prepare_storage()
    before, previous_tmp = os.environ.copy(), tempfile.tempdir
    env = child_env(probe=True)
    try:
        for key in before.keys() - env.keys():
            del os.environ[key]
        os.environ.update(env)
        tempfile.tempdir = env["TMPDIR"]
        yield
    finally:
        tempfile.tempdir = previous_tmp
        for key in os.environ.keys() - before.keys():
            del os.environ[key]
        os.environ.update(before)


def run_child(argv, *, probe=False):
    # Pass a sequence to CreateProcess. Never interpolate filenames into a shell.
    prepare_storage()
    return subprocess.run(argv, cwd=ROOT, env=child_env(probe=probe), shell=False,
                          creationflags=NO_WINDOW, stdin=subprocess.DEVNULL,
                          stderr=subprocess.STDOUT, check=False,
                          timeout=240 if probe else 3600).returncode


def install(number):
    label, packages = STAGES[number]
    phase(number)
    if installed(number):
        log(f"{label}依赖已安装，跳过下载。")
        return True
    if not (ROOT / "uv.exe").is_file():
        log("未找到应用目录中的 uv.exe，请关闭启动器后重新打开 VoiceTrace.exe。")
        return False
    log(f"正在安装{label}。所需组件为 " + "、".join(packages) + "。")
    code = run_child(uv_args(number))
    if number == 3 and code == 2:
        log("尝试按 PyTorch 官方 CPU 仓库地址重新解析依赖。")
        code = run_child(uv_args(number, compatibility=True))
    if code:
        domains = "pypi.org、files.pythonhosted.org"
        if number == 3:
            domains += " 和 download.pytorch.org"
        log(f"{label}安装失败，uv 退出码 {code}。请查看上方具体错误。"
            f"网络超时请检查能否访问 {domains}。若文件被占用，请先退出其他声迹进程。"
            "检查磁盘空间后在启动器中重试。已完成的阶段会保留，也可只勾选需要的功能。")
        return False
    return True


def check_ffmpeg(exe):
    result = subprocess.run(
        [os.fspath(exe), "-nostdin", "-hide_banner", "-v", "error", "-f", "lavfi",
         "-i", "anullsrc=r=16000:cl=mono", "-t", "0.1", "-ar", "16000", "-ac", "1",
         "-c:a", "pcm_s16le", "-f", "s16le", "pipe:1"],
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, check=True, env=child_env(probe=True),
        timeout=25, creationflags=NO_WINDOW,
    )
    if len(result.stdout) != 3200:
        raise RuntimeError(f"FFmpeg 静音测试输出 {len(result.stdout)} 字节，应为 3200 字节。")


@probe_environment()
def probe(mode):
    # Same import order as the service. Isolated Python catches native DLL crashes
    # without corrupting the installer or retaining file locks on package files.
    for number in wanted(mode):
        if not installed(number):
            raise RuntimeError(STAGES[number][0] + "版本检查未通过，请重新安装对应组件。")
    log("检查 FFmpeg 音频解码。")
    import imageio_ffmpeg
    check_ffmpeg(imageio_ffmpeg.get_ffmpeg_exe())
    if mode & 2:
        log("检查 PyTorch CPU、人声分离接口和重采样。")
        import numpy as np
        import torch
        import torchaudio.functional as audio
        from torchaudio.models import hdemucs_high
        if torch.version.cuda is not None or not callable(hdemucs_high):
            raise RuntimeError("需要 PyTorch CPU 版和 torchaudio 的 hdemucs_high 接口。")
        test = torch.from_numpy(np.zeros(4410, dtype=np.float32))
        out = audio.resample(test, 44100, 16000)
        if len(out.numpy()) != 1600:
            raise RuntimeError("重采样结果异常。")
    if mode & 1:
        log("检查 Whisper、CTranslate2 CPU INT8 和歌词时间戳依赖。")
        import av
        import ctranslate2
        import numpy as np
        import onnxruntime
        from tokenizers import Tokenizer
        from faster_whisper import WhisperModel
        from huggingface_hub import snapshot_download
        from tqdm.auto import tqdm
        if not all((av, onnxruntime, Tokenizer, WhisperModel, np, snapshot_download, tqdm)):
            raise RuntimeError("中文转写依赖不完整。")
        if "int8" not in ctranslate2.get_supported_compute_types("cpu"):
            raise RuntimeError("当前 CPU 不支持所需的 INT8 转写。请取消勾选歌词识别。")
    log("已通过所选依赖的本地检查。")


def setup(mode):
    prepare_storage()
    log(f"组件、缓存和模型的安装位置为 {ROOT}。")
    log(f"声迹增强依赖准备 · 64 位 Python {sys.version.split()[0]} · "
        f"剩余磁盘空间 {shutil.disk_usage(ROOT).free / 1024**3:.1f} GiB。")
    for number in wanted(mode):
        if not install(number):
            return 3
    phase(4)
    code = run_child([sys.executable, "-I", "-X", "utf8", str(Path(__file__).resolve()),
                      "--probe", str(mode)], probe=True)
    if code:
        log(f"依赖自检失败，退出码 {code}。请查看上方最后一项测试和错误信息。")
        log(VC_HINT)
        log("如果提示缺少文件，可退出启动器，在应用目录将 .runtime 改名后重试。"
            "若只有一个组件失败，可暂时取消勾选该组件。")
        return 4
    log("依赖准备完成。模型权重如有需要，将在本机分析页启动后下载。")
    return 0


def main(argv):
    is_probe = len(argv) == 2 and argv[0] == "--probe"
    if (not is_probe and len(argv) != 1) or argv[-1] not in ("0", "1", "2", "3"):
        log("安装参数无效，请从 VoiceTrace.exe 选择增强功能。")
        return 2
    if (os.name != "nt" or sys.version_info[:2] != (3, 12) or sys.maxsize < 2**32
            or Path(sys.prefix).resolve() != (ROOT / ".runtime").resolve()
            or sys.base_prefix == sys.prefix):
        log("请从 VoiceTrace.exe 启动。需要应用目录内独立的 64 位 Python 3.12 环境。")
        return 2
    mode = int(argv[-1])
    if is_probe:
        probe(mode)
        return 0
    try:
        return setup(mode)
    except subprocess.TimeoutExpired:
        log("准备超时，请检查网络或关闭其他占用资源的软件，再试一次。")
    except OSError as error:
        log(f"无法完成本机安装。{error}")
        log("请检查所选安装盘的剩余空间、安装目录的写入权限，以及启动器是否仍在运行。")
    return 5


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
