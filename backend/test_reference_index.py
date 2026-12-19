"""Generated PCM only. Check interruption, invalidation and local export."""
import json
import math
from pathlib import Path
import struct
import tempfile
import time
import unittest
from unittest.mock import patch
import wave

if __package__:
    from . import library, reference_index as idx
else:
    import library
    import reference_index as idx


def fixture(path, hz=220, rate=16000, stereo=False, backing=False):
    with wave.open(str(path), "wb") as stream:
        stream.setparams((2 if stereo else 1, 2, rate, 0, "NONE", ""))
        pcm = bytearray()
        for i in range(rate * 4):
            t = i / rate
            p = 2 * math.pi * hz * (t if t < 2 else 2 + (t - 2) * 1.5)
            x = 6000 * math.sin(p) + 3000 * math.sin(2*p) + 1400 * math.sin(3*p)
            if 1.5 < t < 2:
                x = 0
            if backing:
                x += 380 * math.sin(2 * math.pi * 164.81 * t)
            pcm.extend(struct.pack("<h", int(x)) * (2 if stereo else 1))
        stream.writeframes(pcm)
    return path


class ReferenceIndex(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.plan = []
        self.paths = []
        with library.open_library(self.root) as db:
            for i, source in enumerate(("dry", "mix", "separated", "instrumental", "manual")):
                p = fixture(self.root / f"本机-{i}.wav", 220 + i*55, 44100 if i == 2 else 16000, i == 2, i == 1)
                reg = library.register_file(db, p, title="练习", version=str(i), permission="authorized",
                                            grant_ref="private-grant")
                self.plan.append(dict(recordingId=reg.recording_id, source=source))
                self.paths.append(p)
        self.plan[-1]["notes"] = [dict(start=0, end=1, midi=69), dict(start=2, end=3, midi=71)]

    def test_features_and_versions(self):
        with library.open_library(self.root) as db:
            start = time.monotonic()
            self.assertEqual(idx.build(db, self.plan), ["indexed"] * len(self.plan))
            elapsed = time.monotonic() - start
            loaded = idx.catalogue(db, self.plan)
            self.assertNotIn("private-grant", json.dumps(loaded))
            self.assertNotIn(".wav", json.dumps(loaded))
            self.assertEqual(loaded["format"], "VoiceTrace.Library.1")
            rows = loaded["recordings"]
            self.assertEqual(len(rows), 5)
            for i, r in enumerate(rows[:3]):
                self.assertEqual(r["source"], self.plan[i]["source"])
                self.assertEqual(len(r["f0"]), 400)
                self.assertLess(abs(1200 * math.log2(r["f0"][80] / (220 + i * 55))), 30)
                self.assertEqual(r["f0"][175], 0)
                self.assertGreaterEqual(len(r["sections"]), 2)
                self.assertTrue(any(abs(t - 2) <= .06 for t in r["onsets"]))
                self.assertIn("bpm", r["beat"])
            self.assertFalse(any(rows[3]["f0"]))
            self.assertEqual(rows[4]["f0"][22], 440)
            self.assertEqual(rows[4]["onsets"], [0, 2])
            self.assertEqual(idx.build(db, self.plan), ["reused"] * 5)
            self.plan[4]["notes"][0]["midi"] = 68
            self.assertEqual(idx.build(db, self.plan), ["reused"]*4 + ["indexed"])
            self.assertEqual(idx.build(db, self.plan[-1:], version="next"), ["indexed"])
            print("5 synthetic inputs, cold seconds", round(elapsed, 3),
                  "database bytes", (self.root / library.DB_NAME).stat().st_size)

    def test_resume_and_replacement(self):
        with library.open_library(self.root) as db:
            self.assertEqual(idx.process(db, self.plan[0]), "indexed")
            with patch.object(idx, "compute", side_effect=KeyboardInterrupt):
                with self.assertRaises(KeyboardInterrupt):
                    idx.process(db, self.plan[1])
            self.assertEqual(db.execute("SELECT state FROM feature_versions ORDER BY recording_id").fetchall(),
                             [("ready",), ("pending",)])
        with library.open_library(self.root) as db:
            self.assertEqual(idx.build(db, self.plan[:2]), ["reused", "indexed"])
            fixture(self.paths[0], 333)
            self.assertEqual(idx.build(db, self.plan[:2]), ["failed", "reused"])
            self.assertEqual(len(idx.catalogue(db, self.plan[:2])["recordings"]), 1)
            library.remove_reference(db, self.plan[1]["recordingId"])
            self.assertEqual(idx.catalogue(db, self.plan[:2])["recordings"], [])

    def test_withdrawal_during_extraction(self):
        item = self.plan[0]
        with library.open_library(self.root) as db:
            def withdrawn(*args):
                library.remove_reference(db, item["recordingId"])
                library.register_file(db, self.paths[0], title="练习", version="0", permission="authorized",
                                      grant_ref="private-grant")
                return {}
            with patch.object(idx, "compute", side_effect=withdrawn):
                self.assertEqual(idx.process(db, item), "failed")
            self.assertEqual(db.execute("SELECT count(*) FROM feature_versions").fetchone()[0], 0)

    def test_export_skips_bad_jobs_and_does_not_overwrite(self):
        plan = self.root / "jobs.json"
        plan.write_text(json.dumps([None, self.plan[-1]]), encoding="utf8")
        output = self.root / "catalogue.json"
        with patch("sys.argv", ["index", str(self.root), str(plan), "--export", str(output)]):
            self.assertEqual(idx.main(), 1)
            saved = output.read_bytes()
            self.assertEqual(len(json.loads(saved)["recordings"]), 1)
            self.assertEqual(idx.main(), 2)
            self.assertEqual(output.read_bytes(), saved)

    def test_untrusted_cache_is_not_exported_or_reused(self):
        item = self.plan[3]
        with library.open_library(self.root) as db:
            self.assertEqual(idx.process(db, item), "indexed")
            original = idx.catalogue(db, [item])["recordings"][0]
            self.assertEqual(set(original), {"workId", "recordingId", "title", "version", "sha256",
                                             "permission", "featureVersion", "source", "duration", "step",
                                             "f0", "onsets", "sections", "beat"})
            good = idx.compute(self.paths[3].read_bytes(), item)
            invalid = [dict(good, source="dry"), dict(good, unexpected="synthetic"),
                       dict(good, f0=[440] * 400), dict(good, f0=[False] * 400),
                       dict(good, duration=5), dict(good, onsets=[0]), dict(good, sections=[[1, 2]]),
                       dict(good, beat={"bpm": 120, "offset": 0, "confidence": 1})]
            for bad in [None, "{", "[]", *map(json.dumps, invalid)]:
                db.execute("UPDATE feature_versions SET payload=? WHERE recording_id=?",
                           (bad, item["recordingId"]))
                self.assertEqual(idx.catalogue(db, [item])["recordings"], [])
                self.assertEqual(idx.process(db, item), "indexed")
                self.assertEqual(idx.catalogue(db, [item])["recordings"], [original])
            self.assertEqual(idx.process(db, item), "reused")

    def test_export_withdrawal_during_file_check(self):
        plan = self.plan[3:]
        with library.open_library(self.root) as db, library.open_library(self.root) as other:
            self.assertEqual(idx.build(db, plan), ["indexed", "indexed"])
            inspect = library._inspect

            def withdrawn(path):
                checked = inspect(path)
                if Path(path) == self.paths[-1]:
                    for item in plan:
                        library.remove_reference(other, item["recordingId"])
                return checked

            with patch.object(library, "_inspect", side_effect=withdrawn):
                self.assertEqual(idx.catalogue(db, plan)["recordings"], [])

    def test_numeric_bounds_and_manual_identity(self):
        with library.open_library(self.root) as db:
            auto, manual = self.plan[0], self.plan[-1]
            self.assertEqual(idx.build(db, [auto, manual]), ["indexed", "indexed"])
            auto_data = idx.compute(self.paths[0].read_bytes(), auto)
            manual_data = idx.compute(self.paths[-1].read_bytes(), manual)
            changed = dict(manual_data, f0=[v * 1.01 for v in manual_data["f0"]])
            db.execute("UPDATE feature_versions SET payload=? WHERE recording_id=?",
                       (json.dumps(changed), manual["recordingId"]))
            self.assertEqual(idx.catalogue(db, [manual])["recordings"], [])
            self.assertEqual(idx.process(db, manual), "indexed")
            for change in ({"beat": dict(auto_data["beat"], extra="synthetic")},
                           {"beat": dict(bpm=0, offset=0, confidence=.8)},
                           {"beat": dict(bpm=120, offset=0, confidence=True)},
                           {"step": .02}, {"f0": [0]}, {"f0": [float("nan")] * 400},
                           {"f0": [1600] * 400}, {"sections": [[0, 9]]}, {"onsets": ["synthetic"]}):
                db.execute("UPDATE feature_versions SET payload=? WHERE recording_id=?",
                           (json.dumps(dict(auto_data, **change)), auto["recordingId"]))
                exported = idx.catalogue(db, [auto, manual])["recordings"]
                self.assertEqual([r["source"] for r in exported], ["manual"])
            self.assertEqual(idx.build(db, [auto, manual]), ["indexed", "reused"])

    def test_reuse_cannot_overwrite_a_concurrent_refresh(self):
        item = self.plan[3]
        with library.open_library(self.root) as db, library.open_library(self.root) as other:
            self.assertEqual(idx.process(db, item), "indexed")
            original = idx.cached
            replacement = json.dumps(idx.compute(self.paths[3].read_bytes(), item), indent=2)

            def refreshed(*args):
                features = original(*args)
                other.execute("UPDATE feature_versions SET payload=? WHERE recording_id=?",
                              (replacement, item["recordingId"]))
                return features

            with patch.object(idx, "cached", side_effect=refreshed):
                self.assertEqual(idx.process(db, item), "failed")
            self.assertEqual(idx.process(db, item), "reused")

    def test_bad_job_isolated(self):
        valid = self.plan[-1]
        invalid = [dict(valid, notes=[dict(start=0, end=5, midi=60)]),
                   dict(valid, notes=[dict(start=0, end=4, midi=200)]), {}, None]
        with library.open_library(self.root) as db:
            self.assertEqual(idx.build(db, invalid+[valid]), ["failed"]*4 + ["indexed"])
            with self.assertRaises(ValueError):
                idx.catalogue(db, [valid, valid])


if __name__ == "__main__":
    unittest.main()
