"""Ask Gus waiting-room fishing tally endpoints (Tech Pack T3B)."""

from __future__ import annotations

from typing import cast

from fastapi import APIRouter, Request

from pelican_town_specials.application.fishing import (
    FishCatchRequest,
    FishCatchResultView,
    FishingService,
    FishingStatsView,
)

router = APIRouter(prefix="/fishing")


@router.get(
    "/stats",
    response_model=FishingStatsView,
    response_model_by_alias=True,
)
def get_fishing_stats(request: Request) -> FishingStatsView:
    return _service(request).stats()


@router.post(
    "/catches",
    response_model=FishCatchResultView,
    response_model_by_alias=True,
)
def record_fishing_catch(body: FishCatchRequest, request: Request) -> FishCatchResultView:
    return _service(request).record_catch(body)


def _service(request: Request) -> FishingService:
    return cast(FishingService, request.app.state.fishing_service)
