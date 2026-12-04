"""Menu Studio endpoints (Tech Pack T4): templates, menus, .ptsmenu sharing, mod export."""

from __future__ import annotations

from typing import Annotated, cast
from uuid import UUID

from fastapi import APIRouter, File, Header, Request, Response, UploadFile

from pelican_town_specials.application.menus import (
    MAX_PACKAGE_BYTES,
    CreateMenuRequest,
    MenuDetailView,
    MenuExportModRequest,
    MenuListView,
    MenuService,
    MenuTemplatesView,
    UpdateMenuRequest,
)
from pelican_town_specials.domain.export import ExportRecordView

router = APIRouter()


@router.get(
    "/menu-templates",
    response_model=MenuTemplatesView,
    response_model_by_alias=True,
)
def list_menu_templates(request: Request) -> MenuTemplatesView:
    return _service(request).templates()


@router.get(
    "/menu-templates/{template_id}/{asset_kind}",
    response_class=Response,
    responses={200: {"content": {"image/png": {}}}},
)
def get_menu_template_asset(template_id: str, asset_kind: str, request: Request) -> Response:
    data = _service(request).template_asset(template_id, asset_kind)
    return Response(
        content=data,
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.get("/menus", response_model=MenuListView, response_model_by_alias=True)
def list_menus(request: Request) -> MenuListView:
    return _service(request).list_menus()


@router.post(
    "/menus",
    status_code=201,
    response_model=MenuDetailView,
    response_model_by_alias=True,
)
def create_menu(body: CreateMenuRequest, request: Request) -> MenuDetailView:
    return _service(request).create_menu(body)


@router.post(
    "/menus/import-package",
    status_code=201,
    response_model=MenuDetailView,
    response_model_by_alias=True,
)
def import_menu_package(
    request: Request,
    file: Annotated[UploadFile, File(description="A .ptsmenu menu package")],
) -> MenuDetailView:
    data = file.file.read(MAX_PACKAGE_BYTES + 1)
    return _service(request).import_package(data)


@router.get("/menus/{menu_id}", response_model=MenuDetailView, response_model_by_alias=True)
def get_menu(menu_id: UUID, request: Request) -> MenuDetailView:
    return _service(request).get_menu(menu_id)


@router.put("/menus/{menu_id}", response_model=MenuDetailView, response_model_by_alias=True)
def update_menu(menu_id: UUID, body: UpdateMenuRequest, request: Request) -> MenuDetailView:
    return _service(request).update_menu(menu_id, body)


@router.delete("/menus/{menu_id}", status_code=204)
def delete_menu(menu_id: UUID, request: Request) -> Response:
    _service(request).delete_menu(menu_id)
    return Response(status_code=204)


@router.get(
    "/menus/{menu_id}/export-package",
    response_class=Response,
    responses={200: {"content": {"application/octet-stream": {}}}},
)
def export_menu_package(menu_id: UUID, request: Request) -> Response:
    package = _service(request).export_package(menu_id)
    return Response(
        content=package.data,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{package.filename}"'},
    )


@router.post(
    "/menus/{menu_id}/export-mod",
    status_code=201,
    response_model=ExportRecordView,
    response_model_by_alias=True,
)
def export_menu_mod(
    menu_id: UUID,
    request: Request,
    body: MenuExportModRequest | None = None,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> ExportRecordView:
    record = _service(request).export_mod(
        menu_id,
        body or MenuExportModRequest(),
        idempotency_key=idempotency_key or "",
    )
    return ExportRecordView.from_record(record)


def _service(request: Request) -> MenuService:
    return cast(MenuService, request.app.state.menu_service)
