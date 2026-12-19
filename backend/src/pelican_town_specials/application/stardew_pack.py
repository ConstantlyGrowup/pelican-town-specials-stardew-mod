"""Validate an export against its compiler record, then publish it on one volume."""

from __future__ import annotations

import json
import os
import re
import shutil
import stat
import zlib
from pathlib import Path
from typing import BinaryIO
from uuid import uuid4
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile, ZipInfo

from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.domain.export import ExportRecordView
from pelican_town_specials.mod_compiler.compiler import PACK_FOLDER_PREFIX

from .stardew_paths import redirected

MAX_ENTRIES = 256
MAX_UNPACKED_BYTES = 64 * 1024 * 1024
MANIFEST_LIMIT = 1024 * 1024
PATCHER_ID = "Pathoschild.ContentPatcher"


def _invalid() -> AppError:
    return AppError(
        code="PTS_STARDEW_ZIP_INVALID", http_status=422, retryable=False,
        message="这个菜单包无法安全安装，请重新打包。", details={},
    )


def _validate(archive: ZipFile, folder: str, unique_id: str) -> list[ZipInfo]:
    entries = archive.infolist()
    if not 0 < len(entries) <= MAX_ENTRIES or sum(i.file_size for i in entries) > MAX_UNPACKED_BYTES:
        raise _invalid()
    seen: set[str] = set()
    for info in entries:
        name = info.filename
        mode = stat.S_IFMT(info.external_attr >> 16)
        if (
            name != info.orig_filename or not name.startswith(folder + "/")
            or info.flag_bits & 1 or info.compress_type not in (ZIP_STORED, ZIP_DEFLATED)
            or mode not in (0, stat.S_IFDIR if info.is_dir() else stat.S_IFREG)
            or info.external_attr & stat.FILE_ATTRIBUTE_REPARSE_POINT
        ):
            raise _invalid()
        normalized = name.removesuffix("/")
        if normalized.casefold() in seen:
            raise _invalid()
        seen.add(normalized.casefold())
        # Compiler assets use portable names. Reject traversal, alternate data
        # streams, case aliases, DOS devices and non-content files on every OS.
        for part in normalized.split("/")[1:]:
            if (not re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*", part) or part.endswith(".")
                    or re.fullmatch(r"CON|PRN|AUX|NUL|(?:COM|LPT)\d", part.split(".")[0], re.IGNORECASE)):
                raise _invalid()
        if not info.is_dir() and not name.endswith((".txt", ".json", ".png")):
            raise _invalid()

    manifest = archive.getinfo(folder + "/manifest.json")
    archive.getinfo(folder + "/content.json")
    if manifest.file_size > MANIFEST_LIMIT:
        raise _invalid()
    metadata = json.loads(archive.read(manifest))
    if not isinstance(metadata, dict) or metadata.get("UniqueID") != unique_id:
        raise _invalid()
    parent = metadata.get("ContentPackFor")
    if not isinstance(parent, dict) or parent.get("UniqueID") != PATCHER_ID:
        raise _invalid()
    return entries


def _same_pack(target: Path, unique_id: str) -> bool:
    manifest = target / "manifest.json"
    if redirected(target) or not target.is_dir() or redirected(manifest):
        return False
    if not manifest.is_file() or manifest.stat().st_size > MANIFEST_LIMIT:
        return False
    try:
        metadata = json.loads(manifest.read_bytes())
    except (ValueError, RecursionError):
        return False
    return isinstance(metadata, dict) and metadata.get("UniqueID") == unique_id


def duplicate_error(folder: str) -> AppError:
    return AppError(
        code="PTS_STARDEW_PACK_DUPLICATE", http_status=409, retryable=False,
        message="Mods 的其他文件夹里已有这个菜单包，请先移走旧的一份。", details={"folder": folder},
    )


def _conflict() -> AppError:
    return AppError(
        code="PTS_STARDEW_PACK_CONFLICT", http_status=409, retryable=False,
        message="同名菜单包来自其他作者或旧的应用数据，已保留原文件。", details={},
    )


def _publish(mods: Path, target: Path, archive: ZipFile, entries: list[ZipInfo], unique_id: str) -> bool:
    mods.mkdir(parents=True, exist_ok=True)
    if redirected(mods):
        raise _conflict()
    staging = mods / f".pts-install-tmp-{uuid4().hex}"
    staging.mkdir()
    backup = staging / "previous"
    committed = False
    try:
        for info in entries:
            if info.is_dir():
                continue
            output = staging / info.filename
            output.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(info) as source, output.open("xb") as out:
                shutil.copyfileobj(source, out, length=64 * 1024)

        replacing = target.exists()
        if redirected(target) or (replacing and not _same_pack(target, unique_id)):
            raise _conflict()
        if replacing:
            os.replace(target, backup)
        try:
            # Verify the actual directory moved, even if another process
            # changed it between the initial manifest check and the rename.
            if replacing and not _same_pack(backup, unique_id):
                raise _conflict()
            os.replace(staging / target.name, target)
            committed = True
        finally:
            if replacing and not committed:
                os.replace(backup, target)
        return replacing
    finally:
        # Even if Windows also blocks rollback, never discard the only old copy.
        if committed or not os.path.lexists(backup):
            shutil.rmtree(staging, ignore_errors=True)


def pack_folder(record: ExportRecordView, mods: Path) -> Path:
    return mods / (PACK_FOLDER_PREFIX + record.spec.pack_slug)


def matches_pack(stream: BinaryIO, record: ExportRecordView, folder: Path) -> bool:
    """Whether a mod folder holds every file of this export, byte for byte."""
    try:
        with ZipFile(stream) as archive:
            for info in _validate(archive, pack_folder(record, folder).name, record.unique_id):
                if info.is_dir():
                    continue
                path = folder.joinpath(*info.filename.split("/")[1:])
                if redirected(path) or not path.is_file() or path.stat().st_size != info.file_size:
                    return False
                if path.read_bytes() != archive.read(info):
                    return False
            return True
    except (BadZipFile, KeyError, ValueError, RecursionError, EOFError, zlib.error, NotImplementedError) as exc:
        raise _invalid() from exc


def install_pack(stream: BinaryIO, record: ExportRecordView, mods: Path) -> tuple[Path, bool]:
    # Never let the archive choose the existing directory to replace.
    target = pack_folder(record, mods)
    try:
        with ZipFile(stream) as archive:
            entries = _validate(archive, target.name, record.unique_id)
            return target, _publish(mods, target, archive, entries, record.unique_id)
    except (BadZipFile, KeyError, ValueError, RecursionError, EOFError, zlib.error, NotImplementedError) as exc:
        raise _invalid() from exc
