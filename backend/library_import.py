"""Offline PCM reference importer for the local VoiceTrace library."""
from __future__ import annotations

from contextlib import ExitStack
from dataclasses import dataclass
import json
import os
from pathlib import Path
import sqlite3
import stat
import sys

if __package__:
    from . import library
else:
    import library

Error = library.LibraryError
TYPES = {"清唱": "dry", "带伴奏演唱": "mix", "分离人声": "separated", "纯伴奏": "instrumental"}
USES = ["local_analysis", "local_playback"]


def local(value, *, folder=False):
    """Reject links in any component before resolving or reading media."""
    p = Path(value)
    if not p.is_absolute() or ".." in p.parts or str(p).startswith(("//", "\\\\")):
        raise Error("local_only", "仅支持本机绝对路径，不接受共享目录。")
    if os.name == "nt":
        import ctypes
        if (":" in str(p)[2:] or ctypes.windll.kernel32.GetDriveTypeW(p.anchor) not in (2, 3, 5, 6)):
            raise Error("local_only", "请选择本机磁盘。")
    try:
        for part in (*reversed(p.parents), p):
            info = part.lstat()
            if (stat.S_ISLNK(info.st_mode) or
                    getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
                raise Error("link", "不接受链接或重解析点，请直接选择本机文件。")
        if not (stat.S_ISDIR if folder else stat.S_ISREG)(info.st_mode):
            raise Error("type", "所选项目类型不符。")
    except OSError as exc:
        raise Error("unreadable", "位置不可用，请检查磁盘、路径和读取权限。") from exc
    return p


def folder_files(directory):
    root = local(directory, folder=True)
    try:
        # Do not recurse or follow links. List WAV names only, without opening audio.
        return sorted((p for p in root.iterdir() if p.suffix.lower() == ".wav"
                       and stat.S_ISREG(p.lstat().st_mode)), key=lambda p: p.name.casefold())
    except OSError as exc:
        raise Error("unreadable", "目录不可读，请确认设备已连接并重试。") from exc


@dataclass(frozen=True)
class Grant:
    permission: str
    reference: str | None
    confirmed: bool

    def validate(self):
        if self.confirmed is not True:
            raise Error("permission", "请先确认本批全部素材允许本机分析和回听。")
        if self.permission == "self_recorded" and self.reference is None:
            return
        if (self.permission == "authorized" and isinstance(self.reference, str)
                and 0 < len(self.reference.strip()) <= 200):
            return
        raise Error("permission", "请选择自录，或选择明确授权并填写授权记录代号。")


@dataclass(frozen=True)
class Item:
    file: Path
    title: str
    version: str
    work_id: int | None = None


@dataclass
class Preview:
    item: Item
    status: str
    digest: str | None = None


def snapshot(db):
    """Use recording identity, path and grant to guard stale selections."""
    return {row[0]: row[1:] for row in db.execute("""
        SELECT r.id,f.path,r.sha256,s.permission,s.grant_ref
        FROM file_refs f JOIN recordings r ON r.id=f.recording_id
        JOIN sources s ON s.recording_id=f.recording_id""")}


def preview(db, items, grant):
    grant.validate()
    saved = snapshot(db)
    seen = {row[1]: f"已登记 #{rid}" for rid, row in saved.items()}
    paths = {Path(row[0]): row[1] for row in saved.values()}
    rows = []
    for item in items:
        try:
            if not item.title.strip() or not item.version.strip() or max(len(item.title), len(item.version)) > 200:
                raise Error("metadata", "作品和版本各需 1–200 个字符。")
            if item.work_id is not None and not db.execute(
                    "SELECT 1 FROM works WHERE id=?", (item.work_id,)).fetchone():
                raise Error("metadata", "找不到指定的作品编号。")
            path, digest, size = library._inspect(local(item.file))
            if Path(path) in paths and paths[Path(path)] != digest:
                raise Error("path_conflict", "此路径对应其他录音，请核对后重试。")
            if digest in seen:
                rows.append(Preview(item, "跳过重复 · " + seen[digest]))
            else:
                rows.append(Preview(item, f"待登记 · {size / 1024:.1f} KiB", digest))
                seen[digest] = "本批相同内容"
        except Error as exc:
            rows.append(Preview(item, str(exc)))
    return rows


def register(db, rows, grant):
    """Commit independently. Failures stay visible and retryable in the queue."""
    grant.validate()
    reference = grant.reference.strip() if grant.reference is not None else None
    added = {}
    for row in rows:
        if not row.digest:
            continue
        item = row.item
        try:
            path, digest, _ = library._inspect(local(item.file))
            if digest != row.digest:
                raise Error("changed", "预览后内容已变，请重新确认来源并预览。")
            result = library.register_file(
                db, path, title=item.title if item.work_id is None else None,
                work_id=item.work_id, version=item.version, permission=grant.permission,
                grant_ref=reference)
            if result.duplicate:
                row.status = f"跳过重复 · #{result.recording_id}"
            else:
                row.status = f"已登记 · #{result.recording_id}"
                added[result.recording_id] = (path, digest, grant.permission, reference)
        except Error as exc:
            row.status = str(exc)
        except sqlite3.Error:
            row.status = "库忙或磁盘不可写，请检查后重试。"
        row.digest = None
    return added


def check_references(db, expected):
    current = snapshot(db)
    if not expected or any(key not in current or current[key] != value for key, value in expected.items()):
        raise Error("changed", "未选择引用或来源已变化，请刷新后重新选择。")


def remove(db, expected):
    # Recheck the original path, grant and digest under the same write lock.
    # Foreign keys remove the referenced path and features, never the media.
    with db:
        db.execute("BEGIN IMMEDIATE")
        check_references(db, expected)
        for rid in expected:
            if not db.execute("DELETE FROM sources WHERE recording_id=?", (rid,)).rowcount:
                raise Error("changed", "来源已变化，请刷新后重试。")
    expected.clear()  # Keep the entire undo set if validation or commit failed.


def reconnect(db, expected, file, confirmed):
    if confirmed is not True or len(expected) != 1:
        raise Error("permission", "请确认新位置的文件在授权范围内。")
    check_references(db, expected)
    # Never hold the write lock while reading a potentially large recording.
    path, digest, _ = library._inspect(local(file))
    rid, prior = next(iter(expected.items()))
    if digest != prior[1]:
        raise Error("mismatch", "新文件内容与原录音不符。")
    try:
        with db:
            db.execute("BEGIN IMMEDIATE")
            check_references(db, expected)
            if not db.execute("UPDATE file_refs SET path=? WHERE recording_id=?", (path, rid)).rowcount:
                raise Error("changed", "来源已变化，请刷新后重试。")
    except sqlite3.IntegrityError as exc:
        raise Error("path_conflict", "该路径已有其他录音，请核对原引用。") from exc


def export(db, expected, types, target, *, manifest=False):
    """Only the private source sheet includes labels. A plan contains IDs and track types."""
    check_references(db, expected)
    rows = []
    for ref in library.references(db):
        key = ref["recording_id"]
        if key not in expected:
            continue
        if manifest:
            rows.append(dict(recordingId=key, workId=ref["work_id"], title=ref["title"],
                             version=ref["version"], permission=ref["permission"],
                             grantRef=expected[key][3], allowedUses=USES))
        else:
            if types.get(key) not in TYPES.values():
                raise Error("source", "请先逐组声明所有选中录音的音轨类型。")
            rows.append(dict(recordingId=key, source=types[key]))
    path = Path(target)
    if path.suffix.lower() != ".json" or ":" in path.name:
        raise Error("output", "请选用新的本机 JSON 文件名。")
    local(path.parent, folder=True)
    payload = json.dumps(rows, ensure_ascii=False, indent=2).encode("utf-8")
    try:
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as stream:
            stream.write(payload)
    except FileExistsError as exc:
        raise Error("exists", "文件已存在，请另取文件名。") from exc
    except OSError as exc:
        raise Error("output", "写入失败，请检查目录权限和可用空间后另存。") from exc


def windows_drop(root, enqueue):
    """Receive only local Explorer file drops. Do not elevate or change UIPI."""
    if sys.platform != "win32":
        return False
    import ctypes as c
    from ctypes.wintypes import BOOL, HANDLE, HWND, LPARAM, LPWSTR, UINT, WPARAM

    common, shell = c.windll.comctl32, c.windll.shell32
    proc_type = c.WINFUNCTYPE(c.c_ssize_t, HWND, UINT, WPARAM, LPARAM, c.c_size_t, c.c_size_t)
    common.SetWindowSubclass.argtypes = [HWND, proc_type, c.c_size_t, c.c_size_t]
    common.SetWindowSubclass.restype = BOOL
    common.RemoveWindowSubclass.argtypes = [HWND, proc_type, c.c_size_t]
    common.DefSubclassProc.argtypes = [HWND, UINT, WPARAM, LPARAM]
    common.DefSubclassProc.restype = c.c_ssize_t
    shell.DragAcceptFiles.argtypes = [HWND, BOOL]
    shell.DragQueryFileW.argtypes = [HANDLE, UINT, LPWSTR, UINT]
    shell.DragQueryFileW.restype = UINT
    shell.DragFinish.argtypes = [HANDLE]

    @proc_type
    def receive(hwnd, message, wparam, lparam, uid, data):
        if message == 0x0233:  # WM_DROPFILES
            paths = []
            try:
                for i in range(shell.DragQueryFileW(wparam, 0xFFFFFFFF, None, 0)):
                    n = shell.DragQueryFileW(wparam, i, None, 0)
                    buf = c.create_unicode_buffer(n + 1)
                    if shell.DragQueryFileW(wparam, i, buf, n + 1):
                        paths.append(buf.value)
            finally:
                shell.DragFinish(wparam)
            root.after_idle(enqueue, paths)
            return 0
        if message == 0x0082:  # WM_NCDESTROY
            common.RemoveWindowSubclass(hwnd, receive, uid)
        return common.DefSubclassProc(hwnd, message, wparam, lparam)

    root.update_idletasks()
    hwnd = int(str(root.tk.call("wm", "frame", root._w)), 0)
    if not common.SetWindowSubclass(hwnd, receive, 1, 0):
        return False
    root._drop_handler = receive  # Keep callback alive for the entire native window lifetime.
    shell.DragAcceptFiles(hwnd, True)
    return True


class ImportWindow:
    def __init__(self, root):
        import tkinter as tk
        from tkinter import filedialog, messagebox, ttk

        self.root, self.files, self.ask = root, filedialog, messagebox.askyesno
        self.stack, self.db = ExitStack(), None
        self.items, self.rows, self.grant = [], [], None
        self.latest, self.types, self.saved = {}, {}, {}
        root.title("声迹 · 本地曲库")
        root.geometry("1010x740")
        root.minsize(870, 630)
        root.columnconfigure(0, weight=1)
        root.rowconfigure(2, weight=1)
        root.rowconfigure(6, weight=1)
        self.notice = tk.StringVar(value="先选择本机曲库目录。只保存引用，原文件保持不变。")
        self.confirm = tk.BooleanVar(value=False)

        def line(i):
            bar = ttk.Frame(root)
            bar.grid(row=i, column=0, sticky="ew", padx=14, pady=5)
            return bar

        def label(bar, text):
            ttk.Label(bar, text=text).pack(side="left", padx=4)

        def entry(bar, text, width):
            label(bar, text)
            control = ttk.Entry(bar, width=width)
            control.pack(side="left", padx=3)
            return control

        def button(bar, text, action):
            ttk.Button(bar, text=text, command=lambda: self.run(action)).pack(side="left", padx=3)

        def menu(bar, options):
            control = ttk.Combobox(bar, state="readonly", values=options, width=14)
            control.current(0)
            control.pack(side="left", padx=4)
            return control

        def table(i, headings):
            box = line(i)
            box.grid_configure(sticky="nsew")
            tree = ttk.Treeview(box, columns=list(headings), show="headings", height=6)
            for text, width in headings.items():
                tree.heading(text, text=text)
                tree.column(text, width=width, minwidth=40)
            scrollbar = ttk.Scrollbar(box, command=tree.yview)
            tree.configure(yscrollcommand=scrollbar.set)
            scrollbar.pack(side="right", fill="y")
            tree.pack(fill="both", expand=True)
            return tree

        bar = line(0)
        button(bar, "选择或新建曲库", self.open)
        button(bar, "选择文件", lambda: self.add(self.files.askopenfilenames(title="可多选普通 PCM WAV")))
        button(bar, "选择目录", self.folder)
        button(bar, "移出待导入列表", self.discard)
        self.library_name = tk.StringVar(value="未打开曲库")
        ttk.Label(bar, textvariable=self.library_name).pack(side="left", padx=10)
        bar = line(1)
        self.title = entry(bar, "作品名", 18)
        self.version = entry(bar, "版本", 12)
        self.version.insert(0, "初版")
        self.work_id = entry(bar, "或关联已有作品编号", 7)
        button(bar, "应用到选中项", self.edit)
        self.queue = table(2, {"待导入文件": 180, "作品": 145, "录音版本": 105, "预览与处理结果": 370})
        bar = line(3)
        self.source = menu(bar, ["选择本批来源", "自录", "取得明确授权"])
        self.grant_ref = entry(bar, "授权记录代号", 16)
        ttk.Checkbutton(bar, text="已确认本批每一项均允许本机分析和回听", variable=self.confirm).pack(side="left", padx=8)
        bar = line(4)
        button(bar, "预览 / 重试", self.inspect)
        button(bar, "登记预览通过项", self.apply)
        button(bar, "撤销上次新增", lambda: self.delete(True))
        drop = windows_drop(root, lambda paths: self.run(lambda: self.add(paths)))
        label(bar, ("可拖入多个文件。" if drop else "可多选文件。") + "目录只列第一层 WAV。请勿输入账户或口令。")
        bar = line(5)
        label(bar, "当前引用")
        button(bar, "刷新", self.refresh)
        button(bar, "重新定位", self.relink)
        button(bar, "移除选中引用", lambda: self.delete(False))
        button(bar, "另存私有来源清单", lambda: self.save(True))
        self.refs = table(6, {"录音号": 60, "作品编号与名称": 165, "版本": 100, "来源": 75, "类型": 100, "本机路径": 290})
        bar = line(7)
        self.kind = menu(bar, ["选择音轨类型", *TYPES])
        button(bar, "设置选中音轨", self.assign)
        button(bar, "另存选中分析计划", lambda: self.save(False))
        label(bar, "音轨类型仅在本次窗口保留。计划只含录音号与类型。")
        ttk.Label(root, textvariable=self.notice, wraplength=820).grid(row=8, sticky="ew", padx=18, pady=8)

    def run(self, action):
        try:
            if self.db is None and action != self.open:
                raise Error("library", "请先选择曲库位置。")
            action()
        except Error as exc:
            self.notice.set(str(exc))
        except (OSError, sqlite3.Error):
            self.notice.set("曲库或媒体暂时不可用，请检查权限、磁盘或占用情况后重试。")

    def open(self):
        folder = self.files.askdirectory(title="请选择现有的本机私有目录，将在其中打开或创建数据库", mustexist=True)
        if not folder:
            return
        if self.db and not self.ask("换库", "这将清空待导入列表、撤销记录和未导出类型。继续吗？"):
            return
        with ExitStack() as stack:
            db = stack.enter_context(library.open_library(local(folder, folder=True)))
            self.stack.close()
            self.stack, self.db = stack.pop_all(), db
        self.items, self.latest, self.types, self.saved = [], {}, {}, {}
        self.library_name.set(Path(folder).name)
        self.reset()
        self.refresh()

    def show_queue(self):
        self.queue.delete(*self.queue.get_children())
        for i, item in enumerate(self.items):
            status = self.rows[i].status if self.rows else "待预览"
            work = f"#{item.work_id} " if item.work_id else ""
            self.queue.insert("", "end", iid=str(i), values=(item.file.name, work + item.title, item.version, status))

    def reset(self):
        self.rows, self.grant = [], None
        self.confirm.set(False)
        self.show_queue()
        self.notice.set(f"待导入 {len(self.items)} 项。按同一来源和授权分批登记。")

    def add(self, paths):
        if paths:
            self.items.extend(Item(Path(p), Path(p).stem, "初版") for p in paths)
            self.reset()

    def folder(self):
        chosen = self.files.askdirectory(title="只枚举所选目录的一级 WAV 文件", mustexist=True)
        if chosen:
            paths = folder_files(chosen)
            if not paths:
                raise Error("empty", "该目录第一层没有普通 WAV 文件。")
            self.add(paths)

    def discard(self):
        selected = set(self.queue.selection())
        self.items = [v for i, v in enumerate(self.items) if str(i) not in selected]
        self.reset()

    def edit(self):
        key = self.work_id.get().strip()
        title = self.title.get().strip()
        if key:
            if not key.isascii() or not key.isdigit() or len(key) > 18:
                raise Error("metadata", "请填写下方已有作品的数字编号，或留空新建作品。")
            work = self.db.execute("SELECT title FROM works WHERE id=?", (int(key),)).fetchone()
            if not work:
                raise Error("metadata", "没有这个作品编号。")
            title = work[0]
        for i in map(int, self.queue.selection()):
            item = self.items[i]
            self.items[i] = Item(item.file, title or item.title, self.version.get().strip(), int(key) if key else None)
        self.reset()

    def rights(self):
        selected = self.source.current()
        return Grant({1: "self_recorded", 2: "authorized"}.get(selected, ""),
                     self.grant_ref.get().strip() if selected == 2 else None, self.confirm.get())

    def inspect(self):
        grant = self.rights()
        self.rows = preview(self.db, self.items, grant)
        self.grant = grant
        self.show_queue()
        self.notice.set(f"共 {len(self.rows)} 项，待登记 {sum(bool(v.digest) for v in self.rows)} 项。请核对逐行结果。")

    def apply(self):
        if not self.rows or self.grant != self.rights() or not any(row.digest for row in self.rows):
            raise Error("preview", "请先核对来源并重新预览，只有通过项会被登记。")
        added = register(self.db, self.rows, self.grant)
        if added:
            self.latest = added
        self.show_queue()
        self.refresh()
        self.notice.set(f"新增 {len(added)} 个引用。失败项修复后可点「预览 / 重试」。")

    def refresh(self):
        current = snapshot(self.db)
        self.types = {i: t for i, t in self.types.items() if current.get(i) == self.saved.get(i) and i in current}
        self.saved = current
        self.refs.delete(*self.refs.get_children())
        for r in library.references(self.db):
            key = r["recording_id"]
            self.refs.insert("", "end", iid=str(key), values=(key, f'{r["work_id"]} · {r["title"]}', r["version"],
                             "自录" if r["permission"] == "self_recorded" else "授权",
                             self.types.get(key, "未指定"), r["path"]))
        self.notice.set(f"曲库共 {len(current)} 个引用。移位文件可选中后重新定位。")

    def selected(self):
        result = {int(i): self.saved[int(i)] for i in self.refs.selection()}
        check_references(self.db, result)
        return result

    def relink(self):
        selected = self.selected()
        if len(selected) != 1:
            raise Error("selection", "请选择一条引用重新定位。")
        path = self.files.askopenfilename(title="选择移动后的同一份录音")
        if path and self.ask("重新定位", "已确认所选文件仍允许本机分析和回听？只接受内容相同的文件。"):
            reconnect(self.db, selected, path, True)
            self.refresh()

    def delete(self, undo):
        selected = self.latest if undo else self.selected()
        if not selected:
            raise Error("empty", "没有可撤销的新增引用。")
        if self.ask("撤销新增" if undo else "移除引用",
                    f"移除 {len(selected)} 项的来源、引用和派生索引？原文件、作品、录音和练唱记录保留。"):
            remove(self.db, selected)
            self.refresh()

    def assign(self):
        value = TYPES.get(self.kind.get())
        if not value:
            raise Error("source", "请选择实际音轨类型。")
        selected = self.selected()
        self.types.update(dict.fromkeys(selected, value))
        self.refresh()
        self.refs.selection_set(*map(str, selected))

    def save(self, manifest):
        selected = self.selected()
        if not self.ask("用途确认", "已逐项确认授权仍允许本机分析和回听？文件仅限本机私下保存。"):
            return
        path = self.files.asksaveasfilename(title="另存为新文件，不覆盖已有文件", defaultextension=".json",
                                           filetypes=[("JSON", "*.json")], confirmoverwrite=False)
        if path:
            export(self.db, selected, self.types, path, manifest=manifest)
            self.notice.set("已另存本机私有来源清单。" if manifest else "已另存分析计划。")


def main():
    import tkinter as tk

    root = tk.Tk()
    page = ImportWindow(root)
    try:
        root.mainloop()
    finally:
        page.stack.close()


if __name__ == "__main__":
    main()
