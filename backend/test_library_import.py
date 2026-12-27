"""Temporary, generated PCM only. No network, desktop or real media required."""
from pathlib import Path
import json
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

if __package__:
    from . import library_import as ui
    from .test_library import pcm
else:
    import library_import as ui
    from test_library import pcm


SELF = ui.Grant("self_recorded", None, True)
GRANT = ui.Grant("authorized", "synthetic-01", True)


class ImportTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="vt-import-")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.media = self.root / "本机 素材"
        self.media.mkdir()
        index = self.root / "曲库"
        index.mkdir()
        self.db = self.enterContext(ui.library.open_library(index))

    def check_error(self, code, fn, *args):
        with self.assertRaises(ui.Error) as error:
            fn(*args)
        self.assertEqual(error.exception.code, code)

    def add(self, items, grant=SELF):
        rows = ui.preview(self.db, items, grant)
        return ui.register(self.db, rows, grant)

    def test_ten_dedup_versions_reconnect_undo(self):
        songs = [pcm(self.media / f"练习 {i}.wav", i) for i in range(1, 11)]
        before = [p.read_bytes() for p in songs]
        nested = self.media / "不递归"
        nested.mkdir()
        pcm(nested / "不可列出.wav", 99)
        items = [ui.Item(p, p.stem, "初录") for p in ui.folder_files(self.media)]
        self.assertEqual(len(items), 10)
        preview = ui.preview(self.db, items + [items[0]], SELF)
        self.assertIn("重复", preview[-1].status)
        self.assertFalse(ui.library.references(self.db))
        added = ui.register(self.db, preview, SELF)
        self.assertEqual(len(added), 10)
        self.assertFalse(self.add(items, GRANT))
        refs = ui.library.references(self.db)
        self.assertEqual(len(refs), 10)
        one = refs[0]
        rid = one["recording_id"]
        self.assertEqual(one["permission"], "self_recorded")
        version = ui.Item(pcm(self.media / "再录.wav", 12), one["title"], "复录", one["work_id"])
        extra = self.add([version, items[0]], GRANT)
        self.assertEqual(len(extra), 1)
        self.assertEqual(ui.library.references(self.db)[-1]["work_id"], one["work_id"])
        ui.remove(self.db, extra)
        self.assertEqual(ui.library.references(self.db), refs)
        prior = {rid: added[rid]}
        other = self.media / "移动后.wav"
        other.write_bytes(Path(one["path"]).read_bytes())
        self.check_error("permission", ui.reconnect, self.db, prior, other, False)
        self.check_error("mismatch", ui.reconnect, self.db, prior, version.file, True)
        ui.reconnect(self.db, prior, other, True)
        self.check_error("changed", ui.remove, self.db, added)
        self.assertEqual(len(ui.library.references(self.db)), 10)
        ui.remove(self.db, ui.snapshot(self.db))
        self.assertFalse(ui.library.references(self.db))
        self.assertEqual([p.read_bytes() for p in songs], before)
        self.assertTrue(other.exists())

    def test_registration_reads_once_before_lock_and_returns_committed_snapshot(self):
        original = pcm(self.media / "初录.wav", 1)
        changed = pcm(self.media / "预览后改动.wav", 2)
        items = [ui.Item(f, f.stem, "练习") for f in (original, changed)]
        inspect = ui.library._inspect

        def check_unlocked(path):
            self.assertFalse(self.db.in_transaction)
            return inspect(path)

        with patch.object(ui.library, "_inspect", side_effect=check_unlocked) as read:
            rows = ui.preview(self.db, items, GRANT)
            self.assertEqual(read.call_count, 2)
            read.reset_mock()
            pcm(changed, 3)
            added = ui.register(self.db, rows, GRANT)
            self.assertEqual(read.call_count, 2)
            self.assertEqual([Path(call.args[0]) for call in read.call_args_list], [original, changed])
        self.assertIn("已变", rows[1].status)
        self.assertEqual(len(added), 1)
        self.assertEqual(added, ui.snapshot(self.db))
        ui.remove(self.db, added)
        self.assertFalse(ui.snapshot(self.db))
        self.assertTrue(original.exists())

    def test_permission_before_inspection_and_local_only(self):
        item = ui.Item(pcm(self.media / "片段.wav"), "测试", "初录")
        with patch.object(ui.library, "_inspect", side_effect=AssertionError("unexpected audio read")):
            for g in (ui.Grant("", None, True), ui.Grant("member", None, True),
                      ui.Grant("authorized", "", True), ui.Grant("self_recorded", None, False),
                      ui.Grant("authorized", "synthetic", False)):
                self.check_error("permission", ui.preview, self.db, [item], g)
                self.check_error("permission", ui.register, self.db, [ui.Preview(item, "", "a")], g)
        for folder in (r"\\remote.invalid\share", "https://example.invalid", "relative"):
            self.check_error("local_only", ui.folder_files, folder)
        self.check_error("unreadable", ui.folder_files, self.media / "已离线")
        with patch.object(ui.stat, "S_ISLNK", return_value=True):
            self.check_error("link", ui.folder_files, self.media)
            with patch.object(ui.library, "_inspect", side_effect=AssertionError("link followed")):
                self.assertFalse(self.add([item]))

    def test_corrupt_missing_changed_and_retry(self):
        valid = pcm(self.media / "正常.wav")
        damaged = self.media / "损坏.wav"
        damaged.write_bytes(b"not audio")
        absent = self.media / "离线.wav"
        cache = self.media / "protected.qmc0"
        cache.write_bytes(b"invalid")
        items = [ui.Item(f, f.stem, "first") for f in [valid, damaged, absent, cache]]
        rows = ui.preview(self.db, items, SELF)
        self.assertEqual([bool(x.digest) for x in rows], [True, False, False, False])
        self.assertTrue(all(x.status for x in rows))
        self.assertEqual(len(ui.register(self.db, rows, SELF)), 1)
        pcm(damaged, 3)
        pcm(absent, 4)
        retry = ui.preview(self.db, items, SELF)
        pcm(absent, 5)
        self.assertEqual(len(ui.register(self.db, retry, SELF)), 1)
        self.assertIn("已变", retry[2].status)
        self.assertEqual(len(self.add(items)), 1)
        self.assertEqual(len(ui.library.references(self.db)), 3)

    def test_second_connection_revokes_during_read_and_cannot_race_commit(self):
        original = pcm(self.media / "初版.wav", 7)
        newer = pcm(self.media / "新位置.wav", 7)
        grant = ui.Grant("authorized", "  synthetic-01  ", True)
        added = self.add([ui.Item(original, "模拟", "初版")], grant)
        self.assertEqual(added, ui.snapshot(self.db))
        rid = next(iter(added))
        self.assertEqual(added[rid][3], "synthetic-01")
        writer = self.enterContext(ui.library.open_library(self.root / "曲库"))
        writer.execute("PRAGMA busy_timeout=0")
        change = "UPDATE sources SET grant_ref=? WHERE recording_id=?"
        inspect = ui.library._inspect

        def change_during_inspection(path):
            values = inspect(path)
            self.assertFalse(self.db.in_transaction)
            writer.execute(change, ("revised", rid))
            return values

        with patch.object(ui.library, "_inspect", side_effect=change_during_inspection):
            self.check_error("changed", ui.reconnect, self.db, added, newer, True)
        self.check_error("changed", ui.remove, self.db, added)
        self.assertEqual(ui.snapshot(writer)[rid][0], str(original))
        self.assertEqual(ui.snapshot(writer)[rid][3], "revised")
        checked = ui.check_references
        attempts = []

        def competing_write(db, selected):
            checked(db, selected)
            if db.in_transaction:
                with self.assertRaisesRegex(sqlite3.OperationalError, "locked"):
                    writer.execute(change, ("concurrent", rid))
                attempts.append(1)

        with patch.object(ui, "check_references", side_effect=competing_write):
            ui.reconnect(self.db, ui.snapshot(self.db), newer, True)
            self.assertEqual(ui.snapshot(writer)[rid][0], str(newer))
            ui.remove(self.db, ui.snapshot(self.db))
        self.assertEqual(len(attempts), 2)
        self.assertFalse(ui.snapshot(writer))

    def test_conflicting_relink_and_undo_rollback(self):
        a, b = pcm(self.media / "甲.wav", 1), pcm(self.media / "乙.wav", 2)
        added = self.add([ui.Item(p, p.stem, "初录") for p in (a, b)])
        before = dict(added)
        writer = self.enterContext(ui.library.open_library(self.root / "曲库"))
        b.write_bytes(a.read_bytes())  # The destination is owned by another recording.
        self.check_error("path_conflict", ui.reconnect, self.db, {1: added[1]}, b, True)
        self.assertEqual(ui.snapshot(writer), before)
        self.db.execute("""CREATE TEMP TRIGGER fail_second BEFORE DELETE ON sources
                        WHEN OLD.recording_id=2 BEGIN SELECT RAISE(ABORT, 'simulated failure'); END""")
        with self.assertRaises(sqlite3.IntegrityError):
            ui.remove(self.db, added)
        self.assertFalse(self.db.in_transaction)
        self.assertEqual(ui.snapshot(writer), before)
        self.assertEqual(added, before)
        self.db.execute("DROP TRIGGER fail_second")
        ui.remove(self.db, added)
        self.assertEqual(added, {})
        self.assertEqual(ui.snapshot(writer), {})

    def test_private_sheet_and_minimal_plan(self):
        refs = self.add([ui.Item(pcm(self.media / f"模拟 {i}.wav", i), "模拟", "版本")
                         for i in range(1, 5)], GRANT)
        plan = self.root / "分析计划.json"
        self.check_error("source", ui.export, self.db, refs, {}, plan)
        self.assertFalse(plan.exists())
        types = dict(zip(refs, ui.TYPES.values()))
        ui.export(self.db, refs, types, plan)
        text = plan.read_text(encoding="utf-8")
        self.assertEqual(json.loads(text), [{"recordingId": n, "source": t} for n, t in types.items()])
        self.check_error("exists", ui.export, self.db, refs, types, plan)
        self.assertEqual(plan.read_text(encoding="utf-8"), text)
        sheet = self.root / "来源.json"
        ui.export(self.db, refs, {}, sheet, manifest=True)
        rows = json.loads(sheet.read_text(encoding="utf-8"))
        self.assertEqual(len(rows), 4)
        for row in rows:
            self.assertEqual(row["allowedUses"], ["local_analysis", "local_playback"])
            self.assertEqual(row["grantRef"], GRANT.reference)
            self.assertNotIn("path", row)


if __name__ == "__main__":
    unittest.main()
