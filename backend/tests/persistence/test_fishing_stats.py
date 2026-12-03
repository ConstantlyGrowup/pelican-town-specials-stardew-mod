"""Tech Pack T3B: fishing tally store and reward-sticker rules."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from pathlib import Path

import pytest

from pelican_town_specials.domain.fishing import earned_reward_stickers
from pelican_town_specials.persistence.fishing_stats import (
    FishingStatsRecord,
    FishingStatsStore,
    parse_fishing_stats,
)


def test_concurrent_updates_never_lose_a_catch(tmp_path: Path) -> None:
    store = FishingStatsStore(tmp_path / "fishing-stats.json")

    def add_one(_: int) -> None:
        store.update(
            lambda record: replace(
                record,
                total_fish_caught=record.total_fish_caught + 1,
                total_gold_earned=record.total_gold_earned + 30,
            )
        )

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(add_one, range(40)))

    record = store.read()
    assert record.total_fish_caught == 40
    assert record.total_gold_earned == 1200


def test_round_trip_keeps_the_disk_contract(tmp_path: Path) -> None:
    store = FishingStatsStore(tmp_path / "fishing-stats.json")
    expected = FishingStatsRecord(
        total_fish_caught=3,
        total_gold_earned=900,
        best_catch_gold=700,
        best_catch_species_id="lava-eel",
        caught_species_ids=("carp", "lava-eel"),
        unlocked_sticker_ids=("reward-pearl-glaze",),
    )

    store.update(lambda _record: expected)

    assert store.read() == expected


@pytest.mark.parametrize(
    "payload",
    [
        [],
        {"schemaVersion": 2},
        {"schemaVersion": 1, "totalFishCaught": -1},
        {"schemaVersion": 1, "totalGoldEarned": "9"},
        {"schemaVersion": 1, "bestCatchGold": True},
        {"schemaVersion": 1, "caughtSpeciesIds": "carp"},
    ],
)
def test_unusable_payloads_are_rejected(payload: object) -> None:
    with pytest.raises((ValueError, TypeError)):
        parse_fishing_stats(payload)


def test_unreadable_file_reads_as_empty_tally(tmp_path: Path) -> None:
    path = tmp_path / "fishing-stats.json"
    path.write_bytes(b"\xff\xfe broken")

    assert FishingStatsStore(path).read() == FishingStatsRecord()


@pytest.mark.parametrize(
    ("caught", "total", "expected"),
    [
        ((), 0, []),
        (("carp", "sunfish"), 9, []),
        (("carp",), 10, ["reward-iridium-sparkle"]),
        (("pufferfish",), 1, ["reward-golden-star"]),
        (
            ("legend", "lava-eel", "pufferfish"),
            12,
            [
                "reward-golden-star",
                "reward-pearl-glaze",
                "reward-legend-crown",
                "reward-iridium-sparkle",
            ],
        ),
    ],
)
def test_reward_rules_are_deterministic(
    caught: tuple[str, ...], total: int, expected: list[str]
) -> None:
    assert earned_reward_stickers(caught, total) == expected
