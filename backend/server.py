"""Optional single-user loopback service for the voice analysis page (Python 3.10+)."""
from __future__ import annotations

import argparse
import base64
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from urllib.parse import parse_qs, urlsplit
import wave
import webbrowser

# `python -I` omits the script's own directory. Add it explicitly, never the launch cwd.
if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from models import LocalModels, SUPPORTED_ASR

MAX_BYTES = 200 * 1024 * 1024
MAX_SECONDS = 600
RATE = 16000
INDEX = Path(__file__).resolve().parents[1] / "index.html"
FORMATS = ("mov,mp4,m4a,3gp,3g2,mj2,mp3,wav,flac,ogg,matroska,webm,aac,"
           "aiff,asf,avi,ac3,amr,opus,flv,mpeg,mpegts,caf,wv")
ALLOWED_MODELS = SUPPORTED_ASR


class MediaError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def ffmpeg_path():
    executable = shutil.which("ffmpeg")
    if not executable:
        try:
            import imageio_ffmpeg
            executable = imageio_ffmpeg.get_ffmpeg_exe()
        except (ImportError, RuntimeError, OSError):
            return None
    return executable


def decode(ffmpeg, source, stereo=False):
    """Read only the first audio stream. Limit format, protocols and output size."""
    if not ffmpeg:
        raise MediaError(503, "未找到 FFmpeg。可安装 imageio-ffmpeg 后重新启动服务。")
    rate, channels = (44100, 2) if stereo else (RATE, 1)
    args = [ffmpeg, "-nostdin", "-v", "error", "-max_alloc", "134217728",
            "-protocol_whitelist", "file", "-format_whitelist", FORMATS,
            "-threads", "2", "-i", str(source), "-t", str(MAX_SECONDS + 1),
            "-map", "0:a:0", "-vn", "-sn", "-dn", "-ac", str(channels),
            "-ar", str(rate), "-c:a", "pcm_s16le", "-f", "s16le", "pipe:1"]
    try:
        pcm = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, check=True, timeout=150,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
    except subprocess.TimeoutExpired:
        raise MediaError(408, "解码超时。请截取较短的音视频再试。") from None
    except (subprocess.CalledProcessError, OSError):
        raise MediaError(422, "解码失败。请确认文件含有可读取的音轨，或先导出为 WAV。") from None
    if len(pcm) > MAX_SECONDS * channels * rate * 2:
        raise MediaError(413, "音轨超过 10 分钟，请先分段。")
    if len(pcm) < rate * channels // 2:
        raise MediaError(422, "音轨少于 0.25 秒，请选择更长的片段。")
    return pcm


def wav_bytes(pcm):
    output = io.BytesIO()
    with wave.open(output, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(pcm)
    return output.getvalue()


def prepare(app, source, separate, lyrics):
    app.models.job("正在解码第一条音轨")
    pcm = original_pcm = decode(app.ffmpeg, source)
    warnings, words = [], []
    separated = False
    models = app.models
    if separate:
        if models.demucs is None:
            warnings.append("分离模型尚未就绪，已保留原音轨。请在增强设置中确认模型状态，准备好后重新导入。")
        else:
            try:
                models.job("正在解码分离所需的双声道音频")
                stereo = decode(app.ffmpeg, source, stereo=True)
                models.job("正在分离人声", 0.)
                try:
                    stem = models.vocals(stereo)
                finally:
                    del stereo
                # The two resamplers can round the final sample count differently.
                if not stem or abs(len(stem) - len(pcm)) > RATE // 5:
                    raise ValueError("duration mismatch")
                pcm = stem[:len(pcm)].ljust(len(pcm), b"\0")
                separated = True
                warnings.append("已提取人声。和声、分离残留及处理造成的音色变化仍会影响判断。")
            except Exception as exc:
                print("Demucs:", type(exc).__name__, file=sys.stderr)
                warnings.append("分离失败，已保留原音轨。可缩短片段后重试。")
    if lyrics:
        if models.whisper is None:
            warnings.append("歌词模型尚未就绪。请手动标字，或待增强模型准备好后重新导入。")
        else:
            try:
                words = models.transcribe(pcm)
                if words:
                    warnings.append("歌词由中文语音模型估计。多字词按时长均分，请核对歌词和字界。")
                else:
                    warnings.append("没有识别到可靠歌词，请手动校对。")
            except Exception as exc:
                print("Whisper:", type(exc).__name__, file=sys.stderr)
                warnings.append("歌词识别失败，仍可手动标字。")
    models.job("正在打包音轨和字界")
    reference = {"originalAudio": base64.b64encode(wav_bytes(original_pcm)).decode("ascii")} if separated else {}
    return {**reference, "audio": base64.b64encode(wav_bytes(pcm)).decode("ascii"),
            "words": words, "warnings": warnings, "duration": len(pcm) / (2 * RATE),
            "separated": separated, "transcribed": bool(words)}


@contextmanager
def one_job(lock):
    if not lock.acquire(blocking=False):
        raise MediaError(429, "上一个音轨仍在处理，请稍后重试。")
    try:
        yield
    finally:
        lock.release()


class LocalHTTP(ThreadingHTTPServer):
    daemon_threads = False
    request_queue_size = 8
    # Windows does not provide POSIX SO_REUSEADDR semantics. Never steal another listener's port.
    allow_reuse_address = os.name != "nt"

    def __init__(self, port, ffmpeg, models):
        self.ffmpeg, self.models = ffmpeg, models
        self.busy = threading.Lock()
        super().__init__(("127.0.0.1", port), Handler)

    def handle_error(self, request, client_address):
        # Never log URLs, uploaded media, transcripts or tracebacks containing paths.
        print("本地请求已中断。", file=sys.stderr)

    def status(self):
        busy = self.busy.locked()
        state = self.models.status(busy)
        return {"ffmpeg": bool(self.ffmpeg),
                "separate": bool(self.ffmpeg) and self.models.demucs is not None,
                "lyrics": bool(self.ffmpeg) and self.models.whisper is not None,
                "maxBytes": MAX_BYTES, "maxSeconds": MAX_SECONDS,
                "busy": busy, **state}


class Handler(BaseHTTPRequestHandler):
    server_version = "LocalAudio"
    sys_version = ""
    timeout = 35

    def log_message(self, *args):
        pass

    def respond(self, code, data, mime="application/json; charset=utf-8"):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.close_connection = True
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def check(self, write=False):
        port = self.server.server_port
        hosts = self.headers.get_all("Host", [])
        if len(hosts) != 1 or hosts[0] not in {f"127.0.0.1:{port}", f"localhost:{port}"}:
            raise MediaError(403, "仅限本机访问。")
        origin = self.headers.get_all("Origin", [])
        if (origin or write) and origin != ["http://" + hosts[0]]:
            raise MediaError(403, "请从本机服务的页面使用此功能。")
        if self.headers.get("Sec-Fetch-Site") not in {None, "same-origin", "none"}:
            raise MediaError(403, "不接受跨站请求。")
        if not self.path.startswith("/") or self.path.startswith("//"):
            raise MediaError(404, "地址不存在。")
        return urlsplit(self.path)

    def do_GET(self):
        try:
            url = self.check()
            if url.path == "/api/status":
                self.respond(200, self.server.status())
            elif url.path in {"/", "/index.html"} and INDEX.is_file():
                self.respond(200, INDEX.read_bytes(), "text/html; charset=utf-8")
            else:
                raise MediaError(404, "地址不存在。")
        except MediaError as err:
            self.respond(err.code, {"error": str(err)})

    def do_POST(self):
        try:
            url = self.check(write=True)
            if url.path != "/api/prepare":
                raise MediaError(404, "地址不存在。")
            args = parse_qs(url.query, keep_blank_values=True)
            if set(args) - {"separate", "lyrics"} or any(v not in (["0"], ["1"]) for v in args.values()):
                raise MediaError(400, "参数须为 separate 或 lyrics，取值 0 或 1。")
            lengths = self.headers.get_all("Content-Length", [])
            if self.headers.get_all("Transfer-Encoding") or len(lengths) != 1:
                raise MediaError(411, "需要明确文件长度。")
            if not re.fullmatch(r"[0-9]{1,12}", lengths[0]):
                raise MediaError(400, "文件长度无效。")
            length = int(lengths[0])
            if length == 0 or length > MAX_BYTES:
                raise MediaError(413, "文件为空或超过 200 MiB。")
            if self.headers.get_content_type() == "multipart/form-data":
                raise MediaError(415, "请直接发送原始音视频文件。")
            with one_job(self.server.busy), tempfile.TemporaryDirectory(
                    prefix="vl-", dir=self.server.models.root / "tmp") as tmp:
                path = Path(tmp) / "source.media"
                self.server.models.job("正在接收本机音视频文件", 0.)
                remaining = length
                with path.open("wb") as out:
                    while remaining:
                        chunk = self.rfile.read(min(remaining, 1024 * 256))
                        if not chunk:
                            raise MediaError(400, "文件传输中断。")
                        out.write(chunk)
                        remaining -= len(chunk)
                        self.server.models.job("正在接收本机音视频文件", 1 - remaining / length)
                result = prepare(self.server, path, args.get("separate") == ["1"],
                                 args.get("lyrics") == ["1"])
            self.respond(200, result)
        except MediaError as err:
            self.respond(err.code, {"error": str(err)})
        except (BrokenPipeError, ConnectionResetError):
            return
        except TimeoutError:
            self.respond(408, {"error": "传输超时。"})
        except Exception as exc:
            print("prepare:", type(exc).__name__, file=sys.stderr)
            self.respond(500, {"error": "本地处理失败，请检查可用磁盘和内存。"})


def bind_server(port, ffmpeg, models):
    last_error = None
    for candidate in (range(8765, 8796) if port == 8765 else (port,)):
        try:
            return LocalHTTP(candidate, ffmpeg, models)
        except OSError as exc:
            last_error = exc
    raise last_error


def write_port(path, port):
    """Publish the actual port only after the socket is listening."""
    path = Path(path)
    path.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="ascii", dir=path.parent,
                                     suffix=".tmp", delete=False) as fh:
        tmp = Path(fh.name)
        fh.write(str(port))
    try:
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def main():
    p = argparse.ArgumentParser(description="本地音轨处理服务，仅监听 127.0.0.1")
    p.add_argument("--port", type=int, default=8765, help="默认 8765")
    p.add_argument("--port-file", type=Path, help="将实际监听端口写入本地 ASCII 文件")
    p.add_argument("--open", action="store_true", help="打开本机网页")
    p.add_argument("--demucs", action="store_true", help="加载 Hybrid Demucs，首次下载权重")
    p.add_argument("--whisper", choices=ALLOWED_MODELS, help="加载中文歌词识别，首次下载权重")
    args = p.parse_args()
    if not (1024 <= args.port <= 65535):
        p.error("端口须在 1024 到 65535 之间。")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "60")
    os.environ.setdefault("HF_HUB_DISABLE_IMPLICIT_TOKEN", "1")
    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
    try:
        models = LocalModels()
    except OSError as exc:
        p.error(str(exc))
    ffmpeg = ffmpeg_path()
    try:
        server = bind_server(args.port, ffmpeg, models)
    except OSError:
        p.error("本机端口不可用，请关闭占用程序或指定其他 --port。")
    with server:
        if not INDEX.is_file():
            print("未找到上一级目录的 index.html，请完整解压软件包。", file=sys.stderr)
        if ffmpeg:
            models.load(args.demucs, args.whisper, background=True)
        else:
            models.note("未找到 FFmpeg。请安装 imageio-ffmpeg 后重新启动。")
        if args.port_file:
            if server.server_port != args.port:
                models.note(f"首选端口不可用，本次改用 {server.server_port}。不同端口的浏览器练习记录分别保存。")
            try:
                write_port(args.port_file, server.server_port)
            except OSError:
                p.error("无法写入本机端口文件，请检查目录权限。")
        url = f"http://127.0.0.1:{server.server_port}/"
        print(url, server.status(), flush=True)
        if args.open:
            threading.Timer(0.3, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
