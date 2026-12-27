"""Local file references only. No audio import, network client or credential store."""
from __future__ import annotations

from contextlib import closing, contextmanager
from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
import sqlite3
import stat
import struct
import wave


DB_NAME = "voicetrace.sqlite3"
APPLICATION_ID = 0x56544C42  # VTLB
SCHEMA_VERSION = 2

# Ordered, immutable migrations. A title is a display label, not a work ID.
_V1 = {
    "works": """CREATE TABLE works (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL CHECK(length(trim(title)) > 0))""",
    "recordings": """CREATE TABLE recordings (
        id INTEGER PRIMARY KEY,
        work_id INTEGER NOT NULL REFERENCES works(id),
        version TEXT NOT NULL CHECK(length(trim(version)) > 0),
        sha256 TEXT NOT NULL UNIQUE CHECK(length(sha256) = 64),
        byte_count INTEGER NOT NULL CHECK(byte_count > 0))""",
    "sources": """CREATE TABLE sources (
        recording_id INTEGER PRIMARY KEY REFERENCES recordings(id),
        permission TEXT NOT NULL,
        grant_ref TEXT,
        CHECK((permission = 'self_recorded' AND grant_ref IS NULL) OR
              (permission = 'authorized' AND grant_ref IS NOT NULL AND length(trim(grant_ref)) > 0)))""",
    "file_refs": """CREATE TABLE file_refs (
        recording_id INTEGER PRIMARY KEY REFERENCES sources(recording_id) ON DELETE CASCADE,
        path TEXT NOT NULL UNIQUE CHECK(length(path) > 0))""",
}
_V2 = {
    "feature_versions": """CREATE TABLE feature_versions (
        recording_id INTEGER NOT NULL REFERENCES sources(recording_id) ON DELETE CASCADE,
        engine TEXT NOT NULL,
        version TEXT NOT NULL,
        payload TEXT,
        state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','ready','failed')),
        PRIMARY KEY(recording_id, engine, version))""",
    "practice_records": """CREATE TABLE practice_records (
        id INTEGER PRIMARY KEY,
        recording_id INTEGER NOT NULL REFERENCES recordings(id),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        start_sample INTEGER NOT NULL CHECK(typeof(start_sample) = 'integer' AND start_sample >= 0),
        end_sample INTEGER NOT NULL CHECK(typeof(end_sample) = 'integer' AND end_sample > start_sample))""",
}


class LibraryError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class Registration:
    work_id: int
    recording_id: int
    duplicate: bool


def _local(value):
    path = Path(value)
    if not path.is_absolute() or str(path).startswith(("//", "\\\\")):
        raise LibraryError("local_only", "请选择本机绝对路径。")
    try:
        path = path.resolve(strict=True)
    except (OSError, RuntimeError, ValueError) as exc:
        raise LibraryError("unreadable", "本地路径不可读，请检查位置和权限。") from exc
    if str(path).startswith(("//", "\\\\")):
        raise LibraryError("local_only", "仅支持本机文件。")
    return path


def _validate(db):
    if db.execute("PRAGMA application_id").fetchone()[0] != APPLICATION_ID:
        raise LibraryError("foreign_db", "目标不是声迹曲库，请另选目录。")
    version = db.execute("PRAGMA user_version").fetchone()[0]
    expected = {1: _V1, 2: _V1 | _V2}.get(version)
    objects = dict(db.execute("SELECT name, sql FROM sqlite_schema WHERE sql IS NOT NULL"))
    if expected is None or objects != expected:
        raise LibraryError("schema", "库版本未知或结构有变化，已停止迁移。")
    return version


def _migrate(db, new, target):
    # No executescript here: individual DDL statements stay inside one transaction.
    with db:
        db.execute("BEGIN IMMEDIATE")
        if new:
            if db.execute("SELECT 1 FROM sqlite_schema LIMIT 1").fetchone():
                raise LibraryError("foreign_db", "目标文件已有内容。")
            db.execute(f"PRAGMA application_id={APPLICATION_ID}")
            for sql in _V1.values():
                db.execute(sql)
            version = 1
        else:
            version = _validate(db)
        if version < target:
            for sql in _V2.values():
                db.execute(sql)
        elif version > target:
            if any(db.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone() for table in _V1 | _V2):
                raise LibraryError("nonempty", "仅允许回退空库。")
            for table in reversed(_V2):
                db.execute(f"DROP TABLE {table}")
        if new or version != target:
            db.execute(f"PRAGMA user_version={target}")
            _validate(db)


@contextmanager
def open_library(directory, *, target=SCHEMA_VERSION):
    """Open a dedicated, user-selected local directory. Never adopt an existing blank DB."""
    if target not in (1, 2) or type(target) is not int:
        raise LibraryError("schema", "不支持此版本。")
    path = _local(directory) / DB_NAME
    try:
        try:
            # Only a file exclusively created here may receive our application ID.
            os.close(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
            new = True
        except FileExistsError:
            new = False
            info = path.lstat()
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                raise LibraryError("foreign_db", "不接受链接或非普通文件作为库。")
            # Never start journal recovery or schema writes on an unrecognised database.
            with closing(sqlite3.connect(path.as_uri() + "?mode=ro&immutable=1", uri=True)) as probe:
                _validate(probe)
        db = sqlite3.connect(path.as_uri() + "?mode=rw", uri=True, isolation_level=None)
    except (sqlite3.Error, OSError) as exc:
        raise LibraryError("open", "无法打开本机曲库，请检查目录和文件。") from exc
    with closing(db):
        db.execute("PRAGMA temp_store=MEMORY")
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA trusted_schema=OFF")
        _migrate(db, new, target)
        yield db


def _inspect(file):
    path = _local(file)
    if path.suffix.lower() != ".wav":
        raise LibraryError("unsupported", "仅支持普通 PCM WAV，不接受受保护的格式或缓存。")
    try:
        if not stat.S_ISREG(path.stat().st_mode):
            raise LibraryError("unreadable", "请选择可读的普通文件。")
        with path.open("rb") as stream:
            before = os.fstat(stream.fileno())
            with wave.open(stream, "rb") as sound:
                n = sound.getnframes()
                size = sound.getnchannels() * sound.getsampwidth()
                if not n or not sound.getframerate() or sound.getcomptype() != "NONE":
                    raise LibraryError("unsupported", "缺少有效的 PCM 数据。")
                sound.setpos(n - 1)
                if len(sound.readframes(1)) != size:
                    raise LibraryError("unsupported", "音频数据不完整。")
            stream.seek(0)
            digest = hashlib.sha256()
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(block)
            after = path.stat()
            if (not os.path.samestat(before, after) or before.st_size != after.st_size
                    or before.st_mtime_ns != after.st_mtime_ns):
                raise LibraryError("changed", "读取过程中文件发生变化，请重新选择。")
    except (wave.Error, EOFError, struct.error, ValueError) as exc:
        raise LibraryError("unsupported", "无法识别为普通 PCM WAV。") from exc
    except OSError as exc:
        raise LibraryError("unreadable", "无法读取本地音频。") from exc
    return str(path), digest.hexdigest(), before.st_size


def _label(value):
    return isinstance(value, str) and 0 < len(value.strip()) <= 200


def register_file(db, file, *, version, title=None, work_id=None, permission=None, grant_ref=None):
    """Attach a local source. A duplicate never overwrites the original path or grant."""
    result, _ = _register_file(db, file, version=version, title=title, work_id=work_id,
                               permission=permission, grant_ref=grant_ref, expected_digest=None)
    return result


def _register_file(db, file, *, version, title, work_id, permission, grant_ref, expected_digest):
    """Use one fresh inspection for both the DB row and its optional undo snapshot."""
    if not ((permission == "self_recorded" and grant_ref is None) or
            (permission == "authorized" and _label(grant_ref))):
        raise LibraryError("permission", "仅接受自录或有明确使用授权的音频。")
    if not _label(version) or not ((_label(title) and work_id is None) or
                                   (title is None and type(work_id) is int and work_id > 0)):
        raise LibraryError("metadata", "请输入录音版本，并选择已有作品或填写新作品名。")
    path, digest, size = _inspect(file)
    if expected_digest is not None and digest != expected_digest:
        raise LibraryError("changed", "预览后内容已变，请重新确认来源并预览。")
    with db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("SELECT id, work_id FROM recordings WHERE sha256=?", (digest,)).fetchone()
        owner = db.execute("SELECT recording_id FROM file_refs WHERE path=?", (path,)).fetchone()
        if owner and (not existing or owner[0] != existing[0]):
            raise LibraryError("path_conflict", "该路径已有其他录音，请先核对原引用。")
        if existing:
            recording_id, work_id = existing
            if db.execute("SELECT 1 FROM file_refs WHERE recording_id=?", (recording_id,)).fetchone():
                return Registration(work_id, recording_id, True), None
        else:
            if work_id is None:
                work_id = db.execute("INSERT INTO works(title) VALUES (?)", (title.strip(),)).lastrowid
            elif not db.execute("SELECT 1 FROM works WHERE id=?", (work_id,)).fetchone():
                raise LibraryError("not_found", "未找到作品。")
            recording_id = db.execute(
                "INSERT INTO recordings(work_id,version,sha256,byte_count) VALUES (?,?,?,?)",
                (work_id, version.strip(), digest, size)).lastrowid
        db.execute("INSERT INTO sources(recording_id,permission,grant_ref) VALUES (?,?,?)",
                   (recording_id, permission, grant_ref))
        db.execute("INSERT INTO file_refs(recording_id,path) VALUES (?,?)", (recording_id, path))
        return Registration(work_id, recording_id, False), (path, digest, permission, grant_ref)


def references(db):
    """Read the local index only. No automatic file access, scanning or downloading."""
    rows = db.execute("""SELECT w.id AS work_id,w.title,r.id AS recording_id,r.version,s.permission,f.path
                         FROM works w JOIN recordings r ON r.work_id=w.id
                         JOIN sources s ON s.recording_id=r.id JOIN file_refs f ON f.recording_id=r.id
                         ORDER BY r.id""")
    names = [item[0] for item in rows.description]
    return [dict(zip(names, row)) for row in rows]


def relocate(db, recording_id, file):
    row = db.execute("""SELECT r.sha256 FROM recordings r JOIN file_refs f
                        ON f.recording_id=r.id WHERE r.id=?""", (recording_id,)).fetchone()
    if not row:
        raise LibraryError("not_found", "未找到已登记的文件引用。")
    path, digest, _ = _inspect(file)
    if digest != row[0]:
        raise LibraryError("mismatch", "新文件内容与原录音不符。")
    try:
        if not db.execute("UPDATE file_refs SET path=? WHERE recording_id=?", (path, recording_id)).rowcount:
            raise LibraryError("not_found", "文件引用已移除。")
    except sqlite3.IntegrityError as exc:
        raise LibraryError("path_conflict", "该路径已有其他录音。") from exc


def remove_reference(db, recording_id):
    """Revoke the source, path and derived index. Keep the recording and practice history."""
    if not db.execute("DELETE FROM sources WHERE recording_id=?", (recording_id,)).rowcount:
        raise LibraryError("not_found", "未找到已登记的文件引用。")
