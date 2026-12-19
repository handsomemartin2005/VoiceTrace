"""Private two-listener evaluation. No audio, training or third-party packages."""
from collections import Counter
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

MODES = ("dry", "mix", "separated")
SPLITS = ("dev", "holdout")
AXES = {"mix": ("yes", "no"), "strength": ("strong", "light"),
        "color": ("head", "chest", "balanced")}
UNKNOWN = "unknown"
FILES = ("manifest.json", "a.json", "b.json")
LOCK = "blind-v1.lock"
ID = re.compile("[0-9a-f]{12}")


def require(condition, message="Invalid or unexpected field"):
    if not condition:
        raise ValueError(message)


def fields(row, *keys):
    require(isinstance(row, dict) and row.keys() == set(keys))


def token(value):
    require(isinstance(value, str) and ID.fullmatch(value), "Expected anonymous code")
    return value


def manifest(data):
    fields(data, "kind", "clips")
    require(data["kind"] in ("synthetic", "authorized"))
    require(isinstance(data["clips"], list) and data["clips"], "Empty manifest")
    clips, groups, origins, seen = {}, {}, {}, set()
    for c in data["clips"]:
        fields(c, "clip", "singer", "song", "origin", "start", "end", "mode", "split", "consent")
        key = token(c["clip"])
        require(key not in clips, "Duplicate clip")
        require(c["mode"] in MODES and c["split"] in SPLITS)
        require(c["consent"] is True, "Consent missing or withdrawn")
        require(type(c["start"]) is int and type(c["end"]) is int and 0 <= c["start"] < c["end"])
        for name in ("singer", "song", "origin"):
            group = (name, token(c[name]))
            require(groups.setdefault(group, c["split"]) == c["split"], name + " crosses splits")
        owner = c["singer"], c["song"]
        require(origins.setdefault(c["origin"], owner) == owner, "Inconsistent origin")
        segment = c["origin"], c["mode"], c["start"], c["end"]
        require(segment not in seen, "Duplicate segment")
        seen.add(segment)
        clips[key] = c
    require({c["split"] for c in clips.values()} == set(SPLITS), "Both splits required")
    return clips


def decisions(rows, clips):
    require(isinstance(rows, list))
    result = {}
    for row in rows:
        fields(row, "clip", *AXES)
        key = token(row["clip"])
        require(key in clips and key not in result, "Unknown or duplicate decision")
        for axis, choices in AXES.items():
            require(row[axis] in (*choices, UNKNOWN))
        if row["mix"] != "yes":
            require(row["strength"] == row["color"] == UNKNOWN, "Unexpected mix attributes")
        result[key] = row
    return result


def validate(data, a, b):
    clips = manifest(data)
    for sheet in (a, b):
        fields(sheet, "reviewer", "ratings")
        token(sheet["reviewer"])
    require(a["reviewer"] != b["reviewer"], "Two independent listeners required")
    return clips, decisions(a["ratings"], clips), decisions(b["ratings"], clips)


def rate(n, d):
    return {"n": n, "d": d, "rate": n / d if d else None}


def compare(keys, a, b, pred, axis):
    labels = AXES[axis]
    matrix = {label: {column: 0 for column in (*labels, UNKNOWN)} for label in labels}
    counts = Counter()
    for key in keys:
        x, y = a.get(key), b.get(key)
        # Attribute scores only apply when both listeners hear a mix.
        if axis != "mix" and not (x and y and x["mix"] == y["mix"] == "yes"):
            continue
        counts["eligible"] += 1
        if not x or not y:
            counts["unrated"] += 1
        elif UNKNOWN in (x[axis], y[axis]):
            counts["uncertain"] += 1
        elif x[axis] != y[axis]:
            counts["disputed"] += 1
        else:
            counts["consensus"] += 1
            answer = pred.get(key, {}).get(axis, UNKNOWN)
            matrix[x[axis]][answer] += 1
            counts["decided"] += answer != UNKNOWN
    same = counts["consensus"]
    result = {k: counts[k] for k in ("eligible", "unrated", "uncertain", "disputed", "consensus")}
    result.update(agreement=rate(same, same + counts["disputed"]),
                  coverage=rate(counts["decided"], same), matrix=matrix, classes={})
    for label, row in matrix.items():
        negatives = [v for k, v in matrix.items() if k != label]
        fp = sum(v[label] for v in negatives)
        negatives_n = sum(sum(v.values()) for v in negatives)
        attempts = negatives_n - sum(v[UNKNOWN] for v in negatives)
        result["classes"][label] = {
            "support": sum(row.values()),
            "coverage": rate(sum(row.values()) - row[UNKNOWN], sum(row.values())),
            "fpr": rate(fp, attempts),
            "fp_per_negative": rate(fp, negatives_n),
        }
    return result


def report(data, a, b, predictions, split):
    require(split in SPLITS)
    clips, first, second = validate(data, a, b)
    selected = {k: c for k, c in clips.items() if c["split"] == split}
    predicted = decisions(predictions, selected)
    output = {"kind": data["kind"], "split": split, "samples": len(selected),
              "singers": len({c["singer"] for c in selected.values()}), "modes": {}}
    for mode in MODES:
        keys = [k for k, c in selected.items() if c["mode"] == mode]
        output["modes"][mode] = {
            "samples": len(keys),
            "predictions_missing": sum(k not in predicted for k in keys),
            "axes": {axis: compare(keys, first, second, predicted, axis) for axis in AXES},
        }
    return output


def unique_fields(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "Duplicate field")
    return obj


def evaluate(folder, task):
    root = folder.resolve(strict=True)
    require(root.is_dir() and all(not (p / ".git").exists() for p in (root, *root.parents)),
            "Private directory outside Git required")

    def read(name):
        p = root / name
        require(p.resolve(strict=True).parent == root and not p.is_symlink())
        return p.read_bytes()

    raw = [read(name) for name in FILES]
    digest = hashlib.sha256(b"blind-v1\0" + b"\0".join(raw)).hexdigest()

    def parse(raw_json):
        return json.loads(raw_json.decode("utf-8-sig"), object_pairs_hook=unique_fields)

    data, a, b = map(parse, raw)
    if task == "freeze":
        clips, _, _ = validate(data, a, b)
        with (root / LOCK).open("x", encoding="ascii") as f:
            f.write(digest)
        return {"kind": data["kind"], "frozen": len(clips)}
    require(read(LOCK) == digest.encode("ascii"), "Changed inputs since freeze")
    return report(data, a, b, parse(read(task + ".json")), task)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=("freeze", *SPLITS))
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    try:
        stats = evaluate(args.folder, args.task)
    except (ValueError, OSError, RecursionError):
        # Never print the offending record, filename or private directory.
        print("Check private inputs, consent, split isolation and freeze status.", file=sys.stderr)
        return 2
    print(json.dumps(stats, indent=2, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
