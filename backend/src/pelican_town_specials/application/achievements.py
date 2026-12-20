"""Exploration achievements: ledger, unlock hooks and the achievement wall (Tech Pack T7C).

Business services call :meth:`AchievementService.record` after an action has
succeeded. Recording is fire-and-forget and fail-open: an unreadable ledger, a
failed write or a broken probe is logged and swallowed, so importing, saving,
archiving, exporting or fishing can never fail or stall because of it.

Players who upgrade with history (fish already caught, badges bought, a full
cookbook...) get those milestones back silently the first time the wall is
read in a process. The frontend takes that first read as its baseline, so the
backfill never floods the screen with toasts.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterable
from datetime import datetime
from threading import Lock

from pydantic import Field

from pelican_town_specials.domain.achievements import (
    ACHIEVEMENTS,
    BASE_ACHIEVEMENT_IDS,
    FIRST_BLUEPRINT_DISH,
    FIRST_FISH_CAUGHT,
    FIRST_GUS_DISH,
    FIRST_IMPORT_MENU,
    FIRST_MENU_CREATED,
    FIRST_MOD_EXPORT,
    FIRST_SHOP_BADGE,
    FIVE_DISHES_COLLECTED,
    PELICAN_TOWN_THANK_YOU,
    AchievementSpec,
    achievement,
    achievement_sticker,
    collection_milestone_reached,
)
from pelican_town_specials.domain.common import DraftMode, StrictModel, utc_now
from pelican_town_specials.domain.export import ExportStatus
from pelican_town_specials.observability.logging import log_event
from pelican_town_specials.persistence.achievements import (
    AchievementsRecord,
    AchievementsStore,
    format_unlocked_at,
    parse_unlocked_at,
)
from pelican_town_specials.persistence.fishing_stats import FishingStatsStore
from pelican_town_specials.persistence.menu_repository import MenuRepository
from pelican_town_specials.persistence.repositories import (
    ArchiveRepository,
    ExportRepository,
)

_STICKER_SPRITE_URL = "/api/v1/pixel-studio/sprites/stickers/{sticker_id}"

CollectionCounts = Callable[[], tuple[int, int]]
ExistingStateProbe = Callable[[], Iterable[str]]


class AchievementView(StrictModel):
    id: str
    title_zh: str = Field(alias="titleZh")
    title_en: str = Field(alias="titleEn")
    hint_zh: str = Field(alias="hintZh")
    hint_en: str = Field(alias="hintEn")
    unlocked: bool
    unlocked_at: datetime | None = Field(alias="unlockedAt")
    reward_bonus_trial_quota: int = Field(default=0, alias="rewardBonusTrialQuota")
    reward_sticker_id: str | None = Field(alias="rewardStickerId")
    reward_sticker_label_zh: str | None = Field(alias="rewardStickerLabelZh")
    reward_sticker_label_en: str | None = Field(alias="rewardStickerLabelEn")
    reward_sticker_sprite_url: str | None = Field(alias="rewardStickerSpriteUrl")


# The snapshot ``unlock`` returns for a first-time unlock.
AchievementUnlockView = AchievementView


class AchievementsView(StrictModel):
    unlocked_count: int = Field(alias="unlockedCount", ge=0)
    total_count: int = Field(alias="totalCount", ge=1)
    achievements: list[AchievementView]


class AchievementService:
    def __init__(
        self,
        store: AchievementsStore,
        *,
        collection_counts: CollectionCounts | None = None,
        existing_state: ExistingStateProbe | None = None,
        all_shop_badges_owned: Callable[[], bool] | None = None,
        on_grand_finale_unlocked: Callable[[], None] | None = None,
        clock: Callable[[], datetime] = utc_now,
    ) -> None:
        self._store = store
        self._collection_counts = collection_counts
        self._existing_state = existing_state
        self._all_shop_badges_owned = all_shop_badges_owned
        self._on_grand_finale_unlocked = on_grand_finale_unlocked
        self._finale_lock = Lock()
        self._bonus_confirmed = False
        self._clock = clock
        self._sync_lock = Lock()
        self._synced = False

    # --- reads -------------------------------------------------------------

    def list_achievements(self) -> AchievementsView:
        self.sync_from_existing_state()
        record = self._store.read()
        views = [_view(spec, record.unlocked.get(spec.achievement_id)) for spec in ACHIEVEMENTS]
        return AchievementsView(
            unlockedCount=sum(1 for view in views if view.unlocked),
            totalCount=len(views),
            achievements=views,
        )

    def unlocked_sticker_ids(self) -> frozenset[str]:
        """Reward stickers of every unlocked achievement (for Blueprint Studio)."""
        try:
            record = self._store.read()
        except Exception:  # noqa: BLE001 - stickers must never break the manifest
            _log_failure("unlocked_stickers")
            return frozenset()
        return frozenset(
            spec.reward_sticker_id
            for spec in ACHIEVEMENTS
            if spec.reward_sticker_id is not None and spec.achievement_id in record.unlocked
        )

    # --- writes ------------------------------------------------------------

    def unlock(self, achievement_id: str) -> AchievementUnlockView | None:
        """Unlock once; ``None`` when it was already unlocked (timestamp kept)."""
        if achievement_id == PELICAN_TOWN_THANK_YOU:
            self.check_grand_finale()
            return None
        unlocked = self._unlock(achievement_id)
        if unlocked:
            self.check_grand_finale()
        return unlocked

    def check_grand_finale(self) -> None:
        """Retry delivery after interruption. The trial ledger owns the durable grant ID."""
        try:
            with self._finale_lock:
                if self._bonus_confirmed:
                    return
                earned = self._store.read().unlocked
                if PELICAN_TOWN_THANK_YOU not in earned:
                    if not all(key in earned for key in BASE_ACHIEVEMENT_IDS):
                        return
                    if not self._all_shop_badges_owned or not self._all_shop_badges_owned():
                        return
                    self._unlock(PELICAN_TOWN_THANK_YOU)
                if self._on_grand_finale_unlocked:
                    self._on_grand_finale_unlocked()
                self._bonus_confirmed = True
        except Exception:  # noqa: BLE001 - rewards must not fail the earning action
            _log_failure("grand_finale")

    def _unlock(self, achievement_id: str) -> AchievementUnlockView | None:
        spec = achievement(achievement_id)
        if spec is None:
            raise ValueError(f"unknown achievement: {achievement_id}")
        stamp = format_unlocked_at(self._clock())

        def add(record: AchievementsRecord) -> AchievementsRecord:
            if achievement_id in record.unlocked:
                return record
            return AchievementsRecord(unlocked={**record.unlocked, achievement_id: stamp})

        before, after = self._store.update(add)
        if achievement_id in before.unlocked:
            return None
        return _view(spec, after.unlocked.get(achievement_id))

    def record(self, *achievement_ids: str) -> None:
        """Fire-and-forget hook for business services; never raises."""
        for achievement_id in achievement_ids:
            try:
                self.unlock(achievement_id)
            except Exception:  # noqa: BLE001 - achievements must fail open
                _log_failure("unlock")

    def check_collection(self) -> None:
        """Unlock ``five_dishes_collected`` once the cookbook is big enough."""
        if self._collection_counts is None:
            return
        try:
            if FIVE_DISHES_COLLECTED in self._store.read().unlocked:
                return
            total, own = self._collection_counts()
            if collection_milestone_reached(total, own):
                self.unlock(FIVE_DISHES_COLLECTED)
        except Exception:  # noqa: BLE001 - achievements must fail open
            _log_failure("check_collection")

    def sync_from_existing_state(self) -> tuple[str, ...]:
        """Quietly backfill milestones earned before T7C; once per process."""
        with self._sync_lock:
            if self._synced:
                return ()
            self._synced = True
        earned: list[str] = []
        if self._existing_state is not None:
            try:
                earned.extend(self._existing_state())
            except Exception:  # noqa: BLE001 - backfill must fail open
                _log_failure("backfill")
        newly: list[str] = []
        for achievement_id in dict.fromkeys(earned):
            if achievement(achievement_id) is None:
                continue
            try:
                if self.unlock(achievement_id) is not None:
                    newly.append(achievement_id)
            except Exception:  # noqa: BLE001 - backfill must fail open
                _log_failure("backfill")
        self.check_collection()
        self.check_grand_finale()
        return tuple(newly)


def cookbook_counts(archives: ArchiveRepository) -> CollectionCounts:
    """``(all active dishes, dishes the player made or imported)``."""

    def counts() -> tuple[int, int]:
        dishes = archives.list_active()
        return len(dishes), sum(1 for dish in dishes if dish.origin != "SEEDED")

    return counts


def existing_state_probe(
    *,
    archives: ArchiveRepository,
    menus: MenuRepository,
    exports: ExportRepository,
    fishing: FishingStatsStore,
) -> ExistingStateProbe:
    """Milestones the workspace already shows; each source fails open on its own."""

    def probe() -> list[str]:
        earned: list[str] = []
        try:
            for dish in archives.list_active():
                if dish.origin != "LOCAL":
                    continue
                if dish.internal_provenance.mode is DraftMode.ASK_GUS:
                    earned.append(FIRST_GUS_DISH)
                elif dish.internal_provenance.mode is DraftMode.BLUEPRINT:
                    earned.append(FIRST_BLUEPRINT_DISH)
        except Exception:  # noqa: BLE001
            _log_failure("backfill_archives")
        try:
            origins = {menu.origin for menu in menus.list()}
            if "LOCAL" in origins:
                earned.append(FIRST_MENU_CREATED)
            if "IMPORTED" in origins:
                earned.append(FIRST_IMPORT_MENU)
        except Exception:  # noqa: BLE001
            _log_failure("backfill_menus")
        try:
            if any(record.status is ExportStatus.SUCCEEDED for record in exports.list()):
                earned.append(FIRST_MOD_EXPORT)
        except Exception:  # noqa: BLE001
            _log_failure("backfill_exports")
        try:
            stats = fishing.read()
            if stats.total_fish_caught > 0:
                earned.append(FIRST_FISH_CAUGHT)
            if stats.purchased_sticker_ids:
                earned.append(FIRST_SHOP_BADGE)
        except Exception:  # noqa: BLE001
            _log_failure("backfill_fishing")
        return earned

    return probe


def _view(spec: AchievementSpec, unlocked_at: str | None) -> AchievementView:
    sticker = achievement_sticker(spec.reward_sticker_id) if spec.reward_sticker_id else None
    moment = None
    if unlocked_at is not None:
        try:
            moment = parse_unlocked_at(unlocked_at)
        except ValueError:
            moment = None
    return AchievementView(
        id=spec.achievement_id,
        titleZh=spec.title_zh,
        titleEn=spec.title_en,
        hintZh=spec.hint_zh,
        hintEn=spec.hint_en,
        unlocked=unlocked_at is not None,
        unlockedAt=moment,
        rewardBonusTrialQuota=spec.reward_bonus_trial_quota,
        rewardStickerId=sticker.sticker_id if sticker else None,
        rewardStickerLabelZh=sticker.label_zh if sticker else None,
        rewardStickerLabelEn=sticker.label_en if sticker else None,
        rewardStickerSpriteUrl=(
            _STICKER_SPRITE_URL.format(sticker_id=sticker.sticker_id) if sticker else None
        ),
    )


def _log_failure(operation: str) -> None:
    log_event(
        logging.WARNING,
        error_code="PTS_ACHIEVEMENT_RECORD_FAILED",
        usage={"operation": operation, "reason": "UNEXPECTED_FAILURE"},
    )
