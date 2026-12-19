"""Only synthetic identifiers and categorical answers. No audio or model."""
import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import blind_eval as be


def code(i):
    return f"{i:012x}"


def vote(clip, mix="yes", strength="light", color="chest"):
    if mix != "yes":
        strength = color = be.UNKNOWN
    return dict(clip=clip, mix=mix, strength=strength, color=color)


def trial():
    data = dict(kind="synthetic", clips=[])
    a, b = [dict(reviewer=code(i), ratings=[]) for i in (600, 700)]
    preds = {"dev": [], "holdout": []}
    for singer in range(6):
        split = "dev" if singer < 3 else "holdout"
        for j in range(10):
            clip = code(singer * 10 + j)
            # Matched mix and separated excerpts share the same recording code.
            start = (j // 3) * 32000
            data["clips"].append(dict(clip=clip, singer=code(100+singer), song=code(200+singer),
                                      origin=code(300+2*singer+int(j % 3 != 0)),
                                      mode=be.MODES[j % 3], split=split, consent=True,
                                      start=start, end=start + 16000))
            a["ratings"].append(vote(clip, "yes" if j < 6 else "no"))
            if j != 8:
                b["ratings"].append(vote(clip, "unknown" if j == 5 else "yes" if j < 3 else "no"))
            if j != 9:
                preds[split].append(vote(clip, "unknown" if j == 2 else "yes", "strong", "chest"))
    return data, a, b, preds


class BlindEvaluation(unittest.TestCase):
    def setUp(self):
        self.data, self.a, self.b, self.preds = trial()

    def result(self):
        return be.report(self.data, self.a, self.b, self.preds["holdout"], "holdout")

    def test_six_singers_ten_each(self):
        for split in be.SPLITS:
            result = be.report(self.data, self.a, self.b, self.preds[split], split)
            self.assertEqual((result["samples"], result["singers"]), (30, 3))
            self.assertNotIn(code(30), json.dumps(result))
            dry, mix, sep = (result["modes"][x] for x in be.MODES)
            self.assertEqual([x["samples"] for x in (dry, mix, sep)], [12, 9, 9])
            self.assertEqual(dry["predictions_missing"], 3)
            axis = dry["axes"]["mix"]
            self.assertEqual(axis["disputed"], 3)
            self.assertEqual(axis["agreement"], be.rate(9, 12))
            self.assertEqual(axis["coverage"], be.rate(6, 9))
            self.assertEqual(axis["matrix"]["no"], {"no": 0, "yes": 3, "unknown": 3})
            self.assertEqual(axis["classes"]["yes"]["fpr"], be.rate(3, 3))
            self.assertEqual(axis["classes"]["yes"]["fp_per_negative"], be.rate(3, 6))
            self.assertEqual(sep["axes"]["mix"]["uncertain"], 3)
            self.assertEqual(sep["axes"]["mix"]["unrated"], 3)
            self.assertIsNone(sep["axes"]["mix"]["classes"]["yes"]["fpr"]["rate"])
            self.assertEqual(mix["axes"]["strength"]["matrix"]["light"]["strong"], 3)
            self.assertEqual(mix["axes"]["color"]["matrix"]["chest"]["chest"], 3)

    def test_disputed_strength_does_not_erase_color(self):
        self.a["ratings"][30]["strength"] = "strong"
        axes = self.result()["modes"]["dry"]["axes"]
        self.assertEqual(axes["strength"]["disputed"], 1)
        self.assertEqual(axes["color"]["consensus"], 3)
        self.assertEqual(axes["mix"]["consensus"], 9)

    def test_no_listeners_or_predictions(self):
        self.b["ratings"] = []
        self.preds["holdout"] = []
        self.assertIsNone(self.result()["modes"]["dry"]["axes"]["mix"]["agreement"]["rate"])

    def test_isolation(self):
        clips = self.data["clips"]
        for key in ("singer", "song", "origin"):
            with self.subTest(key=key), patch.dict(clips[31], {key: clips[1][key]}):
                with self.assertRaisesRegex(ValueError, key + " crosses"):
                    self.result()
        self.preds["holdout"].append(self.preds["dev"][1])
        with self.assertRaises(ValueError):
            self.result()

    def test_invalid_inputs(self):
        clip = self.data["clips"][0]
        for obj, update in [(self.b, {"reviewer": self.a["reviewer"]}), (clip, {"end": 0}),
                            (clip, {"consent": False}), (clip, {"clip": "private"}),
                            (clip, {"notes": "not allowed"}), (clip, {"start": False}),
                            (self.a["ratings"][0], {"mix": "unknown"}),
                            (self.a["ratings"][0], {"strength": "head"})]:
            with self.subTest(update=update), patch.dict(obj, update), self.assertRaises(ValueError):
                self.result()
        self.b["ratings"].append(self.b["ratings"][0])
        with self.assertRaises(ValueError):
            self.result()
        with self.assertRaises(ValueError):
            be.unique_fields([("x", 1), ("x", 2)])

    def test_freeze_and_private_errors(self):
        with tempfile.TemporaryDirectory() as td:
            private = Path(td)
            for name, value in zip(be.FILES, (self.data, self.a, self.b)):
                (private / name).write_text(json.dumps(value), encoding="utf8")
            self.assertEqual(be.evaluate(private, "freeze")["frozen"], 60)
            with self.assertRaises(FileExistsError):
                be.evaluate(private, "freeze")
            for split in be.SPLITS:
                (private / (split + ".json")).write_text(json.dumps(self.preds[split]), encoding="utf8")
                self.assertEqual(be.evaluate(private, split)["samples"], 30)
            (private / "b.json").write_text("{}", encoding="utf8")
            with self.assertRaisesRegex(ValueError, "Changed inputs"):
                be.evaluate(private, "holdout")
            with patch("sys.argv", ["blind_eval", "holdout", td]), contextlib.redirect_stderr(io.StringIO()) as err:
                self.assertEqual(be.main(), 2)
                self.assertNotIn(td, err.getvalue())
            (private / ".git").mkdir()
            with self.assertRaisesRegex(ValueError, "outside Git"):
                be.evaluate(private, "freeze")


if __name__ == "__main__":
    unittest.main()
