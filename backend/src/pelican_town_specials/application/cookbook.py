"""Safe Cookbook list, detail, and tombstone delete use cases."""

from __future__ import annotations

from typing import TYPE_CHECKING
from uuid import UUID

from pelican_town_specials.domain.archive import (
    ArchivedDish,
    CookbookDishDetail,
    CookbookDishSummary,
)
from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.persistence.repositories import ArchiveRepository

from .common import Page

if TYPE_CHECKING:
    from pelican_town_specials.application.drafts import DraftService


class CookbookService:
    def __init__(
        self,
        repository: ArchiveRepository,
        *,
        draft_service: DraftService | None = None,
    ) -> None:
        self._repository = repository
        self._drafts = draft_service

    def list(self) -> Page[CookbookDishSummary]:
        archives = self._repository.list_active()
        # Newest acceptance first: the dish the user just accepted into the
        # cookbook leads the list, so index insertion order never surfaces.
        archives.sort(key=lambda archive: archive.archived_at, reverse=True)
        items = [
            CookbookDishSummary.from_archived_dish(
                archive, original_image_asset_id=self._legacy_original_image(archive)
            )
            for archive in archives
        ]
        return Page(items=items, nextCursor=None, total=len(items))

    def get_detail(self, dish_id: UUID) -> CookbookDishDetail:
        try:
            archive = self._repository.get(dish_id)
        except (FileNotFoundError, OSError) as exc:
            raise self._not_found_error() from exc
        return CookbookDishDetail.from_archived_dish(
            archive, original_image_asset_id=self._legacy_original_image(archive)
        )

    def _legacy_original_image(self, archive: ArchivedDish) -> UUID | None:
        if archive.source is not None or self._drafts is None:
            return None
        source = self._drafts.find_archived_source(archive)
        return source.original_image_asset_id if source is not None else None

    async def delete(self, dish_id: UUID) -> None:
        try:
            self._repository.delete(dish_id)
        except (FileNotFoundError, OSError) as exc:
            raise self._not_found_error() from exc
        # Cascade: a tombstoned dish must not leave its source drafts lingering
        # on the homepage. Reuses DraftService's shared-asset protection and its
        # generation reclaim (Task 19.4).
        if self._drafts is not None:
            await self._drafts.delete_archived_by_dish(dish_id)

    @staticmethod
    def _not_found_error() -> AppError:
        return AppError(
            code="PTS_COOKBOOK_NOT_FOUND",
            message="收集品不存在或已删除。",
            http_status=404,
            details={},
            retryable=False,
        )
