"""Offline library contract. Only temporary directories and generated PCM are used."""
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import wave

if __package__:
    from . import library
else:
    import library


def pcm(path, sample=1):
    with wave.open(str(path), "wb") as writer:
        writer.setparams((1, 2, 16000, 0, "NONE", ""))
        writer.writeframes(sample.to_bytes(2, "little") * 3200)
    return path


class LibraryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="vt-lib-")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.folder = self.root / "本地 曲库 #1"
        self.folder.mkdir()
        self.index = self.folder / library.DB_NAME
        self.song = pcm(self.root / "录音 1.wav")

    def reject(self, code, fn, *args, **kwargs):
        with self.assertRaises(library.LibraryError) as error:
            fn(*args, **kwargs)
        self.assertEqual(error.exception.code, code)

    def enroll(self, db, file=None, **metadata):
        fields = dict(title="示例", version="初版", permission="self_recorded")
        fields.update(metadata)
        return library.register_file(db, file or self.song, **fields)

    def test_identity_and_versions(self):
        copy = self.root / "副本.wav"
        copy.write_bytes(self.song.read_bytes())
        with library.open_library(self.folder) as db:
            a = self.enroll(db)
            self.assertFalse(a.duplicate)
            for path in (copy, self.song):
                duplicate = self.enroll(db, path, title="另一名称", version="重复")
                self.assertTrue(duplicate.duplicate)
                self.assertEqual(duplicate.recording_id, a.recording_id)
            b = self.enroll(db, pcm(self.root / "新录音.wav", 2), title=None, work_id=a.work_id,
                            version="复录", permission="authorized", grant_ref="grant-2")
            c = self.enroll(db, pcm(self.root / "同名异曲.wav", 3))
            self.assertEqual(a.work_id, b.work_id)
            self.assertNotEqual(a.recording_id, b.recording_id)
            self.assertNotEqual(a.work_id, c.work_id)
            self.assertEqual(db.execute("SELECT count(*) FROM works").fetchone()[0], 2)
            self.assertEqual(db.execute("SELECT count(*) FROM recordings").fetchone()[0], 3)
            self.assertEqual(db.execute("SELECT count(*) FROM file_refs").fetchone()[0], 3)
            self.assertEqual(db.execute("SELECT grant_ref FROM sources WHERE recording_id=?",
                                        (b.recording_id,)).fetchone()[0], "grant-2")
        self.assertEqual(list(self.folder.iterdir()), [self.index])

    def test_relocate_unlink_and_reconnect(self):
        original = self.song.read_bytes()
        with library.open_library(self.folder) as db:
            a = self.enroll(db)
            db.execute("INSERT INTO feature_versions(recording_id,engine,version) VALUES (?,'pitch','v1')",
                       (a.recording_id,))
            self.assertEqual(db.execute("SELECT payload, state FROM feature_versions").fetchone(),
                             (None, "pending"))
            db.execute("UPDATE feature_versions SET state='ready', payload=?", ('{"hz":440}',))
            db.execute("INSERT INTO feature_versions(recording_id,engine,version,state) VALUES (?,'pitch','v2','failed')",
                       (a.recording_id,))
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("UPDATE feature_versions SET state='unexpected'")
            db.execute("INSERT INTO practice_records(recording_id,start_sample,end_sample) VALUES (?,0,1760)",
                       (a.recording_id,))
        moved = self.song.rename(self.root / "移动后.wav")
        wrong = pcm(self.root / "其他.wav", 2)
        with library.open_library(self.folder) as db:
            self.reject("unreadable", library.relocate, db, a.recording_id, self.song)
            self.reject("mismatch", library.relocate, db, a.recording_id, wrong)
            self.assertEqual(library.references(db)[0]["path"], str(self.song.resolve()))
            library.relocate(db, a.recording_id, moved)
            self.assertEqual(library.references(db)[0]["path"], str(moved.resolve()))
            self.assertEqual(db.execute("SELECT version, state, payload FROM feature_versions ORDER BY version").fetchall(),
                             [("v1", "ready", '{"hz":440}'), ("v2", "failed", None)])
            library.remove_reference(db, a.recording_id)
            self.assertEqual(library.references(db), [])
            self.assertFalse(db.execute("SELECT * FROM sources").fetchall())
            self.assertEqual(moved.read_bytes(), original)
            self.assertEqual(db.execute("SELECT end_sample FROM practice_records").fetchone()[0], 1760)
            self.assertEqual(db.execute("SELECT id FROM recordings").fetchone()[0], a.recording_id)
            self.assertEqual(db.execute("SELECT * FROM feature_versions").fetchall(), [])
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO feature_versions(recording_id,engine,version) VALUES (?,'pitch','late')",
                           (a.recording_id,))
            self.reject("not_found", library.relocate, db, a.recording_id, moved)
            self.reject("permission", self.enroll, db, moved, permission=None)
            self.assertEqual(self.enroll(db, moved).recording_id, a.recording_id)
            self.assertEqual(db.execute("SELECT * FROM feature_versions").fetchall(), [])

    def test_no_permission_no_read(self):
        with library.open_library(self.folder) as db:
            with patch.object(Path, "open", side_effect=AssertionError("premature file access")):
                for permission in [None, "", "member", "qq_music", "authorized"]:
                    self.reject("permission", self.enroll, db, permission=permission)
                self.reject("permission", self.enroll, db, permission="authorized", grant_ref=" ")
            self.reject("local_only", self.enroll, db, "https://example.invalid/track.wav")
            self.reject("local_only", self.enroll, db, r"\\remote.invalid\library\track.wav")
            self.assertEqual(library.references(db), [])

    def test_invalid_files_and_path_conflict(self):
        with library.open_library(self.folder) as db:
            for suffix in (".qmc0", ".mflac", ".ncm", ".wav"):
                fake = self.root / ("cache" + suffix)
                fake.write_bytes(b"unsupported")
                self.reject("unsupported", self.enroll, db, fake)
            truncated = self.root / "short.wav"
            truncated.write_bytes(self.song.read_bytes()[:-100])
            self.reject("unsupported", self.enroll, db, truncated)
            with patch.object(Path, "open", side_effect=PermissionError):
                self.reject("unreadable", self.enroll, db)
            self.assertEqual(db.execute("SELECT count(*) FROM works").fetchone()[0], 0)
            self.enroll(db)
            pcm(self.song, 2)
            self.reject("path_conflict", self.enroll, db)
            self.assertEqual(db.execute("SELECT count(*) FROM recordings").fetchone()[0], 1)
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_upgrade_and_safe_downgrade(self):
        for v, count in [(1, 4), (2, 6), (1, 4), (2, 6)]:
            with library.open_library(self.folder, target=v) as db:
                self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], v)
                self.assertEqual(db.execute("SELECT count(*) FROM sqlite_schema WHERE type='table'").fetchone()[0], count)
        with library.open_library(self.folder) as db:
            self.enroll(db)
        with self.assertRaises(library.LibraryError) as blocked:
            with library.open_library(self.folder, target=1):
                self.fail("nonempty downgrade")
        self.assertEqual(blocked.exception.code, "nonempty")
        with library.open_library(self.folder) as db:
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 2)
            self.assertEqual(len(library.references(db)), 1)

    def test_foreign_database_is_untouched(self):
        with sqlite3.connect(self.index) as foreign:
            foreign.execute("CREATE TABLE existing (value TEXT)")
            foreign.execute("INSERT INTO existing VALUES ('keep')")
            foreign.execute("PRAGMA user_version=1")
        foreign.close()
        original = self.index.read_bytes()
        with self.assertRaises(library.LibraryError):
            with library.open_library(self.folder):
                self.fail("adopted a foreign database")
        self.assertEqual(self.index.read_bytes(), original)
        self.assertEqual(list(self.folder.iterdir()), [self.index])

    def test_existing_library_upgrade_retains_data(self):
        with library.open_library(self.folder, target=1) as db:
            a = self.enroll(db, permission="authorized", grant_ref="grant-1")
            old = library.references(db)
        with library.open_library(self.folder) as db:
            self.assertEqual(library.references(db), old)
            self.assertTrue(self.enroll(db).duplicate)
            self.assertEqual(db.execute("SELECT grant_ref FROM sources").fetchone()[0], "grant-1")
            self.assertEqual(db.execute("PRAGMA foreign_keys").fetchone()[0], 1)
            for start, end in [(-1, 10), (1, 1), (1.5, 2)]:
                with self.assertRaises(sqlite3.IntegrityError):
                    db.execute("INSERT INTO practice_records(recording_id,start_sample,end_sample) VALUES (?,?,?)",
                               (a.recording_id, start, end))
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO feature_versions(recording_id,engine,version) VALUES (?, 'pitch', 'v1')",
                           (a.recording_id + 1,))
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0], "ok")

    def test_no_default_location_or_adoption_of_unknown_files(self):
        for name in ("", ".", "relative-folder"):
            with self.assertRaises(library.LibraryError):
                with library.open_library(name):
                    self.fail("default or relative location")
        self.assertFalse(self.index.exists())
        for payload in (b"", b"not sqlite"):
            self.index.write_bytes(payload)
            with self.assertRaises(library.LibraryError):
                with library.open_library(self.folder):
                    self.fail("unknown file adopted")
            self.assertEqual(self.index.read_bytes(), payload)

    def test_relocate_refuses_a_path_owned_by_another_recording(self):
        other = pcm(self.root / "another.wav", 2)
        with library.open_library(self.folder) as db:
            a = self.enroll(db)
            self.enroll(db, other)
            old = library.references(db)
            other.write_bytes(self.song.read_bytes())
            self.reject("path_conflict", library.relocate, db, a.recording_id, other)
            self.assertEqual(library.references(db), old)

    def test_unknown_schema_is_untouched(self):
        with library.open_library(self.folder, target=1) as db:
            db.execute("CREATE TABLE unexpected (id INTEGER)")
        original = self.index.read_bytes()
        with self.assertRaises(library.LibraryError):
            with library.open_library(self.folder):
                self.fail("unexpected schema")
        self.assertEqual(self.index.read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
