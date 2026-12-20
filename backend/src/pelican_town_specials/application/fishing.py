"""Ask Gus waiting-room fishing tally, fish codex and Willy's shop (Tech Pack T3B / T4C).

Every catch lights up the fish codex and adds gold to the wallet. Dish badges
are bought with that gold in Willy's shop; a purchase is one atomic update of
the tally file, so a refused purchase never spends anything. Badges unlocked
by rare catches before T4C stay owned.
"""

from __future__ import annotations

from dataclasses import replace

from pydantic import Field

from pelican_town_specials.domain.achievements import (
    FIRST_FISH_CAUGHT,
    FIRST_SHOP_BADGE,
    AchievementRecorder,
    NoopAchievementRecorder,
)
from pelican_town_specials.domain.common import StrictModel
from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.domain.fishing import (
    FISH_SPECIES_IDS,
    MAX_CATCH_GOLD,
    MIN_CATCH_GOLD,
    REWARD_STICKER_IDS,
    WILLY_SHOP_BADGES,
    FishSpeciesId,
    WillyShopBadgeSpec,
    shop_badge,
)
from pelican_town_specials.persistence.fishing_stats import (
    FISHING_STATS_SCHEMA_VERSION,
    FishingStatsRecord,
    FishingStatsStore,
)

_STICKER_SPRITE_URL = "/api/v1/pixel-studio/sprites/stickers/{sticker_id}"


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
    # Tech Pack T4C (additions only).
    gold_spent: int = Field(alias="goldSpent", ge=0)
    gold_balance: int = Field(alias="goldBalance", ge=0)
    species_catch_counts: dict[FishSpeciesId, int] = Field(alias="speciesCatchCounts")
    purchased_sticker_ids: list[str] = Field(alias="purchasedStickerIds")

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
                "goldSpent": record.gold_spent,
                "goldBalance": record.gold_balance,
                "speciesCatchCounts": _counts(record),
                "purchasedStickerIds": list(record.purchased_sticker_ids),
            }
        )


class FishCatchResultView(StrictModel):
    stats: FishingStatsView
    # Kept for compatibility; catches no longer unlock badges (always empty).
    newly_unlocked_sticker_ids: list[str] = Field(alias="newlyUnlockedStickerIds")


class WillyShopItemView(StrictModel):
    sticker_id: str = Field(alias="stickerId")
    label_zh: str = Field(alias="labelZh")
    label_en: str = Field(alias="labelEn")
    description_zh: str = Field(alias="descriptionZh")
    description_en: str = Field(alias="descriptionEn")
    sprite_url: str = Field(alias="spriteUrl")
    price_gold: int = Field(alias="priceGold", ge=1)
    owned: bool
    can_afford: bool = Field(alias="canAfford")


class WillyShopView(StrictModel):
    gold_balance: int = Field(alias="goldBalance", ge=0)
    total_gold_earned: int = Field(alias="totalGoldEarned", ge=0)
    gold_spent: int = Field(alias="goldSpent", ge=0)
    total_fish_caught: int = Field(alias="totalFishCaught", ge=0)
    caught_species_ids: list[FishSpeciesId] = Field(alias="caughtSpeciesIds")
    species_catch_counts: dict[FishSpeciesId, int] = Field(alias="speciesCatchCounts")
    items: list[WillyShopItemView]


class WillyShopPurchaseRequest(StrictModel):
    sticker_id: str = Field(alias="stickerId", min_length=1, max_length=64)


class WillyShopPurchaseView(StrictModel):
    purchased_sticker_id: str = Field(alias="purchasedStickerId")
    shop: WillyShopView
    stats: FishingStatsView


class FishingService:
    def __init__(
        self, store: FishingStatsStore, *, achievements: AchievementRecorder | None = None
    ) -> None:
        self._store = store
        self._achievements = (
            achievements if achievements is not None else NoopAchievementRecorder()
        )

    @property
    def store(self) -> FishingStatsStore:
        return self._store

    def stats(self) -> FishingStatsView:
        return FishingStatsView.from_record(self._store.read())

    def unlocked_sticker_ids(self) -> frozenset[str]:
        """Every badge the player owns (legacy unlocks and purchases)."""
        return frozenset(self._store.read().owned_sticker_ids)

    def record_catch(self, catch: FishCatchRequest) -> FishCatchResultView:
        _before, after = self._store.update(lambda record: _with_catch(record, catch))
        self._achievements.record(FIRST_FISH_CAUGHT)
        return FishCatchResultView(stats=FishingStatsView.from_record(after), newlyUnlockedStickerIds=[])

    def shop(self) -> WillyShopView:
        return _shop_view(self._store.read())

    def purchase(self, request: WillyShopPurchaseRequest) -> WillyShopPurchaseView:
        badge = shop_badge(request.sticker_id)
        if badge is None:
            raise _badge_not_found(request.sticker_id)

        def buy(record: FishingStatsRecord) -> FishingStatsRecord:
            # Checked under the store lock, so two clicks can never double-spend.
            if badge.sticker_id in record.owned_sticker_ids:
                raise _already_owned(badge)
            if record.gold_balance < badge.price_gold:
                raise _insufficient_gold(badge, record.gold_balance)
            return replace(
                record,
                gold_spent=record.gold_spent + badge.price_gold,
                purchased_sticker_ids=_ordered({*record.purchased_sticker_ids, badge.sticker_id}),
                unlocked_sticker_ids=_ordered({*record.unlocked_sticker_ids, badge.sticker_id}),
            )

        _before, after = self._store.update(buy)
        self._achievements.record(FIRST_SHOP_BADGE)
        self._achievements.check_grand_finale()
        return WillyShopPurchaseView(
            purchasedStickerId=badge.sticker_id,
            shop=_shop_view(after),
            stats=FishingStatsView.from_record(after),
        )


def _ordered(sticker_ids: set[str]) -> tuple[str, ...]:
    return tuple(item for item in REWARD_STICKER_IDS if item in sticker_ids)


def _counts(record: FishingStatsRecord) -> dict[str, int]:
    return {
        species: record.species_catch_counts[species]
        for species in FISH_SPECIES_IDS
        if record.species_catch_counts.get(species, 0) > 0
    }


def _with_catch(record: FishingStatsRecord, catch: FishCatchRequest) -> FishingStatsRecord:
    caught = set(record.caught_species_ids) | {catch.species_id}
    best_gold, best_species = record.best_catch_gold, record.best_catch_species_id
    if catch.gold_earned > best_gold:
        best_gold, best_species = catch.gold_earned, catch.species_id
    counts = dict(record.species_catch_counts)
    counts[catch.species_id] = counts.get(catch.species_id, 0) + 1
    return replace(
        record,
        total_fish_caught=record.total_fish_caught + 1,
        total_gold_earned=record.total_gold_earned + catch.gold_earned,
        best_catch_gold=best_gold,
        best_catch_species_id=best_species,
        caught_species_ids=tuple(item for item in FISH_SPECIES_IDS if item in caught),
        species_catch_counts=counts,
    )


def _shop_view(record: FishingStatsRecord) -> WillyShopView:
    owned = set(record.owned_sticker_ids)
    return WillyShopView.model_validate(
        {
            "goldBalance": record.gold_balance,
            "totalGoldEarned": record.total_gold_earned,
            "goldSpent": record.gold_spent,
            "totalFishCaught": record.total_fish_caught,
            "caughtSpeciesIds": list(record.caught_species_ids),
            "speciesCatchCounts": _counts(record),
            "items": [_item(badge, badge.sticker_id in owned, record.gold_balance) for badge in WILLY_SHOP_BADGES],
        }
    )


def _item(badge: WillyShopBadgeSpec, owned: bool, balance: int) -> dict[str, object]:
    return {
        "stickerId": badge.sticker_id,
        "labelZh": badge.label_zh,
        "labelEn": badge.label_en,
        "descriptionZh": badge.description_zh,
        "descriptionEn": badge.description_en,
        "spriteUrl": _STICKER_SPRITE_URL.format(sticker_id=badge.sticker_id),
        "priceGold": badge.price_gold,
        "owned": owned,
        "canAfford": not owned and balance >= badge.price_gold,
    }


def _badge_not_found(sticker_id: str) -> AppError:
    return AppError(
        code="PTS_FISHING_BADGE_NOT_FOUND",
        message="威利的商店里没有这枚徽章。",
        http_status=404,
        details={"stickerId": sticker_id[:64]},
        retryable=False,
    )


def _already_owned(badge: WillyShopBadgeSpec) -> AppError:
    return AppError(
        code="PTS_FISHING_BADGE_ALREADY_OWNED",
        message="你已经拥有这枚徽章了。",
        http_status=409,
        details={"stickerId": badge.sticker_id},
        retryable=False,
    )


def _insufficient_gold(badge: WillyShopBadgeSpec, balance: int) -> AppError:
    return AppError(
        code="PTS_FISHING_INSUFFICIENT_GOLD",
        message="钓鱼金币不够，再去河边钓几条吧。",
        http_status=409,
        details={"stickerId": badge.sticker_id, "priceGold": badge.price_gold, "goldBalance": balance},
        retryable=False,
    )
