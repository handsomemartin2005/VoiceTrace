"""Offline checks for the Windows second-stage installer.

Run python windows/test_setup.py -v from the extracted source. No package is
installed, no model is downloaded, and the user's environment is never modified.
"""
from contextlib import redirect_stdout
import importlib.util
import io
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("voicetrace_setup", Path(__file__).with_name("setup.py"))
app = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(app)


class TestSetup(unittest.TestCase):
    def setUp(self):
        self.temp = self.enterContext(TemporaryDirectory())
        self.base = Path(self.temp) / "中文 用户's & files" / "声迹"
        self.base.mkdir(parents=True)
        self.uv = self.base / "uv.exe"
        self.uv.touch()
        self.enterContext(patch.object(app, "ROOT", self.base))
        self.log = self.enterContext(redirect_stdout(io.StringIO()))
        self.phases = []
        self.commands = []

    def capture(self, args, *, probe=False):
        self.commands.append((args, probe))
        self.phases.append((self.base / "phase.txt").read_bytes())
        return 0

    def test_mode_selection_and_progress_bytes(self):
        for mode, stages in enumerate(([1], [1, 2], [1, 3], [1, 2, 3])):
            self.phases.clear()
            self.commands.clear()
            with self.subTest(mode=mode), patch.object(app, "installed", return_value=False), \
                    patch.object(app, "run_child", side_effect=self.capture):
                self.assertEqual(app.setup(mode), 0)
                self.assertEqual(self.phases, [str(n).encode("ascii") for n in [*stages, 4]])
                for (args, probe), n in zip(self.commands, stages):
                    self.assertFalse(probe)
                    self.assertEqual(args[0], str(self.uv))
                    self.assertEqual(args[args.index("--python")+1], sys.executable)
                    self.assertEqual(args[args.index("--only-binary")+1], ":all:")
                    self.assertIn("https://pypi.org/simple", args)
                    if n == 3:
                        self.assertEqual(args[args.index("--torch-backend")+1], "cpu")
                        self.assertIn("torch==2.8.0+cpu", args)
                        self.assertIn("torchaudio==2.8.0+cpu", args)
                    else:
                        self.assertNotIn("--torch-backend", args)
                    if n == 2:
                        self.assertIn("faster-whisper==1.2.1", args)
                args, probe = self.commands[-1]
                self.assertTrue(probe)
                self.assertEqual(args[-2:], ["--probe", str(mode)])

    def test_offline_restart_skips_uv_but_still_probes(self):
        self.uv.unlink()
        versions = {k:v for _, values in app.STAGES.values() for k, v in values.items()}
        with patch.object(app.metadata, "version", side_effect=versions.__getitem__), \
                patch.object(app, "run_child", side_effect=self.capture):
            self.assertEqual(app.setup(3), 0)
        self.assertEqual(self.phases, [b"4"])
        self.assertTrue(self.commands[0][1])
        self.assertIn("跳过下载", self.log.getvalue())

    def test_missing_and_wrong_version(self):
        with patch.object(app.metadata, "version", side_effect=app.metadata.PackageNotFoundError):
            self.assertFalse(app.installed(1))
        with patch.object(app.metadata, "version", return_value="0.5.0"):
            self.assertFalse(app.installed(1))
        with patch.object(app.metadata, "version", return_value="0.6.0"):
            self.assertTrue(app.installed(1))

    def test_failed_install_does_not_start_probe_or_other_components(self):
        with patch.object(app, "installed", return_value=False), \
                patch.object(app, "run_child", side_effect=[0, 1]) as run:
            self.assertEqual(app.setup(3), 3)
            self.assertEqual(run.call_count, 2)
        self.assertEqual((self.base / "phase.txt").read_bytes(), b"2")
        self.assertIn("中文歌词识别安装失败", self.log.getvalue())
        self.assertIn("pypi.org", self.log.getvalue())

    def test_probe_failure_never_returns_ready(self):
        with patch.object(app, "installed", return_value=True), \
                patch.object(app, "run_child", return_value=3221225781):
            self.assertEqual(app.setup(3), 4)
        self.assertIn("Visual C++", self.log.getvalue())

    def test_cpu_index_compatibility(self):
        with patch.object(app, "installed", return_value=False), \
                patch.object(app, "run_child", side_effect=[2, 0]) as run:
            self.assertTrue(app.install(3))
        args = run.call_args_list[1].args[0]
        self.assertIn("https://download.pytorch.org/whl/cpu", args)
        self.assertNotIn("--torch-backend", args)
        self.assertIn("torchaudio==2.8.0+cpu", args)

    def test_missing_launcher_helper(self):
        self.uv.unlink()
        with patch.object(app, "installed", return_value=False):
            self.assertFalse(app.install(1))
        self.assertIn("uv.exe", self.log.getvalue())

    def test_rejects_bad_arguments_and_unrelated_interpreter(self):
        with patch.object(app, "setup", side_effect=AssertionError):
            for args in ([], ["4"], ["-1"], ["0", "3"], ["--probe"], ["--probe", "4"]):
                self.assertEqual(app.main(args), 2)
            self.assertEqual(app.main(["0"]), 2)

    def test_uv_runs_without_a_shell_and_respects_unicode(self):
        argv = app.uv_args(1)
        with patch.dict(os.environ, {"UV_INDEX": "http://invalid.invalid", "PIP_TARGET": "foo"}), \
                patch.object(subprocess, "run", return_value=SimpleNamespace(returncode=0)) as run:
            self.assertEqual(app.run_child(argv), 0)
        self.assertEqual(run.call_args.args[0][0], str(self.uv))
        self.assertIs(run.call_args.kwargs["shell"], False)
        self.assertNotIn("UV_INDEX", run.call_args.kwargs["env"])
        self.assertNotIn("PIP_TARGET", run.call_args.kwargs["env"])
        self.assertEqual(app.child_env(probe=True)["HF_HUB_OFFLINE"], "1")

    def test_all_cache_and_runtime_paths_override_inherited_drive(self):
        expected = {
            "UV_CACHE_DIR": "cache/uv", "UV_PYTHON_INSTALL_DIR": "managed-python",
            "UV_PYTHON_BIN_DIR": "bin", "UV_TOOL_BIN_DIR": "bin", "UV_TOOL_DIR": "tools",
            "PIP_CACHE_DIR": "cache/pip", "TMP": "tmp", "TEMP": "tmp", "TMPDIR": "tmp",
            "TORCH_HOME": "models/torch", "HF_HOME": "models/huggingface",
            "XDG_CACHE_HOME": "cache", "APPDATA": "cache/profile/Roaming",
            "LOCALAPPDATA": "cache/profile/Local", "USERPROFILE": "cache/profile",
        }
        stale = {
            "HF_HUB_CACHE", "HUGGINGFACE_HUB_CACHE", "HF_XET_CACHE", "HF_ASSETS_CACHE",
            "HF_TOKEN_PATH", "HF_DATASETS_CACHE", "TORCH_EXTENSIONS_DIR", "TORCH_MODEL_ZOO",
            "PYTORCH_PRETRAINED_BERT_CACHE", "TRANSFORMERS_CACHE", "PYTORCH_TRANSFORMERS_CACHE",
            "SENTENCE_TRANSFORMERS_HOME", "UV_CONFIG_FILE", "PIP_TARGET", "IMAGEIO_FFMPEG_EXE",
            "WHISPER_CACHE_DIR", "PYTHONHOME", "CONDA_PREFIX",
        }
        source = r"C:\Users\原 用户\AppData\旧缓存"
        old = {name: source for name in set(expected) | stale}
        old.update(UV_PYTHON_INSTALL_REGISTRY="1", UV_PYTHON_INSTALL_BIN="1",
                   UV_NO_CONFIG="0", UV_NO_MODIFY_PATH="0", UV_NO_SYSTEM_CONFIG="0",
                   HTTPS_PROXY="https://example.invalid", UV_NATIVE_TLS="1")
        with patch.dict(os.environ, old):
            for checking in (False, True):
                with self.subTest(probe=checking):
                    env = app.child_env(probe=checking)
                    for key, suffix in expected.items():
                        self.assertEqual(Path(env[key]), self.base / suffix)
                    self.assertFalse(stale.intersection(env))
                    self.assertNotIn(source, env.values())
                    for k in ("UV_NO_CONFIG", "UV_NO_SYSTEM_CONFIG", "UV_NO_MODIFY_PATH",
                              "UV_PYTHON_NO_REGISTRY", "PIP_DISABLE_PIP_VERSION_CHECK"):
                        self.assertEqual(env[k], "1")
                    self.assertEqual(env["UV_PYTHON_INSTALL_REGISTRY"], "0")
                    self.assertEqual(env["UV_PYTHON_INSTALL_BIN"], "0")
                    self.assertEqual(env["PIP_CONFIG_FILE"], os.devnull)
                    self.assertEqual(env["HTTPS_PROXY"], old["HTTPS_PROXY"])
                    self.assertEqual(env["UV_NATIVE_TLS"], "1")
                    self.assertEqual(env.get("HF_HUB_OFFLINE"), "1" if checking else None)
            self.assertEqual(os.environ["HF_HOME"], source)

    def test_real_child_tempfile_in_selected_directory(self):
        script = (
            "import os, tempfile; from pathlib import Path; "
            "root = Path.cwd(); "
            "assert Path(tempfile.gettempdir()) == root/'tmp'; "
            "assert Path(os.environ['HF_HOME']) == root/'models'/'huggingface'; "
            "assert Path(os.environ['TORCH_HOME']) == root/'models'/'torch'; "
            "assert 'HF_HUB_CACHE' not in os.environ; "
            "f = tempfile.NamedTemporaryFile(); "
            "assert Path(f.name).parent == root/'tmp'; f.close()"
        )
        with patch.dict(os.environ, {"TMPDIR": r"C:\cache", "HF_HUB_CACHE": r"C:\hub"}):
            for checking in (False, True):
                self.assertEqual(app.run_child([sys.executable, "-I", "-B", "-c", script],
                                               probe=checking), 0)
        self.assertEqual(list((self.base / "tmp").iterdir()), [])

    def test_probe_resets_old_tempfile_cache_and_restores_environment(self):
        stale = r"C:\Users\test\温度"
        def ffmpeg_exe():
            self.assertEqual(Path(tempfile.gettempdir()), self.base / "tmp")
            self.assertEqual(Path(os.environ["HF_HOME"]), self.base / "models/huggingface")
            self.assertEqual(Path(os.environ["TORCH_HOME"]), self.base / "models/torch")
            self.assertEqual(os.environ["HF_HUB_OFFLINE"], "1")
            self.assertNotIn("HUGGINGFACE_HUB_CACHE", os.environ)
            return "fake-app-ffmpeg"
        with patch.dict(os.environ, {"HF_HOME": stale, "HUGGINGFACE_HUB_CACHE": stale}), \
                patch.object(tempfile, "tempdir", stale), \
                patch.object(app, "installed", return_value=True), \
                patch.dict(sys.modules, {"imageio_ffmpeg": SimpleNamespace(get_ffmpeg_exe=ffmpeg_exe)}), \
                patch.object(subprocess, "run", return_value=SimpleNamespace(stdout=b"")) as run:
            with self.assertRaises(RuntimeError):
                app.probe(0)
            self.assertEqual(Path(run.call_args.kwargs["env"]["TEMP"]), self.base / "tmp")
            self.assertEqual(os.environ["HF_HOME"], stale)
            self.assertEqual(os.environ["HUGGINGFACE_HUB_CACHE"], stale)
            self.assertEqual(tempfile.tempdir, stale)

    @unittest.skipUnless(shutil.which("uv"), "uv is not available in PATH")
    def test_real_uv_cache_directory_offline(self):
        app.prepare_storage()
        with patch.dict(os.environ, {"UV_CACHE_DIR": r"C:\Users\stale\cache"}):
            cache = subprocess.check_output([shutil.which("uv"), "cache", "dir", "--offline"],
                                            cwd=self.base, env=app.child_env(), text=True,
                                            encoding="utf-8", stderr=subprocess.STDOUT)
        self.assertEqual(Path(cache.strip().splitlines()[-1]), self.base / "cache/uv")

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg is not available in PATH")
    def test_actual_ffmpeg_output(self):
        # The real local FFmpeg executable is used. No media or model is required.
        exe = shutil.which("ffmpeg")
        with patch.object(app, "installed", return_value=True), \
                patch.dict(sys.modules, {"imageio_ffmpeg": SimpleNamespace(get_ffmpeg_exe=lambda: exe)}):
            app.probe(0)
        self.assertIn("已通过", self.log.getvalue())

    def test_short_pcm_output_is_rejected(self):
        with patch.object(subprocess, "run", return_value=SimpleNamespace(stdout=b"")):
            with self.assertRaises(RuntimeError):
                app.check_ffmpeg("ffmpeg")


if __name__ == "__main__":
    unittest.main()
