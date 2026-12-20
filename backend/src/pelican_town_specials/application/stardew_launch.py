"""Start the player's own SMAPI. Only a discovered game folder supplies the path."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from pelican_town_specials.domain.errors import AppError

from .stardew_paths import GAME_EXE, SMAPI_EXE, redirected


def _process_names() -> set[str]:
    """Lower-case executable names of every running process."""
    if sys.platform != "win32":
        return set()
    import ctypes
    from ctypes import wintypes

    class ProcessEntry(ctypes.Structure):
        _fields_ = (
            ("dwSize", wintypes.DWORD),
            ("cntUsage", wintypes.DWORD),
            ("th32ProcessID", wintypes.DWORD),
            ("th32DefaultHeapID", ctypes.c_size_t),
            ("th32ModuleID", wintypes.DWORD),
            ("cntThreads", wintypes.DWORD),
            ("th32ParentProcessID", wintypes.DWORD),
            ("pcPriClassBase", wintypes.LONG),
            ("dwFlags", wintypes.DWORD),
            ("szExeFile", wintypes.WCHAR * wintypes.MAX_PATH),
        )

    # A private handle keeps these signatures away from other ctypes users.
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateToolhelp32Snapshot.argtypes = (wintypes.DWORD, wintypes.DWORD)
    kernel32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    for step in (kernel32.Process32FirstW, kernel32.Process32NextW):
        step.argtypes = (wintypes.HANDLE, ctypes.POINTER(ProcessEntry))
        step.restype = wintypes.BOOL
    kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)

    snapshot = kernel32.CreateToolhelp32Snapshot(0x2, 0)  # TH32CS_SNAPPROCESS
    if snapshot == wintypes.HANDLE(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    names: set[str] = set()
    try:
        entry = ProcessEntry(dwSize=ctypes.sizeof(ProcessEntry))
        found = kernel32.Process32FirstW(snapshot, ctypes.byref(entry))
        while found:
            names.add(entry.szExeFile.lower())
            found = kernel32.Process32NextW(snapshot, ctypes.byref(entry))
    finally:
        kernel32.CloseHandle(snapshot)
    return names


def _start(executable: Path) -> None:
    if sys.platform != "win32":
        raise OSError("the game can only be started on Windows")
    # The shell gives SMAPI its own console, and the game outlives this app.
    os.startfile(executable, cwd=executable.parent)


def launch_smapi(game: Path) -> None:
    smapi = game / SMAPI_EXE
    try:
        if redirected(smapi) or not smapi.is_file():
            raise AppError(
                code="PTS_STARDEW_SMAPI_MISSING", message="没有找到 SMAPI，请先安装再启动游戏。",
                http_status=409, details={}, retryable=False,
            )
        if not _process_names().isdisjoint({GAME_EXE.lower(), SMAPI_EXE.lower()}):
            raise AppError(
                code="PTS_STARDEW_GAME_RUNNING", message="游戏已在运行。",
                http_status=409, details={}, retryable=False,
            )
        _start(smapi)
    except OSError as exc:
        raise AppError(
            code="PTS_STARDEW_LAUNCH_FAILED", message="无法启动 SMAPI，请从游戏目录手动打开。",
            http_status=500, details={}, retryable=True,
        ) from exc
