"""Tech Pack T4D: pixel-icon-only blueprint dishes (no photo, 0 Token) end to end."""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
import respx
from backend.tests.api.test_blueprint_studio import (
    Studio,
    _archive,
    _local_visuals,
    _patch,
    _png,
    open_studio,
)
from backend.tests.api.test_menus import Shop, _open_shop
from pydantic import ValidationError

from pelican_town_specials.domain.archive import ArchiveSource
from pelican_town_specials.domain.assets import SourceInput
from pelican_town_specials.domain.common import DraftMode, Language


@pytest.fixture
def studio(tmp_path: Path) -> Studio:
    """A key-less, trial-less app, as in the blueprint studio tests."""
    return open_studio(tmp_path)


def _create(studio: Studio, mode: str, source: dict[str, Any]) -> Any:
    return studio.client.post(
        "/api/v1/drafts",
        headers=studio.mutation,
        json={"mode": mode, "language": "zh-CN", "source": source},
    )


def _pixel_only_dish(studio: Studio) -> tuple[dict[str, Any], str]:
    created = _create(studio, "BLUEPRINT", {"originalImageAssetId": None, "contextText": None})
    assert created.status_code == 201, created.text
    draft = created.json()
    assert draft["source"]["originalImageAssetId"] is None
    patched = _patch(studio, draft)
    assert patched.status_code == 200, patched.text
    applied = _local_visuals(studio, patched.json())
    assert applied.status_code == 200, applied.text
    body = applied.json()
    archived = _archive(studio, body["draftId"], f"pixel-only-{uuid4()}")
    assert archived.status_code == 201, archived.text
    return body, archived.json()["dishId"]


def _as_shop(studio: Studio) -> Shop:
    return Shop(
        client=studio.client,
        workspace=studio.workspace,
        assets=None,  # type: ignore[arg-type] - not used by these calls
        archives=None,  # type: ignore[arg-type]
        headers=studio.headers,
        mutation=studio.mutation,
    )


def test_pixel_only_blueprint_runs_through_cookbook_menu_ptsmenu_and_mod(
    studio: Studio, tmp_path: Path
) -> None:
    shop = _as_shop(studio)
    with respx.mock(assert_all_called=False) as outbound:
        # Either spelling (explicit null or omitted) creates a blueprint without a photo.
        omitted = _create(studio, "BLUEPRINT", {})
        assert omitted.status_code == 201, omitted.text
        assert omitted.json()["source"]["originalImageAssetId"] is None

        draft, dish_id = _pixel_only_dish(studio)
        visuals = draft["visuals"]
        assert draft["status"] == "REVIEWABLE"
        assert visuals["previewAssetId"] is None
        assert visuals["icon16AssetId"] is not None
        # Only the 16x16 icon is stored (no photo, no preview).
        assert len(list(studio.workspace.assets_dir.rglob("*.png"))) == 1

        # Home draft list falls back to the pixel icon.
        listed = shop.get("/api/v1/drafts")["items"]
        summary = next(item for item in listed if item["draftId"] == draft["draftId"])
        assert summary["originalImageAssetId"] is None
        assert summary["icon16AssetId"] == visuals["icon16AssetId"]

        # Cookbook list and detail show a one-picture dish.
        cookbook = shop.get("/api/v1/cookbook")["items"]
        entry = next(item for item in cookbook if item["dishId"] == dish_id)
        assert entry["originalImageAssetId"] is None
        assert entry["previewAssetId"] is None
        assert entry["icon16AssetId"] == visuals["icon16AssetId"]
        detail = shop.get(f"/api/v1/cookbook/{dish_id}")
        assert detail["originalImageAssetId"] is None
        assert detail["visuals"]["icon16AssetId"] == visuals["icon16AssetId"]

        # Menu: defaults to the pixel icon and may switch to "no picture".
        menu = shop.post("/api/v1/menus", {"title": "像素菜单", "dishIds": [dish_id]})
        assert [item["displayMode"] for item in menu["items"]] == ["PIXEL_ICON"]
        block = menu["items"][0]
        for wanted, expected in (("PREVIEW", "PIXEL_ICON"), ("ORIGINAL", "PIXEL_ICON"), ("NONE", "NONE")):
            saved = shop.put(
                f"/api/v1/menus/{menu['menuId']}",
                {
                    "menuSlug": "pixel-menu",
                    "title": "像素菜单",
                    "templateId": menu["templateId"],
                    "layoutPreset": menu["layoutPreset"],
                    "items": [{"blockId": block["blockId"], "dishId": dish_id, "displayMode": wanted}],
                },
            )
            assert saved["items"][0]["displayMode"] == expected, wanted
        shop.put(
            f"/api/v1/menus/{menu['menuId']}",
            {
                "menuSlug": "pixel-menu",
                "title": "像素菜单",
                "templateId": menu["templateId"],
                "layoutPreset": menu["layoutPreset"],
                "items": [{"blockId": block["blockId"], "dishId": dish_id, "displayMode": "PIXEL_ICON"}],
            },
        )

        # .ptsmenu export carries just the icon, and imports cleanly elsewhere.
        package = studio.client.get(
            f"/api/v1/menus/{menu['menuId']}/export-package", headers=studio.headers
        )
        assert package.status_code == 200, package.text
        with zipfile.ZipFile(io.BytesIO(package.content)) as archive:
            assets = [name for name in archive.namelist() if name.startswith("assets/")]
        assert len(assets) == 1

        friend = _open_shop(tmp_path / "friend")
        imported_response = friend.upload(package.content)
        assert imported_response.status_code == 201, imported_response.text
        imported = imported_response.json()
        copied = imported["items"][0]
        assert copied["displayMode"] == "PIXEL_ICON"
        assert copied["dish"]["originalImageAssetId"] is None
        assert copied["dish"]["previewAssetId"] is None
        assert copied["dish"]["icon16AssetId"] is not None
        friend_cookbook = friend.get("/api/v1/cookbook")["items"]
        assert [item["origin"] for item in friend_cookbook] == ["IMPORTED"]
        assert friend_cookbook[0]["originalImageAssetId"] is None

        # Both the author's and the friend's copies compile into a game mod.
        for owner, owned_menu in ((shop, menu), (friend, imported)):
            export = owner.post(
                f"/api/v1/menus/{owned_menu['menuId']}/export-mod",
                {"language": "zh-CN"},
                **{"Idempotency-Key": f"pixel-mod-{uuid4()}"},
            )
            assert export["status"] == "SUCCEEDED", export
            download = owner.client.get(
                f"/api/v1/exports/{export['exportId']}/download", headers=owner.headers
            )
            assert download.status_code == 200
            with zipfile.ZipFile(io.BytesIO(download.content)) as mod:
                assert mod.testzip() is None
                names = mod.namelist()
                root = names[0].partition("/")[0]
                assert f"{root}/assets/objects.png" in names
                manifest = json.loads(mod.read(f"{root}/manifest.json"))
                assert manifest["ContentPackFor"]["UniqueID"] == "Pathoschild.ContentPatcher"
                assert "OsmanthusOolongTea" in mod.read(f"{root}/content.json").decode("utf-8")

        # Cloning the dish back into the blueprint studio keeps it photo-free.
        clone = studio.client.post(
            f"/api/v1/cookbook/{dish_id}/clone-blueprint", headers=studio.mutation
        )
        assert clone.status_code == 201, clone.text
        cloned = clone.json()
        assert cloned["source"]["originalImageAssetId"] is None
        assert cloned["visuals"]["icon16AssetId"] == visuals["icon16AssetId"]
        assert cloned["status"] == "REVIEWABLE"

        assert outbound.calls.call_count == 0


def test_ai_preview_for_a_pixel_only_blueprint_is_a_clear_422(studio: Studio) -> None:
    _draft, _dish_id = _pixel_only_dish(studio)
    clone = studio.client.post(
        f"/api/v1/cookbook/{_dish_id}/clone-blueprint", headers=studio.mutation
    ).json()

    for target in (clone, _create(studio, "BLUEPRINT", {}).json()):
        response = studio.client.post(
            f"/api/v1/drafts/{target['draftId']}/generate",
            headers=studio.mutation,
            json={"generatePreview": True},
        )
        assert response.status_code == 422, response.text
        error = response.json()["error"]
        assert error["code"] == "PTS_ORIGINAL_IMAGE_REQUIRED"
        assert error["message"] == "纯像素图模式未上传实物照片，无法生成 AI 属性预览图。"
        reloaded = studio.client.get(f"/api/v1/drafts/{target['draftId']}", headers=studio.headers)
        assert reloaded.json()["status"] == target["status"]


@pytest.mark.parametrize("source", [{}, {"originalImageAssetId": None}])
def test_ask_gus_still_requires_a_photo(studio: Studio, source: dict[str, Any]) -> None:
    response = _create(studio, "ASK_GUS", source)

    assert response.status_code == 422, response.text
    assert studio.client.get("/api/v1/drafts", headers=studio.headers).json()["items"] == []


def test_blueprint_with_a_photo_still_validates_it(studio: Studio) -> None:
    missing = _create(studio, "BLUEPRINT", {"originalImageAssetId": str(uuid4())})
    assert missing.status_code in {404, 422}, missing.text

    upload = studio.client.post(
        "/api/v1/assets/images",
        headers=studio.mutation,
        files={"file": ("cover.png", _png((64, 48), (230, 200, 150, 255)), "image/png")},
    )
    created = _create(studio, "BLUEPRINT", {"originalImageAssetId": upload.json()["assetId"]})
    assert created.status_code == 201, created.text
    assert created.json()["source"]["originalImageAssetId"] == upload.json()["assetId"]


def test_domain_models_only_let_blueprints_skip_the_photo() -> None:
    assert SourceInput(language=Language.ZH_CN).original_image_asset_id is None
    assert ArchiveSource(language=Language.EN_US).original_image_asset_id is None

    from backend.tests.domain.factories import ask_gus_reviewable_fixture

    record = ask_gus_reviewable_fixture()
    assert record.mode is DraftMode.ASK_GUS
    with pytest.raises(ValidationError):
        type(record).model_validate(
            {
                **record.model_dump(),
                "source": SourceInput(language=Language.ZH_CN),
            }
        )
