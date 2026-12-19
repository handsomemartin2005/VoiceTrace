"""Only synthetic records. Compare the exact same people and excerpts twice."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from blind_eval import evaluate, FILES, rate
from test_blind_eval import trial, vote
from paired_eval import paired, run


class PairedEvaluation(unittest.TestCase):
    def setUp(self):
        self.data, self.a, self.b, _ = trial()
        keys = [c["clip"] for c in self.data["clips"] if c["split"] == "holdout"]
        self.plan = dict(baseline="b"*40, candidate="c"*40, bands=dict.fromkeys(keys, "middle"))
        self.old = dict(revision=self.plan["baseline"], ratings=[vote(k) for k in keys])
        self.new = dict(revision=self.plan["candidate"], ratings=[vote(k) for k in keys])

    def stats(self):
        return paired(self.data, self.a, self.b, self.plan, self.old, self.new)

    def test_missing_denominators(self):
        result = self.stats()
        self.assertEqual(result["status"], "experimental")
        self.assertEqual(result["samples"], 30)
        self.assertNotIn(self.a["reviewer"], json.dumps(result))
        blank = result["groups"]["dry"]["high"]
        self.assertEqual(blank["samples"], 0)
        self.assertIsNone(blank["axes"]["color"]["baseline"]["classes"]["head"]["f1"]["rate"])
        self.assertEqual(result["groups"]["dry"]["middle"]["regressions"], [])

    def test_abstaining_never_improves_recall(self):
        self.new["ratings"][0] = vote(self.new["ratings"][0]["clip"], "unknown")
        group = self.stats()["groups"]["dry"]["middle"]
        axes = group["axes"]["mix"]
        old, new = (axes[key]["classes"]["yes"] for key in ("baseline", "candidate"))
        self.assertEqual(old["recall"], rate(3, 3))
        self.assertEqual(new["recall"], rate(2, 3))
        self.assertEqual(new["precision"], rate(2, 8))
        self.assertEqual(new["f1"], rate(4, 11))
        self.assertIn(["mix", "yes", "recall"], group["regressions"])

    def test_swaps_and_omissions(self):
        for obj, update in [(self.new, {"ratings": self.new["ratings"][:-1]}),
                            (self.old, {"revision": self.plan["candidate"]}),
                            (self.plan, {"bands": {}}), (self.plan, {"name": "not allowed"})]:
            with patch.dict(obj, update), self.assertRaises(ValueError):
                self.stats()
        with patch.dict(self.data["clips"][-1], singer=self.data["clips"][0]["singer"]):
            with self.assertRaises(ValueError):
                self.stats()

    def test_double_freeze(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            for name, obj in zip((*FILES, "plan.json", "baseline.json", "candidate.json"),
                                 (self.data, self.a, self.b, self.plan, self.old, self.new)):
                (root / name).write_text(json.dumps(obj), encoding="utf8")
            evaluate(root, "freeze")
            run(root, "freeze")
            self.assertEqual(run(root, "compare"), self.stats())
            with self.assertRaises(FileExistsError):
                run(root, "freeze")
            with (root / "plan.json").open("a", encoding="utf8") as f:
                f.write("\n")
            with self.assertRaises(ValueError):
                run(root, "compare")
            (root / "b.json").write_text("{}", encoding="utf8")
            with self.assertRaisesRegex(ValueError, "Blind batch"):
                run(root, "compare")


if __name__ == "__main__":
    unittest.main()
