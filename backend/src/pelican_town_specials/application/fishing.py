"""Ask Gus waiting-room fishing tally and reward-sticker unlocks (Tech Pack T3B)."""

from __future__ import annotations

from dataclasses import replace

from pydantic import Field

from pelican_town_specials.domain.common import StrictModel
from pelican_town_specials.domain.fishing import (
    FISH_SPECIES_IDS,
    MAX_CATCH_GOLD,
    MIN_CATCH_GOLD,
    REWARD_STICKER_IDS,
    FishSpeciesId,
    earned_reward_stickers,
)
from pelican_town_specials.persistence.fishing_stats import (
    FISHING_STATS_SCHEMA_VERSION,
    FishingStatsRecord,
    FishingStatsStore,
)


class FishCatchRequest(StrictModel):
    species_id: FishSpeciesId = Field(alias="speciesId")
    gold_earned: int = Field(alias="goldEarned", ge=MIN_CATCH_GOLD, le=MAX_CATCH_GOLD)
    perfect: bool


class FishingStatsView(StrictModel):
    schema_version: int = Field(alias="schemaVersion")
    total_fish_caught: int = Field(alias="totalFishCaught", ge=0)
    total_gold_earned: int = Field(alias="totalGoldEarned", ge=0)
    best_catch_gold: int = Field(alias="bestCatchGold", ge=0)
    best_catch_species_id: FishSpeciesId | None = Field(alias="bestCatchSpeciesId")
    caught_species_ids: list[FishSpeciesId] = Field(alias="caughtSpeciesIds")
    unlocked_sticker_ids: list[str] = Field(alias="unlockedStickerIds")

    @classmethod
    def from_record(cls, record: FishingStatsRecord) -> FishingStatsView:
        return cls.model_validate(
            {
                "schemaVersion": FISHING_STATS_SCHEMA_VERSION,
                "totalFishCaught": record.total_fish_caught,
                "totalGoldEarned": record.total_gold_earned,
                "bestCatchGold": record.best_catch_gold,
                "bestCatchSpeciesId": record.best_catch_species_id,
                "caughtSpeciesIds": list(record.caught_species_ids),
                "unlockedStickerIds": list(record.unlocked_sticker_ids),
            }
        )


class FishCatchResultView(StrictModel):
    stats: FishingStatsView
    newly_unlocked_sticker_ids: list[str] = Field(alias="newlyUnlockedStickerIds")


class FishingService:
    def __init__(self, store: FishingStatsStore) -> None:
        self._store = store

    def stats(self) -> FishingStatsView:
        return FishingStatsView.from_record(self._store.read())

    def unlocked_sticker_ids(self) -> frozenset[str]:
        return frozenset(self._store.read().unlocked_sticker_ids)

    def record_catch(self, catch: FishCatchRequest) -> FishCatchResultView:
        before, after = self._store.update(lambda record: _with_catch(record, catch))
        already = set(before.unlocked_sticker_ids)
        return FishCatchResultView(
            stats=FishingStatsView.from_record(after),
            newlyUnlockedStickerIds=[
                sticker_id
                for sticker_id in after.unlocked_sticker_ids
                if sticker_id not in already
            ],
        )


def _with_catch(record: FishingStatsRecord, catch: FishCatchRequest) -> FishingStatsRecord:
    caught = set(record.caught_species_ids) | {catch.species_id}
    total = record.total_fish_caught + 1
    best_gold, best_species = record.best_catch_gold, record.best_catch_species_id
    if catch.gold_earned > best_gold:
        best_gold, best_species = catch.gold_earned, catch.species_id
    # Stickers stay unlocked once earned, even if the rules ever tighten.
    unlocked = set(record.unlocked_sticker_ids) | set(earned_reward_stickers(caught, total))
    return replace(
        record,
        total_fish_caught=total,
        total_gold_earned=record.total_gold_earned + catch.gold_earned,
        best_catch_gold=best_gold,
        best_catch_species_id=best_species,
        caught_species_ids=tuple(item for item in FISH_SPECIES_IDS if item in caught),
        unlocked_sticker_ids=tuple(item for item in REWARD_STICKER_IDS if item in unlocked),
    )
