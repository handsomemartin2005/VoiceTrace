"""Build a review candidate into a NEW directory outside the repository. No publishing."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

from check_source import ROOT, PY, check_source, run


def main():
    if len(sys.argv) != 2:
        sys.exit("Usage: python -B scripts/package_candidate.py NEW_OUTPUT_DIRECTORY")
    out = Path(sys.argv[1]).resolve()
    if out.exists() or out.is_relative_to(ROOT):
        sys.exit("Use a new directory outside the repository")
    if not (ROOT / "build.py").is_file():
        sys.exit("Refusing to package the runtime-only repository. Restore sources first.")
    if subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT):
        sys.exit("Use a clean, reviewed checkout")
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True, cwd=ROOT).strip()
    run(*PY, "scripts/check_project.py")
    out.mkdir(parents=True)
    check_source(out / "VoiceTrace.exe")
    shutil.copyfile(ROOT / "index.html", out / "index.html")
    (out / "COMMIT.txt").write_text(sha + "\n", encoding="ascii")
    bundle = out / "VoiceTrace.zip"
    with zipfile.ZipFile(bundle, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name in ["VoiceTrace.exe", "index.html", "COMMIT.txt"]:
            archive.write(out / name, "VoiceTrace/" + name)
        for name in ["backend/server.py", "backend/models.py", "windows/setup.py"]:
            archive.write(ROOT / name, "VoiceTrace/" + name)
    with zipfile.ZipFile(bundle) as archive:
        if archive.testzip() is not None:
            sys.exit("Archive integrity check failed")
    targets = ["VoiceTrace.exe", "index.html", "VoiceTrace.zip", "COMMIT.txt"]
    hashes = [hashlib.sha256((out / path).read_bytes()).hexdigest() + "  " + path for path in targets]
    (out / "SHA256.txt").write_text("\n".join(hashes) + "\n", encoding="ascii")
    print("Review only. Candidate commit:", sha)


if __name__ == "__main__":
    main()
