"""Tech Pack T7C: atomic, idempotent and fail-open achievement ledger."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from pelican_town_specials.application.achievements import AchievementService
from pelican_town_specials.domain.achievements import (
    ACHIEVEMENT_IDS,
    FIRST_FISH_CAUGHT,
    FIRST_IMPORT_MENU,
    FIVE_DISHES_COLLECTED,
)
from pelican_town_specials.persistence.achievements import (
    ACHIEVEMENTS_FILE,
    AchievementsRecord,
    AchievementsStore,
)


class _Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 12, 17, 8, 30, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now

    def tick(self) -> None:
        self.now += timedelta(hours=1)


@pytest.fixture
def ledger(tmp_path: Path) -> Path:
    return tmp_path / "app-state" / ACHIEVEMENTS_FILE


def _service(path: Path, clock: _Clock | None = None, **kwargs: object) -> AchievementService:
    return AchievementService(AchievementsStore(path), clock=clock or _Clock(), **kwargs)  # type: ignore[arg-type]


def test_a_missing_ledger_reads_as_all_locked(ledger: Path) -> None:
    view = _service(ledger).list_achievements()

    assert (view.unlocked_count, view.total_count) == (0, 9)
    assert [item.id for item in view.achievements] == list(ACHIEVEMENT_IDS)
    assert not any(item.unlocked or item.unlocked_at for item in view.achievements)
    assert not ledger.exists()


def test_unlock_writes_schema_v1_atomically_and_returns_the_snapshot(ledger: Path) -> None:
    service = _service(ledger)

    unlocked = service.unlock(FIRST_IMPORT_MENU)

    assert unlocked is not None
    assert unlocked.id == FIRST_IMPORT_MENU
    assert unlocked.unlocked is True
    assert unlocked.unlocked_at == datetime(2026, 12, 17, 8, 30, tzinfo=UTC)
    assert unlocked.reward_sticker_id == "ach-wax-seal"
    assert unlocked.reward_sticker_sprite_url == "/api/v1/pixel-studio/sprites/stickers/ach-wax-seal"
    assert json.loads(ledger.read_text(encoding="utf-8")) == {
        "schemaVersion": 1,
        "unlocked": {FIRST_IMPORT_MENU: "2026-12-17T08:30:00Z"},
    }
    # No temp files are left behind by the atomic replace.
    assert sorted(path.name for path in ledger.parent.iterdir()) == [ACHIEVEMENTS_FILE]


def test_unlocking_twice_keeps_the_first_timestamp(ledger: Path) -> None:
    clock = _Clock()
    service = _service(ledger, clock)
    service.unlock(FIRST_FISH_CAUGHT)
    first = ledger.read_bytes()

    clock.tick()
    again = service.unlock(FIRST_FISH_CAUGHT)
    service.record(FIRST_FISH_CAUGHT)

    assert again is None
    assert ledger.read_bytes() == first
    item = next(i for i in service.list_achievements().achievements if i.id == FIRST_FISH_CAUGHT)
    assert item.unlocked_at == datetime(2026, 12, 17, 8, 30, tzinfo=UTC)


def test_a_corrupt_ledger_recovers_from_the_backup(ledger: Path) -> None:
    service = _service(ledger)
    service.unlock(FIRST_IMPORT_MENU)
    service.unlock(FIRST_FISH_CAUGHT)  # the .bak now holds the first unlock only
    ledger.write_text("{not json", encoding="utf-8")

    view = service.list_achievements()

    assert [item.id for item in view.achievements if item.unlocked] == [FIRST_IMPORT_MENU]


def test_a_corrupt_ledger_without_backup_fails_open_to_empty(
    ledger: Path, caplog: pytest.LogCaptureFixture
) -> None:
    ledger.parent.mkdir(parents=True)
    ledger.write_text('{"schemaVersion": 99}', encoding="utf-8")
    service = _service(ledger)

    with caplog.at_level(logging.WARNING):
        assert service.list_achievements().unlocked_count == 0
    assert "achievements unreadable" in caplog.text
    # The next unlock starts a fresh, valid ledger.
    assert service.unlock(FIRST_IMPORT_MENU) is not None
    assert json.loads(ledger.read_text(encoding="utf-8"))["unlocked"].keys() == {FIRST_IMPORT_MENU}


def test_unknown_ids_and_bad_timestamps_are_dropped_on_read(ledger: Path) -> None:
    ledger.parent.mkdir(parents=True)
    ledger.write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "unlocked": {
                    FIRST_IMPORT_MENU: "2026-12-01T10:00:00+08:00",
                    FIRST_FISH_CAUGHT: "yesterday",
                    "secret_cheat": "2026-12-01T10:00:00Z",
                    FIVE_DISHES_COLLECTED: 42,
                },
            }
        ),
        encoding="utf-8",
    )

    record = AchievementsStore(ledger).read()

    assert record == AchievementsRecord(unlocked={FIRST_IMPORT_MENU: "2026-12-01T02:00:00Z"})


def test_a_failed_write_never_escapes_record(ledger: Path, caplog: pytest.LogCaptureFixture) -> None:
    # A directory where the ledger should be makes every write fail.
    ledger.mkdir(parents=True)
    service = _service(ledger)

    with caplog.at_level(logging.WARNING):
        service.record(FIRST_IMPORT_MENU, "not-an-achievement")
        service.check_collection()

    assert service.unlocked_sticker_ids() == frozenset()
    assert caplog.text.count("PTS_ACHIEVEMENT_RECORD_FAILED") == 2


def test_unknown_achievement_ids_are_rejected_by_unlock(ledger: Path) -> None:
    with pytest.raises(ValueError):
        _service(ledger).unlock("not-an-achievement")


@pytest.mark.parametrize(
    ("total", "own", "unlocked"),
    # Showcase dishes never count, however many there are (Tech Pack T9B).
    [(9, 4, False), (10, 0, False), (30, 4, False), (5, 5, True), (12, 12, True), (0, 0, False)],
)
def test_the_collection_milestone_counts_only_dishes_you_made_or_imported(
    ledger: Path, total: int, own: int, unlocked: bool
) -> None:
    service = _service(ledger, collection_counts=lambda: (total, own))

    service.check_collection()

    assert (FIVE_DISHES_COLLECTED in AchievementsStore(ledger).read().unlocked) is unlocked
    assert ("ach-kitchen-spark" in service.unlocked_sticker_ids()) is unlocked


def test_the_collection_check_skips_counting_once_unlocked(ledger: Path) -> None:
    calls: list[int] = []

    def counts() -> tuple[int, int]:
        calls.append(1)
        return (10, 10)

    service = _service(ledger, collection_counts=counts)
    service.check_collection()
    service.check_collection()

    assert len(calls) == 1


def test_backfill_runs_once_per_process_and_ignores_unknown_ids(ledger: Path) -> None:
    probes: list[int] = []

    def probe() -> list[str]:
        probes.append(1)
        return [FIRST_FISH_CAUGHT, FIRST_FISH_CAUGHT, "bogus"]

    service = _service(ledger, existing_state=probe)

    assert service.sync_from_existing_state() == (FIRST_FISH_CAUGHT,)
    first = service.list_achievements()
    second = service.list_achievements()

    assert len(probes) == 1
    assert first.unlocked_count == second.unlocked_count == 1


def test_a_broken_backfill_probe_fails_open(ledger: Path) -> None:
    def probe() -> list[str]:
        raise RuntimeError("disk on fire")

    service = _service(ledger, existing_state=probe)

    assert service.list_achievements().unlocked_count == 0
