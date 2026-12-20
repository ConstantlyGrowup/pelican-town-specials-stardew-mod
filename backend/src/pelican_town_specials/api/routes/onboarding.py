"""Onboarding endpoints (Tech Pack T5B): 0-Token sample drafts and sample restore."""

from __future__ import annotations

from typing import Annotated, cast

from fastapi import APIRouter, Query, Request, Response

from pelican_town_specials.application.drafts import DraftView
from pelican_town_specials.application.onboarding import (
    CreateSampleDraftRequest,
    OnboardingService,
    PrecachedSamplesView,
    RestoreSamplesRequest,
    RestoreSamplesView,
)
from pelican_town_specials.domain.common import Language

router = APIRouter(prefix="/onboarding")


@router.get(
    "/precached-samples",
    response_model=PrecachedSamplesView,
    response_model_by_alias=True,
)
def list_precached_samples(
    request: Request,
    language: Annotated[Language, Query()] = Language.ZH_CN,
) -> PrecachedSamplesView:
    return _service(request).list_samples(language)


@router.get(
    "/precached-samples/{sample_id}/photo",
    response_class=Response,
    responses={200: {"content": {"image/png": {}}}},
)
def get_precached_sample_photo(sample_id: str, request: Request) -> Response:
    return Response(
        content=_service(request).sample_photo(sample_id),
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.post(
    "/precached-samples/{sample_id}/create-draft",
    status_code=201,
    response_model=DraftView,
    response_model_by_alias=True,
)
def create_precached_sample_draft(
    sample_id: str, body: CreateSampleDraftRequest, request: Request
) -> DraftView:
    return _service(request).create_sample_draft(sample_id, body)


@router.post(
    "/restore-samples",
    response_model=RestoreSamplesView,
    response_model_by_alias=True,
)
def restore_samples(request: Request, body: RestoreSamplesRequest | None = None) -> RestoreSamplesView:
    return _service(request).restore_samples(body or RestoreSamplesRequest())


def _service(request: Request) -> OnboardingService:
    return cast(OnboardingService, request.app.state.onboarding_service)
