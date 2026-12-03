"""Fail-open persistence for the fishing minigame tally (``app-state/fishing-stats.json``).

A missing, corrupt or future-schema file never blocks the app: reads fall back
to the ``.bak`` copy and then to an empty tally. Unknown species or sticker ids
are dropped on read so a hand-edited file cannot unlock anything that does not
exist.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock
from typing import Any

from pelican_town_specials.domain.fishing import FISH_SPECIES_IDS, REWARD_STICKER_IDS
from pelican_town_specials.persistence.atomic import (
    atomic_write_json,
    read_json_with_backup,
)

FISHING_STATS_FILE = "fishing-stats.json"
FISHING_STATS_SCHEMA_VERSION = 1

_logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class FishingStatsRecord:
    total_fish_caught: int = 0
    total_gold_earned: int = 0
    best_catch_gold: int = 0
    best_catch_species_id: str | None = None
    caught_species_ids: tuple[str, ...] = field(default_factory=tuple)
    unlocked_sticker_ids: tuple[str, ...] = field(default_factory=tuple)

    def to_json(self) -> dict[str, Any]:
        return {
            "schemaVersion": FISHING_STATS_SCHEMA_VERSION,
            "totalFishCaught": self.total_fish_caught,
            "totalGoldEarned": self.total_gold_earned,
            "bestCatchGold": self.best_catch_gold,
            "bestCatchSpeciesId": self.best_catch_species_id,
            "caughtSpeciesIds": list(self.caught_species_ids),
            "unlockedStickerIds": list(self.unlocked_sticker_ids),
        }


def parse_fishing_stats(payload: object) -> FishingStatsRecord:
    """Validate the on-disk shape; raise ``ValueError``/``TypeError`` if unusable."""
    if not isinstance(payload, dict):
        raise TypeError("fishing stats must be a JSON object")
    if payload.get("schemaVersion") != FISHING_STATS_SCHEMA_VERSION:
        raise ValueError("unsupported fishing stats schema")
    best_species = payload.get("bestCatchSpeciesId")
    return FishingStatsRecord(
        total_fish_caught=_counter(payload, "totalFishCaught"),
        total_gold_earned=_counter(payload, "totalGoldEarned"),
        best_catch_gold=_counter(payload, "bestCatchGold"),
        best_catch_species_id=best_species if best_species in FISH_SPECIES_IDS else None,
        caught_species_ids=_known_ids(payload.get("caughtSpeciesIds"), FISH_SPECIES_IDS),
        unlocked_sticker_ids=_known_ids(payload.get("unlockedStickerIds"), REWARD_STICKER_IDS),
    )


class FishingStatsStore:
    """Serialize read-modify-write updates of one tally file."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = Lock()

    def read(self) -> FishingStatsRecord:
        with self._lock:
            return self._read_unlocked()

    def update(
        self, mutate: Callable[[FishingStatsRecord], FishingStatsRecord]
    ) -> tuple[FishingStatsRecord, FishingStatsRecord]:
        """Apply ``mutate`` atomically; return ``(before, after)``."""
        with self._lock:
            before = self._read_unlocked()
            after = mutate(before)
            atomic_write_json(self.path, after.to_json())
            return before, after

    def _read_unlocked(self) -> FishingStatsRecord:
        try:
            return read_json_with_backup(self.path, parse_fishing_stats)
        except FileNotFoundError:
            return FishingStatsRecord()
        except (OSError, ValueError, TypeError):
            _logger.warning("fishing stats unreadable; starting from an empty tally")
            return FishingStatsRecord()


def _counter(payload: dict[str, Any], key: str) -> int:
    value = payload.get(key, 0)
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError(f"{key} must be a non-negative integer")
    return value


def _known_ids(raw: object, known: tuple[str, ...]) -> tuple[str, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise TypeError("id list must be an array")
    present = {value for value in raw if isinstance(value, str)}
    return tuple(item for item in known if item in present)
