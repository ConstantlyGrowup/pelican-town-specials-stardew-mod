"""Exploration achievement wall endpoint (Tech Pack T7C)."""

from __future__ import annotations

from typing import cast

from fastapi import APIRouter, Request

from pelican_town_specials.application.achievements import (
    AchievementService,
    AchievementsView,
)

router = APIRouter()


@router.get(
    "/achievements",
    response_model=AchievementsView,
    response_model_by_alias=True,
)
def get_achievements(request: Request) -> AchievementsView:
    return cast(AchievementService, request.app.state.achievement_service).list_achievements()
