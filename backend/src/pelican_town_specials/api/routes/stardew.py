"""Local discovery and explicitly requested game-directory changes."""

from typing import Annotated

from fastapi import APIRouter, File, Request, Response, UploadFile

from pelican_town_specials.api.dependencies import stardew_install_service
from pelican_town_specials.application.stardew_install import (
    InstallPathRequest,
    StardewEnvironmentView,
)
from pelican_town_specials.application.stardew_paths import SHORTCUT_LIMIT

router = APIRouter(prefix="/stardew")


@router.get("/environment")
def inspect_environment(request: Request) -> StardewEnvironmentView:
    return stardew_install_service(request).inspect_environment()


@router.put("/install-path")
def set_install_path(request: Request, body: InstallPathRequest) -> StardewEnvironmentView:
    return stardew_install_service(request).set_install_path(body.path)


@router.post("/resolve-shortcut")
def resolve_shortcut(
    request: Request, file: Annotated[UploadFile, File(description="Stardew Valley .lnk or .url, up to 1 MiB")]
) -> StardewEnvironmentView:
    return stardew_install_service(request).resolve_shortcut(
        file.filename or "", file.file.read(SHORTCUT_LIMIT + 1)
    )


@router.post("/open-mods-folder", status_code=204)
def open_mods_folder(request: Request) -> Response:
    stardew_install_service(request).open_mods_folder()
    return Response(status_code=204)


@router.post("/launch-game", status_code=204)
def launch_game(request: Request) -> Response:
    stardew_install_service(request).launch_game()
    return Response(status_code=204)
