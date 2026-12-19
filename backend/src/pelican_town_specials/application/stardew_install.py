"""Remember a game's location, inspect prerequisites and install local exports."""

from __future__ import annotations

import json
import os
import re
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from itertools import chain
from pathlib import Path
from threading import Lock
from typing import Any
from uuid import UUID

from pydantic import Field

from pelican_town_specials.application.exports import ExportService
from pelican_town_specials.domain.common import StrictModel
from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.domain.export import ExportStatus
from pelican_town_specials.mod_compiler.templates import CONTENT_PATCHER_FORMAT
from pelican_town_specials.persistence.atomic import (
    atomic_write_json,
    read_json_with_backup,
)
from pelican_town_specials.persistence.workspace import WorkspacePaths

from .stardew_launch import launch_smapi
from .stardew_pack import (
    MANIFEST_LIMIT,
    PATCHER_ID,
    duplicate_error,
    install_pack,
    matches_pack,
    pack_folder,
)
from .stardew_paths import (
    GAME_EXE,
    SHORTCUT_LIMIT,
    SMAPI_EXE,
    LocationSource,
    local_path,
    redirected,
    shortcut_target,
    windows_candidates,
)


class InstallPathRequest(StrictModel):
    path: str = Field(min_length=1, max_length=32767)


class StardewEnvironmentView(StrictModel):
    detected: bool
    source: LocationSource
    game_dir: str | None
    mods_dir: str | None
    game_exe_found: bool
    smapi_installed: bool
    content_patcher_installed: bool
    content_patcher_version: str | None
    content_patcher_outdated: bool


class ModInstallResultView(StrictModel):
    installed_path: str
    pack_folder_name: str
    replaced_existing: bool
    environment: StardewEnvironmentView


class ModInstallStatusView(StrictModel):
    installed: bool


def _invalid_path() -> AppError:
    return AppError(
        code="PTS_STARDEW_DIR_INVALID", message="请选择星露谷安装目录或 Mods 文件夹。",
        http_status=422, details={}, retryable=False,
    )


def _io_error() -> AppError:
    return AppError(
        code="PTS_STARDEW_IO_FAILED", message="无法访问游戏目录，请检查权限和文件占用。",
        http_status=500, details={}, retryable=True,
    )


@dataclass(frozen=True)
class _Location:
    game: Path
    mods: Path
    source: LocationSource


def _locate(value: str, source: LocationSource) -> _Location:
    path = local_path(value)
    if source == "ENV" or path.name.lower() == "mods":
        if not path.is_dir() or path == path.parent:
            raise ValueError("missing Mods directory")
        game, mods = path.parent, path
    else:
        if path.name.lower() in (GAME_EXE.lower(), SMAPI_EXE.lower()) and path.is_file():
            path = path.parent
        if not any((path / file).is_file() for file in (GAME_EXE, SMAPI_EXE)):
            raise ValueError("missing game executable")
        game, mods = path, path / "Mods"
    if (redirected(game) or redirected(mods) or (mods.exists() and not mods.is_dir())
            or game.resolve(strict=True) != game):
        raise ValueError("unsafe game or Mods directory")
    return _Location(game, mods, source)


def _saved_directory(value: object) -> Path:
    if not isinstance(value, dict):
        raise TypeError("invalid saved location")
    game, mods = value.get("gameDir"), value.get("modsDir")
    if not isinstance(game, str) or not isinstance(mods, str):
        raise TypeError("missing paths")
    directory = local_path(mods)
    if directory.name.lower() != "mods" or directory.parent != local_path(game):
        raise ValueError("inconsistent saved location")
    return directory


def _automatic(*, steam_only: bool = False) -> _Location | None:
    for source, candidate in windows_candidates(steam_only=steam_only):
        try:
            return _locate(str(candidate), source)
        except (ValueError, OSError):
            continue
    return None


def _children(root: Path) -> Iterator[Path]:
    try:
        for child in root.iterdir():
            try:
                if not child.name.startswith(".") and not redirected(child) and child.is_dir():
                    yield child
            except OSError:
                continue
    except OSError:
        return


# Match quoted strings first so comments inside fields such as URLs survive.
_JSON_TOKENS = re.compile(r'"(?:\\.|[^"\\])*"|//[^\r\n]*|/\*.*?\*/', re.DOTALL)


def _manifests(mods: Path) -> Iterator[tuple[Path, dict[str, Any]]]:
    """Readable mod manifests up to two folders deep."""
    for group in _children(mods):
        for folder in chain((group,), _children(group)):
            manifest = folder / "manifest.json"
            try:
                if redirected(manifest) or not manifest.is_file():
                    continue
                with manifest.open("rb") as stream:
                    raw = stream.read(MANIFEST_LIMIT + 1)
                if len(raw) > MANIFEST_LIMIT:
                    continue
                text = _JSON_TOKENS.sub(
                    lambda m: m[0] if m[0].startswith('"') else " ", raw.decode("utf-8-sig")
                )
                data = json.loads(text)
            except (ValueError, OSError, RecursionError):
                continue
            if isinstance(data, dict):
                yield folder, data


def _with_id(mods: Path, unique_id: str) -> Iterator[tuple[Path, dict[str, Any]]]:
    for folder, data in _manifests(mods):
        if str(data.get("UniqueID")).casefold() == unique_id.casefold():
            yield folder, data


def _patcher(mods: Path) -> tuple[bool, str | None]:
    for _, data in _with_id(mods, PATCHER_ID):
        version = data.get("Version")
        return True, version if isinstance(version, str) else None
    return False, None


def _outdated(version: str | None) -> bool:
    """SMAPI refuses the exported packs below this Content Patcher version."""
    if not version or not re.match(r"\d+(?:\.\d+)+", version):
        return False

    def release(value: str) -> tuple[int, ...]:
        parts = [int(part) for part in re.findall(r"\d+", re.split(r"[-+]", value)[0])[:3]]
        return tuple(parts + [0] * (3 - len(parts)))

    return release(version) < release(CONTENT_PATCHER_FORMAT)


def _inspect(location: _Location | None) -> StardewEnvironmentView:
    if not location:
        return StardewEnvironmentView(
            detected=False, source="NONE", game_dir=None, mods_dir=None,
            game_exe_found=False, smapi_installed=False, content_patcher_installed=False,
            content_patcher_version=None, content_patcher_outdated=False,
        )
    game = location.game
    installed, version = _patcher(location.mods)
    return StardewEnvironmentView(
        detected=True, source=location.source, game_dir=str(game), mods_dir=str(location.mods),
        game_exe_found=(game / GAME_EXE).is_file() or (game / "Stardew Valley.dll").is_file(),
        smapi_installed=(game / SMAPI_EXE).is_file(), content_patcher_installed=installed,
        content_patcher_version=version, content_patcher_outdated=_outdated(version),
    )


class StardewInstallService:
    def __init__(
        self, workspace: WorkspacePaths, exports: ExportService, open_folder: Callable[[Path], None] | None
    ) -> None:
        self._state = workspace.app_state_dir / "stardew-install.json"
        self._exports = exports
        self._open_folder = open_folder
        self._lock = Lock()

    def _discover(self) -> _Location | None:
        try:
            # A disconnected drive is not a corrupt settings file. Fall through
            # to discovery instead of silently reactivating a previous game.
            mods = read_json_with_backup(self._state, _saved_directory)
            return _locate(str(mods if mods.is_dir() else mods.parent), "SAVED")
        except (OSError, ValueError, TypeError, RecursionError):
            pass
        if value := os.getenv("PTS_STARDEW_MODS_DIR"):
            try:
                return _locate(value, "ENV")
            except (OSError, ValueError):
                pass
        return _automatic()

    def _require_location(self) -> _Location:
        location = self._discover()
        if not location:
            raise AppError(
                code="PTS_STARDEW_DIR_NOT_CONFIGURED", message="请先选择游戏目录。",
                http_status=409, details={}, retryable=False,
            )
        return location

    def inspect_environment(self) -> StardewEnvironmentView:
        with self._lock:
            return _inspect(self._discover())

    def _save(self, path: Path) -> StardewEnvironmentView:
        with self._lock:
            location = _locate(str(path), "SAVED")
            try:
                atomic_write_json(self._state, {"gameDir": str(location.game), "modsDir": str(location.mods)})
            except OSError as exc:
                raise _io_error() from exc
            return _inspect(location)

    def set_install_path(self, value: str) -> StardewEnvironmentView:
        try:
            path = local_path(value)
            if path.suffix.lower() in (".lnk", ".url") and path.is_file() and not redirected(path):
                with path.open("rb") as stream:
                    return self.resolve_shortcut(path.name, stream.read(SHORTCUT_LIMIT + 1))
            return self._save(path)
        except (ValueError, OSError) as exc:
            raise _invalid_path() from exc

    def resolve_shortcut(self, filename: str, data: bytes) -> StardewEnvironmentView:
        if len(data) > SHORTCUT_LIMIT:
            raise AppError(
                code="PTS_STARDEW_SHORTCUT_TOO_LARGE", message="快捷方式不能超过 1 MiB。",
                http_status=413, details={}, retryable=False,
            )
        try:
            target = shortcut_target(filename, data)
            if target is None:
                steam = _automatic(steam_only=True)
                if not steam:
                    raise _invalid_path()
                target = steam.game
            return self._save(target)
        except (ValueError, OSError) as exc:
            raise _invalid_path() from exc

    def open_mods_folder(self) -> None:
        mods = self._require_location().mods
        try:
            if not self._open_folder or not mods.is_dir():
                raise _io_error()
            self._open_folder(mods)
        except OSError as exc:
            raise _io_error() from exc

    def install_status(self, export_id: UUID) -> ModInstallStatusView:
        """True only when the game would load exactly this menu already."""
        with self._lock:
            record = self._exports.get_export(export_id)
            location = self._discover()
            copies = [f for f, _ in _with_id(location.mods, record.unique_id)] if location else []
            if len(copies) != 1:
                return ModInstallStatusView(installed=False)
            try:
                with self._exports.download_export(export_id) as stream:
                    return ModInstallStatusView(installed=matches_pack(stream, record, copies[0]))
            except OSError as exc:
                raise _io_error() from exc

    def launch_game(self) -> None:
        # The lock stops a double click from starting two games.
        with self._lock:
            launch_smapi(self._require_location().game)

    def install_export_to_mods(self, export_id: UUID) -> ModInstallResultView:
        with self._lock:
            record = self._exports.get_export(export_id)
            if record.status != ExportStatus.SUCCEEDED or record.artifact_asset_id is None:
                raise AppError(
                    code="PTS_EXPORT_NOT_READY", message="请先成功打包菜单。",
                    http_status=409, details={}, retryable=False,
                )
            location = self._require_location()
            target = pack_folder(record, location.mods)
            for folder, _ in _with_id(location.mods, record.unique_id):
                if folder != target:
                    # SMAPI would skip both copies. Let the player choose.
                    raise duplicate_error(str(folder.relative_to(location.mods)))
            try:
                with self._exports.download_export(export_id) as stream:
                    target, replaced = install_pack(stream, record, location.mods)
            except OSError as exc:
                raise _io_error() from exc
            return ModInstallResultView(
                installed_path=str(target), pack_folder_name=target.name,
                replaced_existing=replaced, environment=_inspect(location),
            )
