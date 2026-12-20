"""Fail-open persistence for the achievement ledger (``app-state/achievements.json``).

Same rules as the fishing tally: one lock serializes read-modify-write, every
write is an atomic temp-file replace that keeps a ``.bak`` copy, and a missing,
corrupt or future-schema file never blocks the app (reads fall back to the
``.bak`` copy and then to an empty ledger, with a warning). Unknown achievement
ids and unreadable timestamps are dropped on read, so a hand-edited file cannot
unlock anything that does not exist.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from threading import Lock
from typing import Any

from pelican_town_specials.domain.achievements import ACHIEVEMENT_IDS
from pelican_town_specials.persistence.atomic import (
    atomic_write_json,
    read_json_with_backup,
)

ACHIEVEMENTS_FILE = "achievements.json"
ACHIEVEMENTS_SCHEMA_VERSION = 1

_logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class AchievementsRecord:
    # achievementId -> unlockedAt (ISO-8601 UTC, e.g. "2026-12-17T08:30:00Z").
    unlocked: Mapping[str, str] = field(default_factory=dict)

    def to_json(self) -> dict[str, Any]:
        return {
            "schemaVersion": ACHIEVEMENTS_SCHEMA_VERSION,
            "unlocked": {
                achievement_id: self.unlocked[achievement_id]
                for achievement_id in ACHIEVEMENT_IDS
                if achievement_id in self.unlocked
            },
        }


def format_unlocked_at(moment: datetime) -> str:
    return moment.astimezone(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_unlocked_at(value: str) -> datetime:
    moment = datetime.fromisoformat(value)
    if moment.tzinfo is None:
        raise ValueError("unlockedAt must carry a timezone")
    return moment.astimezone(UTC)


def parse_achievements(payload: object) -> AchievementsRecord:
    """Validate a v1 document; raise ``ValueError``/``TypeError`` if unusable."""
    if not isinstance(payload, dict):
        raise TypeError("achievements must be a JSON object")
    if payload.get("schemaVersion") != ACHIEVEMENTS_SCHEMA_VERSION:
        raise ValueError("unsupported achievements schema")
    raw = payload.get("unlocked", {})
    if not isinstance(raw, dict):
        raise TypeError("unlocked must be an object")
    unlocked: dict[str, str] = {}
    for achievement_id, value in raw.items():
        if achievement_id not in ACHIEVEMENT_IDS or not isinstance(value, str):
            continue
        try:
            unlocked[achievement_id] = format_unlocked_at(parse_unlocked_at(value))
        except ValueError:
            continue
    return AchievementsRecord(unlocked=unlocked)


class AchievementsStore:
    """Serialize read-modify-write updates of one ledger file."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = Lock()

    def read(self) -> AchievementsRecord:
        with self._lock:
            return self._read_unlocked()

    def update(
        self, mutate: Callable[[AchievementsRecord], AchievementsRecord]
    ) -> tuple[AchievementsRecord, AchievementsRecord]:
        """Apply ``mutate`` atomically; return ``(before, after)``.

        Nothing is written when ``mutate`` returns the record unchanged.
        """
        with self._lock:
            before = self._read_unlocked()
            after = mutate(before)
            if after is not before and after != before:
                atomic_write_json(self.path, after.to_json())
            return before, after

    def _read_unlocked(self) -> AchievementsRecord:
        try:
            return read_json_with_backup(self.path, parse_achievements)
        except FileNotFoundError:
            return AchievementsRecord()
        except (OSError, ValueError, TypeError):
            _logger.warning("achievements unreadable; starting from an empty ledger")
            return AchievementsRecord()
