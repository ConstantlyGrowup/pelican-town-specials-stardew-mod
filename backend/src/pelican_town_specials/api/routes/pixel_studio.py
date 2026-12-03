"""Read-only pixel-studio sprite library endpoints (Blueprint 2.0)."""

from __future__ import annotations

from typing import cast

from fastapi import APIRouter, Request, Response

from pelican_town_specials.application.pixel_studio import (
    PixelStudioManifestView,
    PixelStudioService,
)

router = APIRouter(prefix="/pixel-studio")


@router.get(
    "/manifest",
    response_model=PixelStudioManifestView,
    response_model_by_alias=True,
)
def get_manifest(request: Request) -> PixelStudioManifestView:
    return _service(request).manifest()


@router.get(
    "/sprites/{category}/{item_id}",
    response_class=Response,
    responses={200: {"content": {"image/png": {}}}},
)
def get_sprite(category: str, item_id: str, request: Request) -> Response:
    data = _service(request).sprite(category, item_id)
    return Response(
        content=data,
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=3600"},
    )


def _service(request: Request) -> PixelStudioService:
    return cast(PixelStudioService, request.app.state.pixel_studio_service)
