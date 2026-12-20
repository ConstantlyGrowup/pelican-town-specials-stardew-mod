"""Atomic per-menu storage: ``<workspace>/menus/<menu_id>/record.json``."""

from __future__ import annotations

import logging
import shutil
from pathlib import Path
from threading import RLock
from uuid import UUID

from pelican_town_specials.domain.menu import MenuRecord
from pelican_town_specials.persistence.atomic import (
    atomic_write_json,
    read_json_with_backup,
)
from pelican_town_specials.persistence.workspace import WorkspacePaths

_RECORD_FILE = "record.json"
_logger = logging.getLogger(__name__)


class MenuNotFoundError(Exception):
    """No stored menu matches the id."""


class MenuRepository:
    def __init__(self, workspace: WorkspacePaths) -> None:
        self._root = workspace.root / "menus"
        # Windows refuses to replace a record another thread is reading.
        self._lock = RLock()

    @property
    def root(self) -> Path:
        return self._root

    def save(self, record: MenuRecord) -> MenuRecord:
        with self._lock:
            path = self._record_path(record.menu_id)
            atomic_write_json(path, record.model_dump(by_alias=True, mode="json"))
            return record

    def get(self, menu_id: UUID) -> MenuRecord:
        with self._lock:
            path = self._record_path(menu_id)
            try:
                return read_json_with_backup(path, MenuRecord.model_validate)
            except FileNotFoundError as exc:
                raise MenuNotFoundError(str(menu_id)) from exc

    def list(self) -> list[MenuRecord]:
        """All readable menus, newest first; a corrupt record is skipped."""
        with self._lock:
            if not self._root.is_dir():
                return []
            records: list[MenuRecord] = []
            for directory in self._root.iterdir():
                if not directory.is_dir():
                    continue
                try:
                    menu_id = UUID(directory.name)
                except ValueError:
                    continue
                try:
                    records.append(self.get(menu_id))
                except (MenuNotFoundError, OSError, ValueError, TypeError):
                    _logger.warning("skipping unreadable menu record %s", directory.name)
            records.sort(key=lambda record: record.updated_at, reverse=True)
            return records

    def delete(self, menu_id: UUID) -> None:
        with self._lock:
            directory = self._root / str(menu_id)
            if not (directory / _RECORD_FILE).exists() and not (
                directory / f"{_RECORD_FILE}.bak"
            ).exists():
                raise MenuNotFoundError(str(menu_id))
            shutil.rmtree(directory)

    def _record_path(self, menu_id: UUID) -> Path:
        return self._root / str(menu_id) / _RECORD_FILE
