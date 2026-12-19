#!/usr/bin/env python3
"""Static release checks for a local VoiceTrace x64 GUI executable.

Reads bytes only. No execution of the input, no external programs, no network.
This verifies the file format and embedded distribution, not Windows runtime behavior.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
from pathlib import Path
import re
import struct
import sys
import xml.etree.ElementTree as ET

DEFAULT_ASSETS = ("index.html", "backend/server.py", "backend/models.py", "windows/setup.py")
RESOURCE_TYPES = {3: "ICON", 14: "GROUP_ICON", 16: "VERSION", 24: "MANIFEST"}


def check(condition, message):
    if not condition:
        raise ValueError(message)


def up(value, alignment):
    return (value + alignment - 1) // alignment * alignment


def read(fmt, raw, at):
    check(0 <= at <= len(raw) - struct.calcsize("<" + fmt), f"out-of-bounds field at {at:#x}")
    return struct.unpack_from("<" + fmt, raw, at)


class Image:
    def __init__(self, raw, gui=True):
        self.raw = raw
        check(raw[:2] == b"MZ", "missing DOS signature")
        pe, = read("I", raw, 60)
        check(pe >= 64 and raw[pe:pe + 4] == b"PE\0\0", "missing PE signature")
        machine, count, optlen, flags = read("HH12xHH", raw, pe + 4)
        check(machine == 0x8664 and flags & 2 and not flags & 0x2000, "expected an x64 executable")
        check(1 <= count <= 96, "invalid section count")
        opt = pe + 24
        check(optlen >= 112 and read("H", raw, opt)[0] == 0x20B, "invalid PE32+ header")
        self.entry, = read("I", raw, opt + 16)
        base, sa, fa = read("QII", raw, opt + 24)
        size, hdr, _, self.subsystem = read("IIIH", raw, opt + 56)
        check(not gui or self.subsystem == 2, "expected Windows GUI subsystem")
        check(base % 65536 == 0 and sa >= fa >= 512 and fa <= 65536
              and fa & (fa - 1) == 0 and sa & (sa - 1) == 0, "bad image alignment")
        check(hdr % fa == 0 and opt + optlen + 40 * count <= hdr <= len(raw), "invalid header size")
        ndir, = read("I", raw, opt + 108)
        check(2 <= ndir <= 16 and 112 + 8 * ndir <= optlen, "invalid directory count")
        self.dirs = [read("II", raw, opt + 112 + 8 * n) for n in range(ndir)]
        self.sections = []
        expected = up(hdr, sa)
        files = [(0, hdr)]
        for n in range(count):
            name, vs, va, length, pos, fl = read("8sIIII12xI", raw, opt + optlen + 40 * n)
            name = name.split(b"\0", 1)[0].decode("ascii")
            check(va == expected and vs and va + vs <= size, f"{name}: bad section RVA/size")
            expected = up(va + max(vs, length), sa)
            check((fl & 0xa0000000) != 0xa0000000, f"{name}: writable executable section")
            if length:
                check(pos % fa == length % fa == 0 and pos + length <= len(raw),
                      f"{name}: bad file offset or length")
                check(all(pos >= hi or pos + length <= lo for lo, hi in files),
                      f"{name}: file section overlap")
                files.append((pos, pos + length))
            self.sections.append((va, min(vs, length), pos, fl, name))
        check(size == expected, "inconsistent SizeOfImage")
        check(self.section(self.entry, 1)[3] & 0x20000000, "entry point is not executable")
        for idx, (at, length) in enumerate(self.dirs):
            if not (at or length):
                continue
            check(at and length, f"partial directory {idx}")
            if idx == 4:
                check(at % 8 == 0 and at + length <= len(raw), "invalid certificate table")
            else:
                self.section(at, length)
        self.imports = self.import_table()

    def section(self, addr, count):
        for s in self.sections:
            if s[0] <= addr and addr + count <= s[0] + s[1]:
                return s
        raise ValueError(f"RVA {addr:#x} + {count:#x} is outside initialized section data")

    def get(self, addr, n):
        va, _, pos, _, _ = self.section(addr, n)
        i = pos + addr - va
        return self.raw[i:i + n]

    def string(self, addr):
        va, length, _, _, _ = self.section(addr, 1)
        b = self.get(addr, min(4096, va + length - addr))
        s, sep, _ = b.partition(b"\0")
        check(sep and re.fullmatch(rb"[!-~]+", s), f"bad import name at {addr:#x}")
        return s.decode("ascii")

    def import_table(self):
        start, size = self.dirs[1]
        check(start and size >= 40, "missing import table")
        iat, iat_size = self.dirs[12] if len(self.dirs) > 12 else (0, 0)
        imports = {}
        for k in range(min(size // 20, 1024)):
            row = read("5I", self.get(start + k * 20, 20), 0)
            if not any(row):
                break
            lookup, stamp, _, name, slots = row
            dll = self.string(name).upper()
            check(dll.endswith(".DLL") and dll not in imports and slots, f"bad DLL descriptor {dll}")
            names = imports[dll] = []
            for j in range(65536):
                offset = 8 * j
                thunk, = read("Q", self.get((lookup or slots) + offset, 8), 0)
                address, = read("Q", self.get(slots + offset, 8), 0)
                if iat:
                    check(iat <= slots + offset <= iat + iat_size - 8, f"{dll}: IAT outside directory")
                check(address == thunk or stamp, f"{dll}: import table mismatch")
                if not thunk:
                    check(not address, f"{dll}: IAT not terminated")
                    break
                if thunk >> 63:
                    check(thunk & 0x7fffffffffff0000 == 0, f"{dll}: bad ordinal")
                    fn = "#" + str(thunk & 65535)
                else:
                    self.get(thunk, 3)
                    fn = self.string(thunk + 2)
                names.append(fn)
            else:
                raise ValueError(f"{dll}: import list not terminated")
            check(names and len(names) == len(set(names)), f"{dll}: empty or duplicate imports")
        else:
            raise ValueError("import descriptor list not terminated")
        check(imports, "no DLL imports")
        return imports

    def resources(self):
        origin, size = self.dirs[2] if len(self.dirs) > 2 else (0, 0)
        check(origin and size >= 24, "missing resource directory")
        data = self.get(origin, size)
        records = {}
        visited = set()

        def walk(at, path):
            check(at not in visited and at % 4 == 0, "repeated or unaligned resource node")
            visited.add(at)
            named, numbered = read("HH", data, at + 12)
            check(0 < named + numbered <= 4096, "bad resource node size")
            previous = -1
            for i in range(named + numbered):
                key, value = read("II", data, at + 16 + 8 * i)
                sub = bool(value >> 31)
                off = value & 0x7fffffff
                if i < named:
                    check(key >> 31, "expected named resource")
                    k = key & 0x7fffffff
                    n, = read("H", data, k)
                    check(k + 2 + n * 2 <= size, "truncated resource name")
                    key = data[k + 2:k + 2 + n * 2].decode("utf-16-le")
                else:
                    check(previous < key <= 65535, "unsorted or invalid resource IDs")
                    previous = key
                branch = path + (key,)
                check(sub == (len(branch) < 3), "unexpected resource tree depth")
                if sub:
                    walk(off, branch)
                else:
                    rva, length, _, reserved = read("4I", data, off)
                    check(length and not reserved and branch not in records, "bad resource leaf")
                    records[branch] = self.get(rva, length)
        walk(0, ())
        for kind, label in RESOURCE_TYPES.items():
            check(any(k[0] == kind for k in records), f"missing {label} resource")
        for (kind, ident, lang), item in records.items():
            if kind == 14:
                reserved, category, count = read("HHH", item, 0)
                check(not reserved and category == 1 and count > 0, "invalid icon group")
                for i in range(count):
                    w, h, _, _, _, _, length, idx = read("4BHHIH", item, 6 + 14 * i)
                    icon = records.get((3, idx, lang)) or records.get((3, idx, 0))
                    check(icon and len(icon) == length, f"missing/wrong size icon #{idx}")
                    if icon.startswith(b"\x89PNG\r\n\x1a\n"):
                        check(len(icon) >= 33 and icon[12:16] == b"IHDR", "invalid PNG icon header")
                        width, height = struct.unpack_from(">II", icon, 16)
                    else:
                        dib, width, height, planes, depth = read("IiiHH", icon, 0)
                        check(40 <= dib <= length and planes == 1 and depth in (1, 4, 8, 16, 24, 32),
                              "invalid DIB icon header")
                        height //= 2
                    check((width, height) == (w or 256, h or 256), "icon dimensions mismatch")
            elif kind == 24:
                doc = ET.fromstring(item.rstrip(b"\0") if not item.startswith((b"\xff\xfe", b"\xfe\xff")) else item)
                check(ident == 1 and doc.tag.rsplit("}", 1)[-1] == "assembly", "bad application manifest")
            elif kind == 16:
                total, length, value_type = read("HHH", item, 0)
                key = "VS_VERSION_INFO\0".encode("utf-16-le")
                start = up(6 + len(key), 4)
                check(item[6:6+len(key)] == key and not value_type and length == 52
                      and start + length <= total <= len(item), "invalid VERSION resource")
                check(read("I", item, start)[0] == 0xFEEF04BD, "bad VS_FIXEDFILEINFO signature")
        return records


def verify_payload(pe, root, assets, media):
    for name in assets:
        data = (root / name).read_bytes()
        check(data, f"empty asset {name}")
        count = 0
        for _, size, at, flags, _ in pe.sections:
            if flags & 0x40000000 and not flags & 0x20000000:
                count += pe.raw.count(data, at, at + size)
        check(count == 1, f"expected a single intact copy of {name}, got {count}")
        if Path(name).name == "index.html":
            check(re.search(rb"\bpersonal\s*=\s*null\b", data), "personal demo flag is set")
        print(f"  {name}  {len(data):,} bytes  {hashlib.sha256(data).hexdigest()[:16]}")
    check(not re.search(rb"data:(?:audio|video)/[^,]{1,100},[a-z0-9/+]{128}", pe.raw, re.I),
          "embedded media URI detected")
    check(not re.search(rb"\bpersonal\s*=\s*\{\s*[\"']?a[\"']?\s*:", pe.raw),
          "personal demo object detected")
    check(not re.search(rb"[a-zA-Z0-9+/]{32768}", pe.raw), "unexpected large base64 payload")
    check(not re.search(rb"RIFF....WAVE", pe.raw, re.S), "embedded WAV header detected")
    for source in media:
        raw = source.read_bytes()
        check(len(raw) >= 4096, "reference media is too short")
        for p in (0.2, 0.5, 0.8):
            i = 3 * int((len(raw) - 3072) * p / 3)
            part = raw[i:i + 3072]
            check(part not in pe.raw and base64.b64encode(part) not in pe.raw,
                  "reference media sample found in distribution")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("exe", type=Path)
    ap.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent,
                    help="base directory for relative asset paths")
    ap.add_argument("--asset", action="append", help="replace default asset list (repeat as needed)")
    ap.add_argument("--no-assets", action="store_true", help="skip asset comparisons only")
    ap.add_argument("--no-resources", action="store_true", help="skip resource requirements")
    ap.add_argument("--allow-console", action="store_true", help="allow a non-GUI subsystem")
    ap.add_argument("--entry-rva", type=lambda s: int(s, 0), help="expected entry RVA, e.g. 0x1000")
    ap.add_argument("--require-import", action="append", default=[], metavar="DLL!Function")
    ap.add_argument("--private-media", action="append", type=Path, default=[],
                    help="also compare against a known private file (repeatable)")
    ap.add_argument("--verbose", action="store_true", help="display individual imports")
    opts = ap.parse_args()
    try:
        pe = Image(opts.exe.read_bytes(), not opts.allow_console)
        if opts.entry_rva is not None:
            check(pe.entry == opts.entry_rva, "unexpected entry RVA")
        print(f"PE32+ AMD64  subsystem={pe.subsystem}  entry={pe.entry:#x}  sections={len(pe.sections)}")
        for dll, names in pe.imports.items():
            print(" ", dll, len(names), ", ".join(names) if opts.verbose else "")
        for spec in opts.require_import:
            dll, sep, name = spec.partition("!")
            check(sep and name in pe.imports.get(dll.upper(), ()), f"missing import {spec}")
        if not opts.no_resources:
            resources = pe.resources()
            print("Resources:", ", ".join(f"{n}={sum(k[0] == t for k in resources)}"
                                          for t, n in RESOURCE_TYPES.items()))
        verify_payload(pe, opts.root, [] if opts.no_assets else opts.asset or DEFAULT_ASSETS, opts.private_media)
        print("SHA256", hashlib.sha256(pe.raw).hexdigest())
        print("PASS: static binary and selected payload checks. Windows execution is a separate test.")
        return 0
    except (OSError, ValueError, ET.ParseError, struct.error) as exc:
        print("FAIL:", exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
