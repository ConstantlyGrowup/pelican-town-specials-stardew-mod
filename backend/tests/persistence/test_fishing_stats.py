"""Tech Pack T3B / T4C: fishing tally store, v1 → v2 migration and shop catalog."""

from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from pathlib import Path

import pytest

from pelican_town_specials.domain.fishing import (
    REWARD_STICKER_IDS,
    WILLY_SHOP_BADGES,
    shop_badge,
)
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


def test_v2_round_trip_keeps_the_disk_contract(tmp_path: Path) -> None:
    store = FishingStatsStore(tmp_path / "fishing-stats.json")
    expected = FishingStatsRecord(
        total_fish_caught=3,
        total_gold_earned=900,
        best_catch_gold=700,
        best_catch_species_id="lava-eel",
        caught_species_ids=("carp", "lava-eel"),
        unlocked_sticker_ids=("reward-golden-star", "reward-pearl-glaze"),
        gold_spent=150,
        species_catch_counts={"carp": 2, "lava-eel": 1},
        purchased_sticker_ids=("reward-golden-star",),
    )

    store.update(lambda _record: expected)

    stored = json.loads(store.path.read_text(encoding="utf-8"))
    assert stored["schemaVersion"] == 2
    assert stored["goldSpent"] == 150
    assert stored["speciesCatchCounts"] == {"carp": 2, "lava-eel": 1}
    assert stored["purchasedStickerIds"] == ["reward-golden-star"]
    assert store.read() == expected
    assert store.read().gold_balance == 750


def test_v1_files_migrate_losslessly(tmp_path: Path) -> None:
    path = tmp_path / "fishing-stats.json"
    path.write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "totalFishCaught": 12,
                "totalGoldEarned": 2480,
                "bestCatchGold": 700,
                "bestCatchSpeciesId": "lava-eel",
                "caughtSpeciesIds": ["carp", "lava-eel", "pufferfish"],
                "unlockedStickerIds": ["reward-golden-star", "reward-iridium-sparkle"],
            }
        ),
        encoding="utf-8",
    )
    store = FishingStatsStore(path)

    record = store.read()

    assert (record.total_fish_caught, record.total_gold_earned, record.best_catch_gold) == (12, 2480, 700)
    assert record.caught_species_ids == ("carp", "pufferfish", "lava-eel")
    assert dict(record.species_catch_counts) == {"carp": 1, "pufferfish": 1, "lava-eel": 1}
    assert record.gold_spent == 0
    assert record.gold_balance == 2480
    assert record.purchased_sticker_ids == ()
    assert record.owned_sticker_ids == ("reward-golden-star", "reward-iridium-sparkle")

    # The next write persists v2 without losing anything.
    store.update(lambda current: current)
    stored = json.loads(path.read_text(encoding="utf-8"))
    assert stored["schemaVersion"] == 2
    assert stored["totalGoldEarned"] == 2480
    assert stored["unlockedStickerIds"] == ["reward-golden-star", "reward-iridium-sparkle"]
    assert stored["speciesCatchCounts"] == {"carp": 1, "pufferfish": 1, "lava-eel": 1}


@pytest.mark.parametrize(
    "payload",
    [
        [],
        {"schemaVersion": 3},
        {"schemaVersion": 1, "totalFishCaught": -1},
        {"schemaVersion": 1, "totalGoldEarned": "9"},
        {"schemaVersion": 1, "bestCatchGold": True},
        {"schemaVersion": 1, "caughtSpeciesIds": "carp"},
        {"schemaVersion": 2, "totalGoldEarned": 100, "goldSpent": 150},
        {"schemaVersion": 2, "speciesCatchCounts": {"carp": -1}},
        {"schemaVersion": 2, "speciesCatchCounts": ["carp"]},
    ],
)
def test_unusable_payloads_are_rejected(payload: object) -> None:
    with pytest.raises((ValueError, TypeError)):
        parse_fishing_stats(payload)


def test_v2_drops_unknown_ids_and_backfills_counts() -> None:
    record = parse_fishing_stats(
        {
            "schemaVersion": 2,
            "totalGoldEarned": 50,
            "caughtSpeciesIds": ["carp", "goldfish"],
            "speciesCatchCounts": {"sardine": 3, "goldfish": 9},
            "purchasedStickerIds": ["reward-golden-star", "reward-x"],
        }
    )
    assert dict(record.species_catch_counts) == {"sardine": 3, "carp": 1}
    assert record.caught_species_ids == ("carp", "sardine")
    assert record.purchased_sticker_ids == ("reward-golden-star",)


def test_unreadable_file_reads_as_empty_tally(tmp_path: Path) -> None:
    path = tmp_path / "fishing-stats.json"
    path.write_bytes(b"\xff\xfe broken")

    assert FishingStatsStore(path).read() == FishingStatsRecord()


def test_a_refused_update_writes_nothing(tmp_path: Path) -> None:
    store = FishingStatsStore(tmp_path / "fishing-stats.json")
    store.update(lambda record: replace(record, total_gold_earned=10))
    before = store.path.read_bytes()

    def refuse(_record: FishingStatsRecord) -> FishingStatsRecord:
        raise RuntimeError("no")

    with pytest.raises(RuntimeError):
        store.update(refuse)
    assert store.path.read_bytes() == before


def test_willy_shop_catalog_matches_the_badges() -> None:
    assert [(badge.sticker_id, badge.price_gold) for badge in WILLY_SHOP_BADGES] == [
        ("reward-golden-star", 500),
        ("reward-pearl-glaze", 1200),
        ("reward-iridium-sparkle", 2500),
        ("reward-legend-crown", 5000),
    ]
    # The whole shelf is a long-term goal (Tech Pack T9B).
    assert sum(badge.price_gold for badge in WILLY_SHOP_BADGES) == 9200
    assert {badge.sticker_id for badge in WILLY_SHOP_BADGES} == set(REWARD_STICKER_IDS)
    assert shop_badge("reward-legend-crown") is WILLY_SHOP_BADGES[-1]
    assert shop_badge("nope") is None
