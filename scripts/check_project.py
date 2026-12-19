"""Run from the VoiceTrace root, with Python 3.12 and Node 24. No network or writes to Git."""
import argparse
import ast
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
DOCS = [
    "AGENTS.md", "CONTRIBUTING.md", "CHANGELOG.md",
    *(f"docs/{name}.md" for name in ("MAINTAINER_GUIDE", "DEVELOPER_GUIDE", "TASKS",
                                     "ARCHITECTURE", "TESTING", "API")),
    ".github/PULL_REQUEST_TEMPLATE.md", ".github/CODEOWNERS",
    *(f".github/ISSUE_TEMPLATE/{name}.yml" for name in ("analysis", "bug", "feature", "task")),
    ".github/workflows/ci.yml", ".github/workflows/release.yml",
    "scripts/check_project.py", "scripts/check_source.py", "scripts/package_candidate.py",
]
RUNTIME = ["index.html", "VoiceTrace.exe", "backend/server.py", "backend/models.py", "windows/setup.py"]
PRIVATE = re.compile(
    r"(?:^|/)(?:\.env(?:\..*)?|\.runtime|\.venv|managed-python|cache|__pycache__|models|"
    r"uv-pkg|personal|private|node_modules)(?:/|$)|"
    r"\.(?:wav|flac|m4a|mp3|ogg|mp4|webm|mov|aac|opus|avi|mkv|vtrace|log|pem|key|pfx|"
    r"pt|onnx|pth|ckpt|safetensors|zip|7z|rar|lrc|srt|pyc)$", re.I)
BRANCH = r"(?:codex/)?(?:feat|fix|docs|test|chore|refactor|ci|build|revert)/([1-9]\d*)-[a-z0-9]+(?:-[a-z0-9]+)*"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT).decode("utf-8")


def validate_pr(pr):
    base = pr["base"]
    require(base["ref"] == "main", "Base branch must be main")
    branch = re.fullmatch(BRANCH, pr["head"]["ref"])
    require(branch, "Use a task branch, e.g. feat/12-zoom")
    body = (pr.get("body") or "").replace("\r", "")
    closes = re.findall(r"(?im)^Closes[ \t]+#([1-9]\d*)[ \t]*$", body)
    require(closes == [branch[1]], "Use a single Closes #N line matching the branch")
    sha = base["sha"]
    require(re.fullmatch("[a-f0-9]{40}", sha), "Invalid base commit")
    # The initial bootstrap has no AGENTS.md on main yet.
    rule_ref = sha if git("ls-tree", sha, "--", "AGENTS.md") else pr["head"]["sha"]
    require(re.fullmatch("[a-f0-9]{40}", rule_ref), "Invalid rule ref")
    rule_id = git("rev-parse", rule_ref + ":AGENTS.md").strip()
    declared = re.findall(r"(?m)^Rules-Blob:[ \t]+([0-9a-f]{40})[ \t]*$", body)
    require(declared == [rule_id], "Reread the current rules. Expected Rules-Blob: " + rule_id)
    for key in ("rules", "privacy", "tests"):
        require(re.search(r"(?im)^- \[x\][ \t]+.+<!-- vt:" + key + r" -->[ \t]*$", body),
                "Complete PR checklist, keep template marker vt:" + key)
    if git("ls-tree", sha, "--", "build.py"):
        require((ROOT / "build.py").is_file(), "Source build cannot silently revert to runtime-only")
    print("PR metadata OK. Verify assignment and acceptance manually.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--event", type=Path, help="GitHub pull_request event JSON")
    opts = ap.parse_args()
    if opts.event:
        validate_pr(json.loads(opts.event.read_text(encoding="utf-8"))["pull_request"])
    tracked = set(git("ls-files", "-z").split("\0")) - {""}
    for path in sorted(tracked):
        require(not PRIVATE.search(path), "Remove private/generated file from Git index: " + repr(path))
        require(not path.lower().endswith(".exe") or path == "VoiceTrace.exe", "Unexpected executable")
    for path in DOCS + RUNTIME:
        file = ROOT / path
        require(path in tracked and file.is_file() and file.stat().st_size > 0,
                "Missing, empty or untracked required file: " + path)
    require((ROOT / "AGENTS.md").stat().st_size < 32768, "Keep root guide short")
    for path in sorted(tracked):
        if path.endswith(".py"):
            ast.parse((ROOT / path).read_text(encoding="utf-8-sig"), filename=path)
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    require(re.search(r",\s*personal\s*=\s*null\s*;", html), "Expected an empty personal demo")
    require(not re.search(r"data:(?:audio|video)/[^,]{1,100},[a-z0-9/+]{128}", html, re.I),
            "Possible embedded media")
    scripts = re.findall(r"<script\b[^>]*>(.*?)</script\s*>", html, re.I | re.S)
    require(len(scripts) >= 2 and 'id="worker"' in html, "Missing Worker or application")
    for source in scripts:
        subprocess.run(["node", "--check", "-"], input=source.encode(), check=True, cwd=ROOT)
    if {"dsp.js", "app.html", "app.js", "windows/launcher.c", "section.js"} & tracked:
        require("build.py" in tracked, "Partial source restoration. Add build.py and its inputs")
    print("Basic checks passed (Git index paths, working files, JS and Python syntax).")
    print("Source tree present. Run check_source.py too." if "build.py" in tracked else
          "Runtime-only tree. Source tests and candidate builds are unavailable.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, SyntaxError, KeyError, subprocess.CalledProcessError) as exc:
        sys.exit("Check failed: " + str(exc))
