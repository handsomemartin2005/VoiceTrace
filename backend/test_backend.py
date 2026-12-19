"""Offline API, WAV, input-boundary and timing tests. No model downloads."""
from base64 import b64decode
import http.client
import importlib.util
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
import threading
import unittest
from unittest.mock import patch
import wave

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
import models
from models import LocalModels, split_words
import server
import start


class Endpoints(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sandbox = tempfile.TemporaryDirectory(prefix="vt-portable-", dir=Path(__file__).resolve().parent)
        cls.addClassCleanup(sandbox.cleanup)
        cls.root = Path(sandbox.name)
        for scope in [patch.dict(os.environ), patch.object(tempfile, "tempdir", None),
                      patch.object(models, "ROOT", cls.root)]:
            scope.start()
            cls.addClassCleanup(scope.stop)
        models.configure_storage()
        cls.http = server.LocalHTTP(0, server.ffmpeg_path(), LocalModels())
        cls.url = "http://127.0.0.1:" + str(cls.http.server_port)
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()
        cls.pcm = (b"\x00\x01" + b"\x00\xff") * 8000
        cls.wav = server.wav_bytes(cls.pcm)

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.thread.join(3)

    def req(self, method="GET", path="/api/status", body=None, headers=None):
        client = http.client.HTTPConnection(*self.http.server_address, timeout=15)
        try:
            client.request(method, path, body=body, headers=headers or {})
            resp = client.getresponse()
            payload = resp.read()
            self.assertIsNone(resp.getheader("Access-Control-Allow-Origin"))
            if resp.getheader("Content-Type", "").startswith("application/json"):
                payload = json.loads(payload)
            return resp.status, payload
        finally:
            client.close()

    def upload(self, opts="", blob=None):
        return self.req("POST", "/api/prepare" + opts, self.wav if blob is None else blob,
                        {"Origin": self.url, "Content-Type": "application/octet-stream"})

    def test_status(self):
        code, data = self.req()
        self.assertEqual(code, 200)
        self.assertFalse(data["lyrics"] or data["separate"])
        self.assertEqual(data["maxSeconds"], 600)
        self.assertFalse(data["loading"] or data["busy"])
        self.assertIsInstance(data["notes"], list)
        self.assertIsNone(data["progress"])

    def test_background_ready_and_partial_failure(self):
        gate = threading.Event()
        loaded = threading.Event()
        model = LocalModels()

        def fake_demucs():
            model._report("检查下载", .6)
            loaded.set()
            gate.wait(4)
            raise TimeoutError("Do not include user path or token data")

        with patch.object(self.http, "models", model), patch.object(self.http, "ffmpeg", "ffmpeg"), \
             patch.object(model, "_demucs", fake_demucs), patch.object(model, "_asr", return_value=object()):
            t = model.load(True, "small", background=True)
            try:
                self.assertTrue(loaded.wait(2))
                code, state = self.req()
                self.assertEqual(code, 200)
                self.assertTrue(state["loading"])
                self.assertEqual(state["progress"], .6)
                self.assertEqual(state["stage"], "检查下载")
                self.assertFalse(state["separate"] or state["lyrics"])
                with self.http.busy:
                    model.job("处理音频", .25)
                    state = self.req()[1]
                    self.assertTrue(state["busy"])
                    self.assertEqual(state["progress"], .25)
                self.assertEqual(self.req()[1]["progress"], .6)
            finally:
                gate.set()
                t.join(2)
            state = self.req()[1]
            self.assertFalse(state["loading"] or state["separate"])
            self.assertTrue(state["lyrics"])
            self.assertEqual(len(state["notes"]), 2)
            self.assertNotIn("token", repr(state["notes"]))

    def test_separate_then_transcribe(self):
        if not self.http.ffmpeg:
            self.skipTest("需要 FFmpeg")
        fake = LocalModels()
        fake.demucs, fake.whisper = object(), object()
        stem = self.pcm[::-1]
        words = [dict(text="啊", start=0., end=.92)]
        with patch.object(self.http, "models", fake), patch.object(fake, "vocals", return_value=stem) as vocals, \
             patch.object(fake, "transcribe", return_value=words) as run:
            code, result = self.upload("?separate=1&lyrics=1")
            self.assertEqual(code, 200)
            self.assertTrue(result["separated"] and result["transcribed"])
            self.assertEqual(result["words"], words)
            with wave.open(BytesIO(b64decode(result["originalAudio"])), "rb") as track:
                self.assertEqual(track.readframes(track.getnframes()), self.pcm)
            self.assertNotEqual(result["audio"], result["originalAudio"])
            self.assertEqual(len(vocals.call_args.args[0]), 44100*4)
            run.assert_called_once_with(stem)
            vocals.return_value = b"short"
            code, result = self.upload("?separate=1&lyrics=1")
            self.assertEqual(code, 200)
            self.assertTrue(result["transcribed"] and not result["separated"])
            self.assertNotIn("originalAudio", result)
            run.assert_called_with(self.pcm)

    def test_isolated_process_and_port_file(self):
        # As invoked by the desktop launcher. No browser or model network activity.
        with tempfile.TemporaryDirectory(prefix="voice-test-") as d:
            app = Path(d) / "声迹 测试"
            destination = app / "port.txt"
            (app / "backend").mkdir(parents=True)
            for source in (Path(server.__file__), Path(models.__file__)):
                shutil.copyfile(source, app / "backend" / source.name)
            (app / "index.html").write_text("test", encoding="utf-8")
            outside = Path(d) / "external"
            outside.mkdir()
            env = os.environ.copy()
            for key in ["TMP", "TEMP", "TMPDIR", "HF_HOME", "HF_HUB_CACHE", "TORCH_HOME", "PIP_CACHE_DIR"]:
                env[key] = str(outside)
            with server.LocalHTTP(0, None, LocalModels()) as unused:
                # Pick a currently available non-default port for this subprocess.
                port = unused.server_port
            script = app / "backend" / "server.py"
            child = subprocess.Popen([sys.executable, "-I", "-X", "utf8", str(script),
                                      "--port", str(port), "--port-file", str(destination)], cwd=d,
                                     env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            try:
                for _ in range(150):
                    if destination.exists() or child.poll() is not None:
                        break
                    time.sleep(.05)
                self.assertTrue(destination.exists())
                self.assertEqual(destination.read_bytes(), str(port).encode("ascii"))
                con = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                try:
                    con.request("GET", "/api/status")
                    res = con.getresponse()
                    self.assertEqual(res.status, 200)
                    status = json.loads(res.read())
                    self.assertFalse(status["loading"])
                    self.assertTrue((app / "tmp").is_dir())
                    self.assertTrue((app / "models/torch").is_dir())
                    self.assertTrue((app / "models/huggingface/hub").is_dir())
                    self.assertTrue((app / "cache/pip").is_dir())
                    if status["ffmpeg"]:
                        con.request("POST", "/api/prepare", body=self.wav,
                                    headers={"Origin": "http://127.0.0.1:" + str(port)})
                        res = con.getresponse()
                        self.assertEqual(res.status, 200)
                        self.assertEqual(json.loads(res.read())["duration"], 1.)
                        self.assertEqual(list((app / "tmp").iterdir()), [])
                    self.assertEqual(list(outside.iterdir()), [])
                finally:
                    con.close()
            finally:
                child.terminate()
                child.communicate(timeout=5)

    def test_storage_overrides(self):
        mapping = {"HF_HOME": "models/huggingface", "HF_XET_CACHE": "models/huggingface/xet",
                   "HF_HUB_CACHE": "models/huggingface/hub", "HF_ASSETS_CACHE": "models/huggingface/assets",
                   "HUGGINGFACE_HUB_CACHE": "models/huggingface/hub", "TORCH_HOME": "models/torch",
                   "HUGGINGFACE_ASSETS_CACHE": "models/huggingface/assets", "PIP_CACHE_DIR": "cache/pip",
                   "TMP": "tmp", "TMPDIR": "tmp", "TEMP": "tmp"}
        with patch.dict(os.environ, {key: "external" for key in mapping}), \
             patch.object(tempfile, "tempdir", "external"):
            models.configure_storage()
            for key, subdir in mapping.items():
                self.assertEqual(Path(os.environ[key]), self.root / subdir)
            self.assertEqual(Path(tempfile.gettempdir()), self.root / "tmp")
            with tempfile.NamedTemporaryFile() as fh:
                self.assertEqual(Path(fh.name).parent, self.root / "tmp")

    def test_storage_failure_is_fatal(self):
        with tempfile.TemporaryDirectory() as d:
            forbidden = Path(d) / "tmp"
            forbidden.write_bytes(b"not a directory")
            with self.assertRaisesRegex(OSError, "软件目录不可写"):
                LocalModels(d)
            self.assertEqual(forbidden.read_bytes(), b"not a directory")
            self.assertFalse((Path(d) / "models").exists())

    def test_demucs_explicit_destination(self):
        stub = SimpleNamespace(set_num_threads=lambda n: None)
        stub_audio = SimpleNamespace(hdemucs_high=lambda **kw: None)
        with patch.dict(sys.modules, {"torch": stub, "torchaudio.models": stub_audio}), \
             patch.object(models, "_download_demucs", side_effect=TimeoutError) as get:
            model = LocalModels()
            with self.assertRaises(TimeoutError):
                model._demucs()
            self.assertEqual(get.call_args.args[0], self.root / "models/torch" / models.DEMUCS_ASSET)

    def test_source_pip_destination(self):
        with patch.object(start, "HERE", self.root / "backend"), \
             patch.object(start, "VENV", self.root / "backend/.venv"), \
             patch.object(start, "PYTHON", Path(sys.executable)), \
             patch.object(start.sys, "argv", ["start.py", "--install", "--no-browser"]), \
             patch.object(start.os, "execv"), patch.object(start.subprocess, "call"), \
             patch.object(start.subprocess, "run") as run, patch.dict(os.environ):
            start.main()
            args = run.call_args.args[0]
            self.assertEqual(args[args.index("--cache-dir")+1], str(self.root / "cache/pip"))
            self.assertEqual(os.environ["PIP_CONFIG_FILE"], os.devnull)

    def test_busy_default_port(self):
        # Simulate active port 8765 without disturbing any real listener.
        with patch.object(server, "LocalHTTP", side_effect=[OSError("busy"), object()]) as start:
            server.bind_server(8765, None, LocalModels())
            self.assertEqual([c.args[0] for c in start.call_args_list], [8765, 8766])
        with patch.object(server, "LocalHTTP", side_effect=OSError("busy")) as start:
            with self.assertRaises(OSError):
                server.bind_server(8811, None, LocalModels())
            self.assertEqual(start.call_count, 1)

    def test_weight_download_retries_and_cleanup(self):
        class FakeResponse(BytesIO):
            status = 200
            headers = {"Content-Length": str(1024*1024)}

            def geturl(self):
                return models.DEMUCS_URL

        with tempfile.TemporaryDirectory() as d, patch.object(models.time, "sleep"):
            file = Path(d) / "model.pt"
            messages = []
            emit = lambda *p: messages.append(p)
            with patch.object(models, "urlopen", side_effect=[FakeResponse(b"partial"),
                          TimeoutError(), FakeResponse(bytes(1024*1024))]) as download:
                models._download_demucs(file, emit)
                self.assertEqual(download.call_count, 3)
                self.assertEqual(file.stat().st_size, 1024*1024)
                self.assertEqual(messages[-1][1], 1.)
            with patch.object(models, "urlopen", side_effect=lambda *a, **kw: FakeResponse(b"partial")):
                with self.assertRaises(EOFError):
                    models._download_demucs(file, emit)
                self.assertEqual(file.stat().st_size, 1024*1024)
                self.assertEqual(list(Path(d).iterdir()), [file])

    def test_whisper_cached_snapshot(self):
        if importlib.util.find_spec("tqdm") is None:
            self.skipTest("未安装 tqdm，跳过模型缓存模拟")
        with tempfile.TemporaryDirectory() as d:
            def get(**kw):
                self.assertEqual(kw["repo_id"], "Systran/faster-whisper-small")
                self.assertEqual(Path(kw["cache_dir"]), self.root / "models/huggingface/hub")
                self.assertFalse(kw["token"])
                if kw.get("local_files_only") and not (Path(d) / "model.bin").exists():
                    raise OSError("Cache miss")
                if "tqdm_class" in kw:
                    with kw["tqdm_class"](total=4, name="snapshot") as progress:
                        for name in ["model.bin", "tokenizer.json", "config.json", "vocabulary.txt"]:
                            (Path(d) / name).write_text("sample")
                            progress.update()
                return d
            with patch.dict(sys.modules, {"huggingface_hub": SimpleNamespace(snapshot_download=get)}):
                model = LocalModels()
                self.assertEqual(models._whisper_snapshot("small", model._report), d)
                self.assertEqual(model.status()["progress"], 1.)
                model._report("fresh start")
                self.assertEqual(models._whisper_snapshot("small", model._report), d)
                self.assertEqual(model.status()["stage"], "fresh start")

    def test_word_timestamp_iterator(self):
        try:
            import numpy as np
        except ImportError:
            self.skipTest("未安装 NumPy")
        model = LocalModels()

        def run(pcm, **params):
            self.assertEqual(pcm.dtype, np.float32)
            self.assertEqual(len(pcm), 16000)
            self.assertTrue(params["word_timestamps"])
            self.assertEqual(params["language"], "zh")
            word = SimpleNamespace(word="天空", start=.2, end=.8)
            return iter([SimpleNamespace(words=[word], end=.8)]), None
        model.whisper = SimpleNamespace(transcribe=run)
        self.assertEqual(model.transcribe(self.pcm),
                         [dict(text="天",start=.2,end=.5),dict(text="空",start=.5,end=.8)])
        self.assertEqual(model.status(True)["progress"], .8)

    def test_separation_overlap_add(self):
        try:
            import numpy as np
        except ImportError:
            self.skipTest("未安装 NumPy")
        for size in [3, 8, 79, 80, 81, 149, 150, 151, 1600]:
            src = np.cos(np.arange(size, dtype=np.float32) * .14)
            dst = np.zeros_like(src)
            updates = []
            models._join_stems(dst, 80, np.linspace(0, 1, 10), lambda a, b: src[a:b].copy(),
                               updates.append)
            np.testing.assert_allclose(dst, src, atol=1e-6)
            self.assertEqual(updates[-1], 1.)
            self.assertEqual(updates, sorted(updates))

    def test_static(self):
        for path in ["/backend/server.py", "/../backend/server.py", "/favicon.ico", "/index.html/"]:
            self.assertEqual(self.req(path=path)[0], 404)
        if server.INDEX.is_file():
            for path in ["/", "/index.html"]:
                self.assertEqual(self.req(path=path), (200, server.INDEX.read_bytes()))

    def test_only_loopback_same_origin(self):
        self.assertEqual(self.http.server_address[0], "127.0.0.1")
        self.assertEqual(self.req(headers={"Host": "localhost:1"})[0], 403)
        for origin in [None, "null", "https://example.org"]:
            headers = {"Origin": origin} if origin else {}
            self.assertEqual(self.req("POST", "/api/prepare", self.wav, headers)[0], 403)

    def test_arguments(self):
        self.assertEqual(self.upload("?separate=2")[0], 400)
        self.assertEqual(self.upload("?lyrics=1&lyrics=0")[0], 400)
        self.assertEqual(self.upload("?name=ignored")[0], 400)
        self.assertEqual(self.upload(blob=b"")[0], 413)
        with patch.object(server, "MAX_BYTES", 4096):
            self.assertEqual(self.upload()[0], 413)
        with self.http.busy:
            self.assertEqual(self.upload()[0], 429)

    def test_missing_decoder(self):
        with patch.object(self.http, "ffmpeg", None):
            self.assertEqual(self.upload()[0], 503)

    def test_pcm_roundtrip_and_fallback(self):
        if not self.http.ffmpeg:
            self.skipTest("需要 FFmpeg")
        code, data = self.upload("?separate=1&lyrics=1")
        self.assertEqual(code, 200)
        self.assertFalse(data["separated"] or data["transcribed"])
        self.assertEqual(data["words"], [])
        self.assertEqual(len(data["warnings"]), 2)
        with wave.open(BytesIO(b64decode(data["audio"])), "rb") as track:
            self.assertEqual(track.getparams()[:4], (1, 2, 16000, 16000))
            self.assertEqual(track.readframes(16000), self.pcm)
        self.assertEqual(self.upload(blob=b"not a media file")[0], 422)
        with patch.object(server, "MAX_SECONDS", 1):
            self.assertEqual(self.upload(blob=server.wav_bytes(self.pcm*2))[0], 413)

    def test_character_timing(self):
        word = lambda text,a,b: SimpleNamespace(word=text,start=a,end=b)
        segment = SimpleNamespace(words=[word(" 天后！", 0.1, 1.1),word(" a", 1, 2),
                                         word("!?", 2, 3),word("爱", 3, 9)])
        output = split_words([segment], 4)
        self.assertEqual([(o["text"],o["start"],o["end"]) for o in output],
                         [("天",.1,.6),("后",.6,1.1),("a",1.1,2.),("爱",3.,4.)])


if __name__ == "__main__":
    unittest.main()
