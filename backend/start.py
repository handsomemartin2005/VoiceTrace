"""Set up optional local tools only when --install is explicitly requested."""
import argparse
from pathlib import Path
import os
import platform
import subprocess
import sys
import venv

HERE = Path(__file__).resolve().parent
if __name__ == "__main__":
    sys.path.insert(0, str(HERE))
from models import configure_storage

VENV = HERE / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def main():
    p = argparse.ArgumentParser(description="启动本地音轨处理。安装选项会联网。")
    p.add_argument("--install", action="store_true", help="在 backend/.venv 中安装所选依赖")
    p.add_argument("--enhanced", action="store_true", help="启用中文识别和人声分离")
    p.add_argument("--asr-only", action="store_true", help="只启用中文歌词识别")
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--no-browser", action="store_true")
    args = p.parse_args()
    if sys.version_info < (3, 10):
        p.error("需要 Python 3.10 或更高版本，推荐 Python 3.11 或 3.12。")
    try:
        root = configure_storage(HERE.parent)
    except OSError as exc:
        p.error(str(exc))
    if not VENV.resolve().is_relative_to(root):
        p.error("软件运行环境指向外部目录，请在完整解压后的软件目录内安装。")
    if args.install:
        # Disable external pip user/target settings. All downloads belong to this installation.
        os.environ["PIP_CONFIG_FILE"] = os.devnull
        if not PYTHON.is_file():
            venv.create(str(VENV), with_pip=True)
        pip = [str(PYTHON), "-I", "-m", "pip", "--isolated",
               "--cache-dir", str(root / "cache" / "pip"), "install", "--no-user",
               "--disable-pip-version-check"]
        subprocess.run(pip + ["imageio-ffmpeg>=0.5.1,<1"], check=True)
        if args.enhanced or args.asr_only:
            subprocess.run(pip + ["faster-whisper==1.2.1", "numpy>=1.26,<3"], check=True)
        if args.enhanced:
            if platform.system() == "Darwin" and platform.machine() == "x86_64":
                print("Intel Mac 此脚本仅安装中文识别。人声分离需有支持平台的 PyTorch。")
            else:
                index = [] if sys.platform == "darwin" else ["--index-url", "https://download.pytorch.org/whl/cpu"]
                subprocess.run(pip + ["torch==2.8.0", "torchaudio==2.8.0"] + index, check=True)
    executable = str(PYTHON) if PYTHON.is_file() else sys.executable
    cmd = [executable, "-I", "-X", "utf8", str(HERE / "server.py"), "--port", str(args.port)]
    if not args.no_browser:
        cmd += ["--open"]
    if args.enhanced:
        cmd += ["--demucs"]
    if args.enhanced or args.asr_only:
        cmd += ["--whisper", "small"]
    if os.name == "nt":
        return subprocess.call(cmd)
    os.execv(executable, cmd)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError:
        print("安装失败，请检查网络、Python 版本和可用空间。仍可直接打开上一级目录的 index.html。", file=sys.stderr)
        sys.exit(1)
    except OSError as exc:
        print(f"软件目录中的安装或启动失败（{exc}）。请检查磁盘空间和目录权限。", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        pass
