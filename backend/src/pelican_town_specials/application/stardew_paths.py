"""Read-only game discovery and bounded decoding of local Windows shortcuts."""

from __future__ import annotations

import os
import re
import stat
import struct
import sys
from collections.abc import Iterator
from pathlib import Path, PureWindowsPath
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

WINDOWS = sys.platform == "win32"
SHORTCUT_LIMIT = 1024 * 1024
GAME_EXE = "Stardew Valley.exe"
SMAPI_EXE = "StardewModdingAPI.exe"
LocationSource = Literal["SAVED", "ENV", "STEAM", "GOG", "DEFAULT", "NONE"]
_SHELL_LINK = UUID("00021401-0000-0000-c000-000000000046").bytes_le


def local_path(value: str) -> Path:
    """Reject relative paths, Windows device names and remote shares before IO."""
    value = value.strip().strip('"')
    path = Path(value)
    if (not path.is_absolute() or value.replace("\\", "/").startswith("//")
            or ".." in path.parts or "\0" in value or ":" in value[len(path.drive):]):
        raise ValueError("expected a local absolute path")
    if os.name == "nt" and any(os.path.isreserved(part) for part in path.parts[1:]):
        raise ValueError("reserved path")
    return path


def redirected(path: Path) -> bool:
    """Includes dangling links and Windows junctions, even before resolve()."""
    try:
        info = path.lstat()
    except FileNotFoundError:
        return False
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    )


def _registry(hive: str, key: str, value: str) -> str | None:
    if sys.platform != "win32":
        return None
    import winreg

    root = winreg.HKEY_CURRENT_USER if hive == "HKCU" else winreg.HKEY_LOCAL_MACHINE
    try:
        with winreg.OpenKey(root, key) as entry:
            data, kind = winreg.QueryValueEx(entry, value)
            if kind in (winreg.REG_SZ, winreg.REG_EXPAND_SZ) and isinstance(data, str):
                return os.path.expandvars(data)
    except OSError:
        pass
    return None


def steam_libraries(steam: Path) -> Iterator[Path]:
    yield steam
    try:
        with (steam / "steamapps" / "libraryfolders.vdf").open("rb") as stream:
            text = stream.read(4 * 1024 * 1024).decode("utf-8-sig")
    except (OSError, UnicodeError):
        return
    # Support legacy numbered library keys, but skip the numeric size pairs
    # nested under "apps" in modern files.
    seen = {steam}
    for match in re.finditer(r'"(?:path|\d+)"\s*"([^"\r\n]+)"', text, re.IGNORECASE):
        path = Path(match[1].replace("\\\\", "\\"))
        if path not in seen and (path.is_absolute() or PureWindowsPath(path).is_absolute()):
            seen.add(path)
            yield path


def windows_candidates(*, steam_only: bool = False) -> Iterator[tuple[LocationSource, Path]]:
    if not WINDOWS:
        return
    steam_game = Path("steamapps/common/Stardew Valley")
    for hive, key, field in (
        ("HKCU", r"Software\Valve\Steam", "SteamPath"),
        ("HKLM", r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
    ):
        location = _registry(hive, key, field)
        if not location:
            continue
        try:
            for library in steam_libraries(local_path(location)):
                yield "STEAM", library / steam_game
        except ValueError:
            continue
    if not steam_only:
        gog = _registry("HKLM", r"SOFTWARE\WOW6432Node\GOG.com\Games\1453375253", "path")
        if gog:
            yield "GOG", Path(gog)
    for drive in "CDEF":
        for folder in ("Steam", "SteamLibrary", "Program Files (x86)/Steam"):
            yield "DEFAULT", Path(f"{drive}:/") / folder / steam_game
        if not steam_only:
            yield "DEFAULT", Path(f"{drive}:/GOG Games/Stardew Valley")


def _link_text(info: bytes, offset: int, wide: bool) -> str:
    if offset < 28 or offset >= len(info):
        raise ValueError("invalid link offset")
    unit = 2 if wide else 1
    for end in range(offset, len(info), unit):
        if info[end:end + unit] == bytes(unit):
            return info[offset:end].decode("utf-16-le" if wide else _ansi())
    raise ValueError("unterminated link path")


def _ansi() -> str:
    return "mbcs" if os.name == "nt" else "cp1252"


def _shell_link(data: bytes) -> Path:
    """MS-SHLLINK LinkInfo and StringData. Never run a target or parse arguments."""
    if len(data) < 76 or data[:4] != b"L\0\0\0" or data[4:20] != _SHELL_LINK:
        raise ValueError("invalid shell link")
    flags = struct.unpack_from("<I", data, 20)[0]
    pos = 76
    if flags & 1:  # LinkTargetIDList
        pos += 2 + struct.unpack_from("<H", data, pos)[0]
    if flags & 2:
        size, header, kind = struct.unpack_from("<III", data, pos)
        if not 28 <= header <= size <= len(data) - pos or kind & 2:
            raise ValueError("invalid or remote link")
        info = data[pos:pos + size]
        if kind & 1:
            base, suffix = struct.unpack_from("<I4xI", info, 16)
            wide_base, wide_suffix = struct.unpack_from("<II", info, 28) if header >= 36 else (0, 0)
            path = local_path(_link_text(info, wide_base or base, bool(wide_base)))
            if wide_suffix or suffix:
                tail = _link_text(info, wide_suffix or suffix, bool(wide_suffix))
                if tail:
                    path = local_path(str(path / tail.lstrip("\\/")))
            return path
        pos += size
    # Some local links only carry a counted path and working directory.
    wide = bool(flags & 128)
    for flag in (4, 8, 16):  # NameString, RelativePath, WorkingDir
        if not flags & flag:
            continue
        count = struct.unpack_from("<H", data, pos)[0]
        start = pos + 2
        pos = start + count * (2 if wide else 1)
        if pos > len(data):
            raise ValueError("truncated string")
        if flag != 4:
            value = data[start:pos].decode("utf-16-le" if wide else _ansi())
            if Path(value).is_absolute():
                return local_path(value)
    raise ValueError("no local link target")


def _url_text(data: bytes) -> str:
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Windows writes non-ASCII paths such as IconFile in the system code
        # page. An unreadable character there must not hide the URL line.
        return data.decode(_ansi(), errors="replace")


def shortcut_target(filename: str, data: bytes) -> Path | None:
    """A None target requests Steam discovery for Stardew Valley only."""
    suffix = Path(filename).suffix.lower()
    if len(data) > SHORTCUT_LIMIT:
        raise ValueError("shortcut too large")
    if suffix == ".lnk":
        try:
            return _shell_link(data)
        except struct.error as exc:
            raise ValueError("truncated shell link") from exc
    if suffix == ".url":
        for line in _url_text(data).splitlines():
            key, _, target = line.partition("=")
            if key.strip().lower() != "url":
                continue
            url = target.strip()
            if url.lower().rstrip("/") == "steam://rungameid/413150":
                return None
            parts = urlsplit(url)
            if parts.scheme == "file" and not (parts.netloc or parts.query or parts.fragment):
                return local_path(str(Path.from_uri(url)))
            break
    raise ValueError("unsupported shortcut")
