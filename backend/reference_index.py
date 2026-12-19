"""Offline index queue for authorized, user-selected local references."""
import argparse
import hashlib
from io import BytesIO
import json
import math
from pathlib import Path
import sqlite3
import subprocess
import wave
from uuid import uuid4

if __package__:
    from . import library
else:
    import library

ENGINE = "reference"
VERSION = "melody-1"
SCRIPT = Path(__file__).with_name("reference_features.cjs")
SOURCES = ("dry", "mix", "separated", "manual", "instrumental")
MAX_SECONDS = 600


def bounds(check):
    if not check:
        raise ValueError("Invalid reference metadata")


def signature(item, version):
    bounds(isinstance(item, dict) and set(item) <= {"recordingId", "source", "notes"})
    bounds(type(item.get("recordingId")) is int and item.get("source") in SOURCES)
    manual = item["source"] == "manual"
    bounds(manual == ("notes" in item))
    if manual:
        bounds(isinstance(item["notes"], list) and 0 < len(item["notes"]) <= 6000)
    encoded = json.dumps(item, sort_keys=True, allow_nan=False).encode()
    return version + "-" + hashlib.sha256(encoded).hexdigest()


def pitch_track(notes, duration):
    f0 = [0] * math.ceil(duration * 100)
    last = 0
    for note in notes:
        bounds(isinstance(note, dict) and note.keys() == {"start", "end", "midi"})
        a, b, m = (note[k] for k in ("start", "end", "midi"))
        bounds(all(type(x) in (int, float) and math.isfinite(x) for x in (a, b, m)))
        bounds(last <= a < b <= duration and b - a >= .01 and 0 <= m <= 127)
        i, j = round(a * 100), round(b * 100)
        bounds(i < j)
        f0[i:j] = [round(440 * 2 ** ((m - 69) / 12), 2)] * (j - i)
        last = b
    return f0


def segments(f0):
    """Onset and phrase candidates, in seconds. Zero is the invalid-frame mask."""
    starts, spans = [], []
    first = last = None
    for i, f in enumerate(f0):
        if not f:
            continue
        if last is None or i - last > 25:
            if last is not None:
                spans.append([first / 100, (last + 1) / 100])
            first = i
        if last is None or i - last > 5 or abs(1200 * math.log2(f / f0[last])) > 80:
            if not starts or i / 100 - starts[-1] >= .08:
                starts.append(i / 100)
        last = i
    if last is not None:
        spans.append([first / 100, (last + 1) / 100])
    return starts, spans


def compute(data, item):
    source = item["source"]
    with wave.open(BytesIO(data)) as stream:
        n, rate, channels = stream.getnframes(), stream.getframerate(), stream.getnchannels()
        duration = n / rate
        bounds(0 < duration <= MAX_SECONDS)
        if source == "manual":
            track = pitch_track(item["notes"], duration)
            tempo = None
        elif source == "instrumental":
            track, tempo = [0] * math.ceil(duration * 100), None
        else:
            bounds(stream.getsampwidth() == 2 and channels in (1, 2) and 8000 <= rate <= 96000)
            result = subprocess.run(["node", str(SCRIPT), str(channels), str(rate), source],
                                    input=stream.readframes(n), capture_output=True, check=True,
                                    timeout=300, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            decoded = json.loads(result.stdout)
            track, tempo = decoded["f0"], decoded["beat"]
    starts, spans = segments(track)
    if source == "manual":
        starts = [n["start"] for n in item["notes"]]
    if spans:
        spans[-1][-1] = min(spans[-1][-1], duration)
    return dict(source=source, step=.01, duration=duration, f0=track,
                onsets=starts, sections=spans, beat=tempo)


def reference(db, rid):
    return db.execute("""SELECT f.path,r.sha256,r.byte_count,r.work_id,w.title,r.version,s.permission
        FROM recordings r JOIN works w ON r.work_id=w.id
        JOIN sources s ON r.id=s.recording_id JOIN file_refs f ON r.id=f.recording_id
        WHERE r.id=?""", (rid,)).fetchone()


def process(db, item, version=VERSION):
    key = signature(item, version)
    rid = item["recordingId"]
    reg = reference(db, rid)
    bounds(reg is not None)
    name, digest, size = reg[:3]
    where = "recording_id=? AND engine=? AND version=?"
    args = (rid, ENGINE, key)
    row = db.execute("SELECT state FROM feature_versions WHERE " + where, args).fetchone()
    ticket = uuid4().hex
    try:
        path = Path(name)
        # Validate against the registered content before every reuse. A replaced
        # file is a different recording; do not inherit the old rights grant.
        bounds(size <= 240 * 1024 * 1024 and path.is_absolute() and not name.startswith(("//", "\\\\")))
        bounds(path.resolve(strict=True) == path and path.is_file() and path.stat().st_size == size)
        with path.open("rb") as stream:
            if row == ("ready",):
                bounds(hashlib.file_digest(stream, "sha256").hexdigest() == digest)
                return "reused"
            data = stream.read(size + 1)
        bounds(len(data) == size and hashlib.sha256(data).hexdigest() == digest)
        # Autocommit the pending marker. A stopped process can replay this job.
        db.execute("""INSERT INTO feature_versions(recording_id,engine,version,state,payload)
                      VALUES(?,?,?,'pending',?) ON CONFLICT(recording_id,engine,version)
                      DO UPDATE SET state='pending',payload=excluded.payload""", (*args, ticket))
        payload = json.dumps(compute(data, item), separators=(",", ":"), allow_nan=False)
        with db:
            db.execute("BEGIN IMMEDIATE")
            bounds(reference(db, rid) == reg)
            bounds(db.execute("UPDATE feature_versions SET state='ready',payload=? WHERE " + where +
                              " AND state='pending' AND payload=?", (payload, *args, ticket)).rowcount == 1)
        return "indexed"
    except (OSError, ValueError, EOFError, wave.Error, subprocess.SubprocessError, RuntimeError):
        db.execute("UPDATE feature_versions SET state='failed',payload=NULL WHERE " + where +
                   " AND (payload=? OR (state='ready' AND ?))", (*args, ticket, row == ("ready",)))
        return "failed"


def build(db, plan, version=VERSION):
    bounds(isinstance(plan, list))
    results = []
    for job in plan:
        try:
            results.append(process(db, job, version))
        except (ValueError, TypeError, OverflowError, sqlite3.Error):
            results.append("failed")
    return results


def catalogue(db, plan, version=VERSION):
    """Only export current, verified references. No audio, grant code or local path."""
    out, seen = [], set()
    for item in plan:
        key = signature(item, version)
        rid = item["recordingId"]
        bounds(rid not in seen)
        seen.add(rid)
        reg = reference(db, rid)
        if not reg:
            continue
        row = db.execute("""SELECT payload FROM feature_versions
                          WHERE recording_id=? AND engine=? AND version=? AND state='ready'""",
                         (rid, ENGINE, key)).fetchone()
        if not row:
            continue
        name, digest, size, wid, title, label, permission = reg
        try:
            if library._inspect(name)[1:] != (digest, size):
                continue
        except library.LibraryError:
            continue
        out.append(dict(workId=wid, recordingId=rid, title=title, version=label, sha256=digest,
                        permission=permission, featureVersion=key, **json.loads(row[0])))
    return {"format": "VoiceTrace.Library.1", "recordings": out}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("plan", type=Path)
    cli.add_argument("--export", type=Path)
    args = cli.parse_args()
    try:
        bounds(not str(args.plan).startswith(("//", "\\\\")))
        if args.export:
            bounds(not str(args.export).startswith(("//", "\\\\")))
        plan = json.loads(args.plan.read_text(encoding="utf-8-sig"))
        with library.open_library(args.directory) as db:
            results = build(db, plan)
            print(json.dumps(results))
            if args.export:
                output = catalogue(db, [job for job, state in zip(plan, results) if state != "failed"])
                with args.export.open("x", encoding="utf8") as f:
                    json.dump(output, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            return int("failed" in results)
    except (OSError, TypeError, ValueError, sqlite3.Error, library.LibraryError):
        print("Check the selected local directory, job list and export destination.")
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
