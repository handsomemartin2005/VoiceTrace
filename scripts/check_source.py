"""Run the restored VoiceTrace 2.4 suite on Linux x86-64. Never replace tracked artifacts."""
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
TESTS = {"align", "coach", "dsp", "enhance", "high", "mix_register", "phrases",
         "pitch_guard", "register_axes", "salience", "tech_cues", "tech",
         "vocal_review", "voice_boundary"}
PY = [sys.executable, "-B"]


def run(*args):
    print("+", *args, flush=True)
    subprocess.run(args, cwd=ROOT, check=True)


def check_source(exe):
    if not (ROOT / "build.py").is_file():
        sys.exit("Complete source required. Restore the reviewed source before running this task.")
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is required for the full test suite")
    os.environ.update(OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="1", PYTHONDONTWRITEBYTECODE="1")
    expected = runpy.run_path(str(ROOT / "build.py"))["build"]()
    if (ROOT / "index.html").read_text(encoding="utf-8") != expected:
        sys.exit("index.html is stale. Run python -B build.py without arguments, then review the diff.")
    tests = {f"{stem}_test.js" for stem in TESTS}
    tests.update(item.name for item in ROOT.glob("*_test.js"))
    for test in sorted(tests):
        run("node", test)
    run("node", "probes.cjs", "--check")
    for test in ["section_test.cjs", "studio_test.cjs", "learning/browser_train_test.js"]:
        run("node", test)
    for test in ["windows/test_launcher.py", "windows/test_setup.py",
                 "backend/test_backend.py", "learning/smoke_test.py"]:
        run(*PY, test)
    run(*PY, "windows/build_exe.py", exe)
    run(*PY, "windows/check_exe.py", exe)
    identical = (ROOT / "VoiceTrace.exe").read_bytes() == exe.read_bytes()
    print("Candidate equals tracked EXE:", identical, "(review differences before release)")
    print("Full suite completed. Check skipped cases. Real Windows and model acceptance remain manual.")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as out:
        check_source(Path(out) / "VoiceTrace.exe")
