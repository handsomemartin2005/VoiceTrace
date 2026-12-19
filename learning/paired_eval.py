"""Paired descriptive review of a frozen M14 batch. Never authorizes a release."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

from blind_eval import (AXES, FILES, LOCK, MODES, UNKNOWN, compare, decisions, fields,
                        rate, require, unique_fields, validate)

BANDS = ("low", "middle", "high", "unknown")
POLICY = "paired-v1/absolute-loss-0"
PLAN_LOCK = "paired-v1.lock"


def scores(axis):
    matrix = axis["matrix"]
    for label, row in matrix.items():
        tp = row[label]
        predicted = sum(values[label] for values in matrix.values())
        actual = sum(row.values())
        axis["classes"][label].update(
            precision=rate(tp, predicted), recall=rate(tp, actual),
            f1=rate(2 * tp, predicted + actual))
    return axis


def compare_group(keys, listeners, versions):
    result = {"samples": len(keys), "axes": {}, "regressions": [], "incomplete": []}
    for name in AXES:
        pair = [scores(compare(keys, *listeners, pred, name)) for pred in versions]
        old, new = pair
        result["axes"][name] = {"baseline": old, "candidate": new}
        for label in AXES[name]:
            for metric in ("coverage", "precision", "recall", "f1", "fp_per_negative"):
                a, b = [r["classes"][label][metric]["rate"] for r in pair]
                item = [name, label, metric]
                if a is None or b is None:
                    result["incomplete"].append(item)
                elif (b > a if metric == "fp_per_negative" else b < a):
                    result["regressions"].append(item)
    return result


def check_plan(plan, clips):
    fields(plan, "bands", "baseline", "candidate")
    for key in ("baseline", "candidate"):
        require(isinstance(plan[key], str) and re.fullmatch("[0-9a-f]{40}", plan[key]))
    require(plan["baseline"] != plan["candidate"])
    selected = {k: c for k, c in clips.items() if c["split"] == "holdout"}
    bands = plan["bands"]
    require(isinstance(bands, dict) and selected.keys() == bands.keys())
    require(all(b in BANDS for b in bands.values()))
    return selected


def paired(data, a, b, plan, baseline, candidate):
    clips, first, second = validate(data, a, b)
    selected = check_plan(plan, clips)
    models = []
    for side, answers in (("baseline", baseline), ("candidate", candidate)):
        fields(answers, "revision", "ratings")
        require(answers["revision"] == plan[side])
        # No silent removal of difficult examples. Missing answers are
        # represented by an explicit unknown on the same set of clip IDs.
        pred = decisions(answers["ratings"], selected)
        require(pred.keys() == selected.keys(), "Different denominators")
        models.append(pred)
    result = {"policy": POLICY, "kind": data["kind"], "split": "holdout",
              "samples": len(selected), "groups": {}, "status": "maintainer_review"}
    for mode in MODES:
        result["groups"][mode] = {}
        for band in BANDS:
            keys = [k for k, c in selected.items() if c["mode"] == mode and plan["bands"][k] == band]
            group = compare_group(keys, (first, second), models)
            result["groups"][mode][band] = group
            if group["regressions"] or (band != "unknown" and group["incomplete"]):
                result["status"] = "experimental"
    if data["kind"] != "authorized" or UNKNOWN in plan["bands"].values():
        result["status"] = "experimental"
    return result


def run(root, task):
    root = root.resolve(strict=True)
    require(root.is_dir() and all(not (p / ".git").exists() for p in (root, *root.parents)))

    def read(name):
        p = root / name
        require(p.resolve(strict=True).parent == root and not p.is_symlink())
        return p.read_bytes()

    def parse(raw):
        return json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique_fields)

    raw = [read(name) for name in FILES]
    original = hashlib.sha256(b"blind-v1\0" + b"\0".join(raw)).hexdigest().encode("ascii")
    require(read(LOCK) == original, "Blind batch changed")
    data, a, b = map(parse, raw)
    raw_plan = read("plan.json")
    plan = parse(raw_plan)
    clips, _, _ = validate(data, a, b)
    selected = check_plan(plan, clips)
    stamp = hashlib.sha256(POLICY.encode("ascii") + original + raw_plan).hexdigest()
    if task == "freeze":
        with (root / PLAN_LOCK).open("x", encoding="ascii") as f:
            f.write(stamp)
        return {"kind": data["kind"], "holdout": len(selected), "policy": POLICY}
    require(task == "compare" and read(PLAN_LOCK) == stamp.encode("ascii"))
    return paired(data, a, b, plan, parse(read("baseline.json")), parse(read("candidate.json")))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=("freeze", "compare"))
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    try:
        result = run(args.folder, args.task)
    except (OSError, ValueError, RecursionError):
        print("Check the blind batch, comparison plan, revisions and frozen IDs.", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
