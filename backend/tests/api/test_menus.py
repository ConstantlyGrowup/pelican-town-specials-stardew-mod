"""Tech Pack T4: Menu Studio, .ptsmenu sharing and one-click mod export."""

from __future__ import annotations

import hashlib
import io
import json
import zipfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from threading import Event
from typing import Any
from uuid import UUID, uuid4

import pytest
from backend.tests.domain.factories import ask_gus_reviewable_fixture
from fastapi.testclient import TestClient
from PIL import Image

from pelican_town_specials.api.app import create_app
from pelican_town_specials.api.security import SecurityConfig, SecurityState
from pelican_town_specials.application.trial import TrialAccessService
from pelican_town_specials.domain.archive import (
    ArchivedDish,
    ArchiveSource,
    compute_content_hash,
)
from pelican_town_specials.domain.assets import AssetKind, MediaType
from pelican_town_specials.domain.common import Language, utc_now
from pelican_town_specials.domain.dish import VisualSpec
from pelican_town_specials.domain.menu import menu_slug_to_pack_slug
from pelican_town_specials.persistence.asset_store import AssetMetadata, FileAssetStore
from pelican_town_specials.persistence.canonical_registry import SQLiteCanonicalRegistry
from pelican_town_specials.persistence.repositories import ArchiveRepository
from pelican_town_specials.persistence.workspace import WorkspacePaths


@dataclass
class Shop:
    client: TestClient
    workspace: WorkspacePaths
    assets: FileAssetStore
    archives: ArchiveRepository
    headers: dict[str, str]
    mutation: dict[str, str]

    def get(self, path: str) -> Any:
        response = self.client.get(path, headers=self.headers)
        assert response.status_code == 200, response.text
        return response.json()

    def post(self, path: str, body: object | None = None, *, status: int = 201, **headers: str) -> Any:
        response = self.client.post(path, json=body, headers={**self.mutation, **headers})
        assert response.status_code == status, response.text
        return response.json() if response.content else None

    def put(self, path: str, body: object) -> Any:
        response = self.client.put(path, json=body, headers=self.mutation)
        assert response.status_code == 200, response.text
        return response.json()

    def upload(self, data: bytes, name: str = "shared.ptsmenu") -> Any:
        return self.client.post(
            "/api/v1/menus/import-package",
            files={"file": (name, data, "application/octet-stream")},
            headers=self.mutation,
        )


def _open_shop(root: Path) -> Shop:
    workspace = WorkspacePaths.create(root)
    security = SecurityState(
        config=SecurityConfig(
            allowed_hosts=frozenset({"testserver"}),
            expected_port=None,
            allowed_origins=frozenset({"http://testserver"}),
        )
    )
    client = TestClient(
        create_app(
            workspace_paths=workspace,
            security_state=security,
            trial_access_service=TrialAccessService(workspace, key_provider=lambda _c: None),
        )
    )
    bootstrap = client.post(
        "/session/bootstrap",
        json={"launchToken": security.issue_launch_token()},
        headers={"Host": "testserver"},
    )
    assert bootstrap.status_code == 204
    return Shop(
        client=client,
        workspace=workspace,
        assets=FileAssetStore(workspace),
        archives=ArchiveRepository(workspace),
        headers={"Host": "testserver"},
        mutation={
            "Host": "testserver",
            "Origin": "http://testserver",
            "X-PTS-CSRF": bootstrap.headers["x-pts-csrf"],
        },
    )


def _png(size: tuple[int, int], color: tuple[int, int, int, int]) -> bytes:
    output = io.BytesIO()
    Image.new("RGBA", size, color).save(output, format="PNG")
    return output.getvalue()


def _put(shop: Shop, kind: AssetKind, size: tuple[int, int], color: tuple[int, int, int, int]) -> UUID:
    ref = shop.assets.put(
        _png(size, color),
        AssetMetadata(kind=kind, mediaType=MediaType.PNG, fileExtension=".png", width=size[0], height=size[1]),
    )
    return ref.asset_id


def _archive_dish(
    shop: Shop, *, name: str, with_preview: bool, seed: int, valid_hash: bool = False
) -> ArchivedDish:
    draft = ask_gus_reviewable_fixture()
    assert draft.presentation is not None and draft.gameplay is not None and draft.visuals is not None
    original = _put(shop, AssetKind.ORIGINAL_IMAGE, (64, 48), (seed, 120, 80, 255))
    icon = _put(shop, AssetKind.ICON_16, (16, 16), (seed, 40, 200, 255))
    preview = _put(shop, AssetKind.PREVIEW, (96, 64), (seed, 200, 40, 255)) if with_preview else None
    visuals = VisualSpec(
        visualBrief=draft.visuals.visual_brief,
        previewAssetId=preview,
        iconSourceAssetId=icon,
        icon16AssetId=icon,
        sourceRevision=1,
        promptVersion="visual-v1" if with_preview else "local-pixel-icon-only-v2",
    )
    presentation = draft.presentation.model_copy(
        update={"display_name": name, "internal_name": f"Dish{seed}Plate"}
    )
    dish = ArchivedDish(
        schema_version=1,
        dish_id=uuid4(),
        archived_at=utc_now(),
        presentation=presentation,
        gameplay=draft.gameplay,
        visuals=visuals,
        content_hash=(
            compute_content_hash(presentation, draft.gameplay, visuals)
            if valid_hash
            else hashlib.sha256(name.encode()).hexdigest()
        ),
        internal_provenance=draft.provenance,
        source_draft_id=uuid4(),
        source=ArchiveSource(original_image_asset_id=original, language=Language.ZH_CN),
    )
    return shop.archives.add_immutable(dish, idempotency_key=f"seed-{seed}")


@pytest.fixture
def shop(tmp_path: Path) -> Shop:
    return _open_shop(tmp_path / "home")


def _build_menu(shop: Shop) -> tuple[dict[str, Any], ArchivedDish, ArchivedDish]:
    three = _archive_dish(shop, name="星九克榛果拿铁", with_preview=True, seed=11)
    two = _archive_dish(shop, name="苦茶桃桃乌龙", with_preview=False, seed=22)
    created = shop.post(
        "/api/v1/menus",
        {"title": "春日菜单", "dishIds": [str(three.dish_id), str(two.dish_id)]},
    )
    blocks = created["items"]
    updated = shop.put(
        f"/api/v1/menus/{created['menuId']}",
        {
            "menuSlug": "spring-menu",
            "title": "春日限定菜单",
            "subtitle": "鹈鹕镇午后小憩",
            "templateId": "kutea-scroll",
            "layoutPreset": "FREEFORM",
            "items": [
                {
                    "blockId": blocks[1]["blockId"],
                    "dishId": str(two.dish_id),
                    "displayMode": "PREVIEW",
                    "titleOverride": "桃桃乌龙",
                    "blurbOverride": "清爽回甘",
                    "priceLabelOverride": "88G",
                    "x": 0.1,
                    "y": 0.2,
                    "w": 0.4,
                    "h": 0.3,
                },
                {"blockId": blocks[0]["blockId"], "dishId": str(three.dish_id), "displayMode": "PREVIEW"},
            ],
        },
    )
    return updated, three, two


def test_templates_are_listed_and_served(shop: Shop) -> None:
    body = shop.get("/api/v1/menu-templates")

    assert (body["canvasWidth"], body["canvasHeight"]) == (1200, 1600)
    assert [template["templateId"] for template in body["templates"]] == [
        "tavern-oak",
        "star9ucks-chalk",
        "kutea-scroll",
        "pelican-picnic",
    ]
    first = body["templates"][0]
    assert first["headerSafeRect"] == {"x": 256, "y": 56, "width": 688, "height": 76}
    paper = shop.client.get(first["paperUrl"], headers=shop.headers)
    assert paper.status_code == 200 and paper.headers["content-type"] == "image/png"
    with Image.open(io.BytesIO(paper.content)) as image:
        assert image.size == (1200, 1600)
    for bad in ("tavern-oak/manifest", "tavern-oak/..%2Fmanifest.json", "nope/paper"):
        assert shop.client.get(f"/api/v1/menu-templates/{bad}", headers=shop.headers).status_code == 404


def test_menu_crud_defaults_and_two_picture_fallback(shop: Shop) -> None:
    menu, three, two = _build_menu(shop)

    assert menu["menuSlug"] == "spring-menu"
    assert menu["templateId"] == "kutea-scroll"
    first, second = menu["items"]
    assert first["dishId"] == str(two.dish_id)
    # A two-picture dish cannot show a preview: it falls back to the photo.
    assert first["displayMode"] == "ORIGINAL"
    assert (first["title"], first["blurb"], first["priceLabel"]) == ("桃桃乌龙", "清爽回甘", "88G")
    assert first["dish"]["previewAssetId"] is None
    assert second["displayMode"] == "PREVIEW"
    assert second["title"] == "星九克榛果拿铁"
    assert second["priceLabel"] == f"{three.gameplay.sell_price}G"

    listing = shop.get("/api/v1/menus")["items"]
    assert [(item["title"], item["itemCount"]) for item in listing] == [("春日限定菜单", 2)]

    other = shop.post("/api/v1/menus", {"dishIds": []})
    clash = shop.client.put(
        f"/api/v1/menus/{other['menuId']}",
        json={
            "menuSlug": "spring-menu",
            "title": "x",
            "templateId": "tavern-oak",
            "layoutPreset": "TWO_HERO",
            "items": [],
        },
        headers=shop.mutation,
    )
    assert clash.status_code == 422
    assert shop.client.delete(f"/api/v1/menus/{other['menuId']}", headers=shop.mutation).status_code == 204
    assert shop.client.get(f"/api/v1/menus/{other['menuId']}", headers=shop.headers).status_code == 404


def test_dishes_composed_from_the_cookbook_start_on_their_pixel_icon(shop: Shop) -> None:
    three = _archive_dish(shop, name="星九克榛果拿铁", with_preview=True, seed=11)
    two = _archive_dish(shop, name="苦茶桃桃乌龙", with_preview=False, seed=22)
    menu = shop.post("/api/v1/menus", {"dishIds": [str(three.dish_id), str(two.dish_id)]})
    assert [item["displayMode"] for item in menu["items"]] == ["PIXEL_ICON", "PIXEL_ICON"]


def test_unknown_dishes_and_templates_are_rejected(shop: Shop) -> None:
    missing = shop.client.post("/api/v1/menus", json={"dishIds": [str(uuid4())]}, headers=shop.mutation)
    assert missing.status_code == 422
    assert missing.json()["error"]["code"] == "PTS_MENU_DISH_NOT_FOUND"
    bad_template = shop.client.post(
        "/api/v1/menus", json={"templateId": "nope", "dishIds": []}, headers=shop.mutation
    )
    assert bad_template.status_code == 422


def test_ptsmenu_round_trip_into_a_fresh_workspace_and_into_the_game(shop: Shop, tmp_path: Path) -> None:
    menu, _three, _two = _build_menu(shop)
    response = shop.client.get(f"/api/v1/menus/{menu['menuId']}/export-package", headers=shop.headers)
    assert response.status_code == 200
    assert 'filename="spring-menu.ptsmenu"' in response.headers["content-disposition"]
    package = response.content
    again = shop.client.get(f"/api/v1/menus/{menu['menuId']}/export-package", headers=shop.headers)
    assert again.content == package  # deterministic

    with zipfile.ZipFile(io.BytesIO(package)) as archive:
        names = set(archive.namelist())
    assert {"menu-manifest.json", "dishes.json", "checksums.json"} <= names
    assert len([name for name in names if name.startswith("assets/")]) == 5  # 3 + 2 pictures

    friend = _open_shop(tmp_path / "friend")
    imported_response = friend.upload(package)
    assert imported_response.status_code == 201, imported_response.text
    imported = imported_response.json()

    assert imported["origin"] == "IMPORTED"
    assert imported["importedFromAuthor"] == shop.workspace.author_name
    assert imported["menuSlug"] == "spring-menu"
    assert imported["menuId"] != menu["menuId"]
    for field in ("title", "subtitle", "templateId", "layoutPreset"):
        assert imported[field] == menu[field]
    for original, copied in zip(menu["items"], imported["items"], strict=True):
        for field in ("displayMode", "titleOverride", "blurbOverride", "priceLabelOverride",
                      "orderIndex", "x", "y", "w", "h", "title", "blurb", "priceLabel"):
            assert copied[field] == original[field], field
        assert copied["dishId"] != original["dishId"]
        assert copied["dish"]["displayName"] == original["dish"]["displayName"]
        for asset_field in ("originalImageAssetId", "previewAssetId", "icon16AssetId"):
            source_id, copied_id = original["dish"][asset_field], copied["dish"][asset_field]
            if source_id is None:
                assert copied_id is None
                continue
            source_bytes = shop.client.get(f"/api/v1/assets/{source_id}", headers=shop.headers).content
            copied_bytes = friend.client.get(f"/api/v1/assets/{copied_id}", headers=friend.headers).content
            with Image.open(io.BytesIO(source_bytes)) as a, Image.open(io.BytesIO(copied_bytes)) as b:
                assert a.size == b.size
                assert a.convert("RGBA").tobytes() == b.convert("RGBA").tobytes()

    cookbook = friend.get("/api/v1/cookbook")["items"]
    assert sorted(item["displayName"] for item in cookbook) == ["星九克榛果拿铁", "苦茶桃桃乌龙"]
    assert {item["origin"] for item in cookbook} == {"IMPORTED"}
    assert SQLiteCanonicalRegistry(friend.workspace).count_valid() == 0

    export = friend.post(
        f"/api/v1/menus/{imported['menuId']}/export-mod",
        {"language": "zh-CN"},
        **{"Idempotency-Key": "friend-menu"},
    )
    assert export["status"] == "SUCCEEDED", export
    assert export["spec"]["packSlug"] == "SpringMenu"
    download = friend.client.get(f"/api/v1/exports/{export['exportId']}/download", headers=friend.headers)
    assert download.status_code == 200
    with zipfile.ZipFile(io.BytesIO(download.content)) as mod:
        assert mod.testzip() is None
        manifest_name = next(name for name in mod.namelist() if name.endswith("manifest.json"))
        manifest = json.loads(mod.read(manifest_name))
        assert manifest["ContentPackFor"]["UniqueID"] == "Pathoschild.ContentPatcher"


def test_a_failed_menu_export_reads_back_as_failed(shop: Shop) -> None:
    # The fixture dishes carry a placeholder content hash, so the export
    # validator rejects them; the stored FAILED record must stay readable.
    menu, _three, _two = _build_menu(shop)
    export = shop.post(
        f"/api/v1/menus/{menu['menuId']}/export-mod", {}, **{"Idempotency-Key": "will-fail"}
    )
    assert export["status"] == "FAILED"
    stored = shop.get(f"/api/v1/exports/{export['exportId']}")
    assert stored["status"] == "FAILED"
    assert stored["validation"]["issues"][0]["severity"] == "ERROR"


def test_export_mod_rejects_an_empty_menu(shop: Shop) -> None:
    empty = shop.post("/api/v1/menus", {"dishIds": []})
    response = shop.client.post(
        f"/api/v1/menus/{empty['menuId']}/export-mod",
        json={},
        headers={**shop.mutation, "Idempotency-Key": "empty"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "PTS_MENU_EMPTY"


# --- hostile packages --------------------------------------------------------------


def _entries(package: bytes) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(package)) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def _repack(entries: dict[str, bytes], *, rehash: bool = True) -> bytes:
    files = dict(entries)
    if rehash:
        files["checksums.json"] = json.dumps(
            {
                "algorithm": "sha256",
                "files": {
                    name: hashlib.sha256(data).hexdigest()
                    for name, data in files.items()
                    if name != "checksums.json"
                },
            }
        ).encode()
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    return output.getvalue()


@pytest.fixture
def package(shop: Shop) -> bytes:
    menu, _three, _two = _build_menu(shop)
    response = shop.client.get(f"/api/v1/menus/{menu['menuId']}/export-package", headers=shop.headers)
    return response.content


def _assert_rejected(shop: Shop, data: bytes, code: str) -> None:
    before = len(shop.archives.list_active())
    response = shop.upload(data)
    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == code
    assert len(shop.archives.list_active()) == before


@pytest.mark.parametrize("evil", ["../evil.json", "assets/../../evil.png", "/etc/passwd", "C:/evil.png", "notes.txt"])
def test_zip_slip_and_unknown_entries_are_rejected(shop: Shop, package: bytes, evil: str) -> None:
    entries = _entries(package)
    entries[evil] = b"boom"
    _assert_rejected(shop, _repack(entries), "PTS_MENU_PACKAGE_UNSAFE_PATH")


def test_tampered_content_fails_the_checksum(shop: Shop, package: bytes) -> None:
    entries = _entries(package)
    dishes = json.loads(entries["dishes.json"])
    dishes["dishes"][0]["presentation"]["displayName"] = "被篡改的菜"
    entries["dishes.json"] = json.dumps(dishes).encode()
    _assert_rejected(shop, _repack(entries, rehash=False), "PTS_MENU_PACKAGE_CHECKSUM_MISMATCH")


def test_out_of_bounds_gameplay_is_rejected(shop: Shop, package: bytes) -> None:
    entries = _entries(package)
    dishes = json.loads(entries["dishes.json"])
    dishes["dishes"][0]["gameplay"]["ingredients"][0]["itemId"] = "999999"
    entries["dishes.json"] = json.dumps(dishes).encode()
    _assert_rejected(shop, _repack(entries), "PTS_MENU_PACKAGE_GAMEPLAY_INVALID")


def test_icons_must_stay_exact_16x16(shop: Shop, package: bytes) -> None:
    entries = _entries(package)
    dishes = json.loads(entries["dishes.json"])
    icon_id = dishes["dishes"][0]["visuals"]["icon16AssetId"]
    entries[f"assets/{icon_id}.png"] = _png((32, 32), (1, 2, 3, 255))
    _assert_rejected(shop, _repack(entries), "PTS_MENU_PACKAGE_INVALID")


def test_non_images_are_rejected_after_checksums(shop: Shop, package: bytes) -> None:
    entries = _entries(package)
    name = next(name for name in entries if name.startswith("assets/"))
    entries[name] = b"<html>not a picture</html>"
    _assert_rejected(shop, _repack(entries), "PTS_MENU_PACKAGE_INVALID")


def test_garbage_and_oversized_uploads_are_rejected(shop: Shop) -> None:
    _assert_rejected(shop, b"definitely not a zip", "PTS_MENU_PACKAGE_INVALID")
    _assert_rejected(shop, b"\0" * (30 * 1024 * 1024 + 1), "PTS_MENU_PACKAGE_TOO_LARGE")


def test_zip_bombs_are_rejected_before_unpacking(shop: Shop, package: bytes) -> None:
    entries = _entries(package)
    name = next(name for name in entries if name.startswith("assets/"))
    entries[name] = b"\0" * (61 * 1024 * 1024)
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for entry, data in entries.items():
            archive.writestr(entry, data)
    _assert_rejected(shop, output.getvalue(), "PTS_MENU_PACKAGE_TOO_LARGE")


def test_menu_slug_maps_to_a_valid_pack_slug() -> None:
    assert menu_slug_to_pack_slug("spring-menu") == "SpringMenu"
    assert menu_slug_to_pack_slug("2026-picnic") == "Menu2026Picnic"
    assert menu_slug_to_pack_slug("ab") == "AbMenu"


# --- Tech Pack T4B ---------------------------------------------------------------


def _mod_files(shop: Shop, export: dict[str, Any]) -> dict[str, Any]:
    download = shop.client.get(f"/api/v1/exports/{export['exportId']}/download", headers=shop.headers)
    assert download.status_code == 200
    with zipfile.ZipFile(io.BytesIO(download.content)) as mod:
        return {
            name.split("/", 1)[-1]: json.loads(mod.read(name))
            for name in mod.namelist()
            if name.endswith(".json")
        }


def test_menu_edits_go_into_the_mod_without_touching_the_cookbook(shop: Shop) -> None:
    latte = _archive_dish(shop, name="星九克榛果拿铁", with_preview=True, seed=31, valid_hash=True)
    tea = _archive_dish(shop, name="苦茶桃桃乌龙", with_preview=False, seed=32, valid_hash=True)
    menu = shop.post("/api/v1/menus", {"dishIds": [str(latte.dish_id), str(tea.dish_id)]})
    blocks = menu["items"]
    updated = shop.put(
        f"/api/v1/menus/{menu['menuId']}",
        {
            "menuSlug": "autumn-menu",
            "title": "秋日菜单",
            "templateId": "tavern-oak",
            "layoutPreset": "CLASSIC_LIST",
            "items": [
                {
                    "blockId": blocks[0]["blockId"],
                    "dishId": str(latte.dish_id),
                    "displayMode": "NONE",
                    "titleOverride": "秋日榛果拿铁",
                    "blurbOverride": "加了一勺枫糖的热拿铁。",
                    "sellPriceOverride": 888,
                },
                # A legacy numeric price label still counts as the price.
                {"blockId": blocks[1]["blockId"], "dishId": str(tea.dish_id), "priceLabelOverride": "325G"},
            ],
        },
    )
    first, second = updated["items"]
    assert (first["effectiveSellPrice"], first["priceLabel"], first["displayMode"]) == (888, "888G", "NONE")
    assert (second["effectiveSellPrice"], second["priceLabel"]) == (325, "325G")

    export = shop.post(
        f"/api/v1/menus/{menu['menuId']}/export-mod", {}, **{"Idempotency-Key": "autumn"}
    )
    assert export["status"] == "SUCCEEDED", export
    files = _mod_files(shop, export)
    i18n = files["i18n/default.json"]
    internal = latte.presentation.internal_name
    assert i18n[f"item.{internal}.name"] == "秋日榛果拿铁"
    assert i18n[f"item.{internal}.description"] == "加了一勺枫糖的热拿铁。"
    assert i18n[f"item.{tea.presentation.internal_name}.name"] == "苦茶桃桃乌龙"
    content = json.dumps(files["content.json"], ensure_ascii=False)
    assert '"Price": 888' in content
    assert '"Price": 325' in content
    assert f'"Price": {latte.gameplay.sell_price}' not in content

    # The cookbook keeps the original dish.
    detail = shop.get(f"/api/v1/cookbook/{latte.dish_id}")
    assert detail["displayName"] == "星九克榛果拿铁"
    assert detail["gameplay"]["sellPrice"] == latte.gameplay.sell_price
    assert shop.archives.get(latte.dish_id) == latte


def _three_page_body(menu: dict[str, Any], dishes: list[ArchivedDish], **overrides: Any) -> dict[str, Any]:
    return {
        "menuSlug": "three-pages",
        "title": "三页菜单",
        "templateId": "pelican-picnic",
        "layoutPreset": "CLASSIC_LIST",
        "pageCount": 3,
        "items": [
            {"dishId": str(dishes[0].dish_id), "pageIndex": 0, "displayMode": "NONE", "hideBlurb": True},
            {"dishId": str(dishes[1].dish_id), "pageIndex": 1, "sellPriceOverride": 99},
            {"dishId": str(dishes[2].dish_id), "pageIndex": 2, "displayMode": "PIXEL_ICON"},
        ],
        **overrides,
    }


@pytest.mark.parametrize("page_count", [1, 2, 3])
def test_multi_page_classic_menus_round_trip_through_ptsmenu(
    shop: Shop, tmp_path: Path, page_count: int
) -> None:
    dishes = [
        _archive_dish(shop, name=f"菜{index}", with_preview=index == 0, seed=40 + index)
        for index in range(3)
    ]
    menu = shop.post("/api/v1/menus", {"dishIds": []})
    body = _three_page_body(menu, dishes, pageCount=page_count)
    for item in body["items"]:
        item["pageIndex"] = min(item["pageIndex"], page_count - 1)
    saved = shop.put(f"/api/v1/menus/{menu['menuId']}", body)
    assert saved["pageCount"] == page_count
    assert [item["pageIndex"] for item in saved["items"]] == [min(i, page_count - 1) for i in range(3)]
    assert saved["items"][0]["hideBlurb"] is True
    assert saved["items"][0]["displayMode"] == "NONE"

    package = shop.client.get(f"/api/v1/menus/{menu['menuId']}/export-package", headers=shop.headers).content
    friend = _open_shop(tmp_path / f"friend-{page_count}")
    imported = friend.upload(package)
    assert imported.status_code == 201, imported.text
    copy = imported.json()
    assert (copy["pageCount"], copy["layoutPreset"]) == (page_count, "CLASSIC_LIST")
    for original, copied in zip(saved["items"], copy["items"], strict=True):
        for field in ("pageIndex", "displayMode", "hideBlurb", "sellPriceOverride", "effectiveSellPrice", "orderIndex"):
            assert copied[field] == original[field], field


def test_items_beyond_the_page_count_are_rejected(shop: Shop) -> None:
    dishes = [_archive_dish(shop, name=f"菜{index}", with_preview=False, seed=50 + index) for index in range(3)]
    menu = shop.post("/api/v1/menus", {"dishIds": []})
    response = shop.client.put(
        f"/api/v1/menus/{menu['menuId']}",
        json=_three_page_body(menu, dishes, pageCount=2),
        headers=shop.mutation,
    )
    assert response.status_code == 422
    assert response.json()["error"]["details"]["field"] == "pageIndex"
    too_many = shop.client.put(
        f"/api/v1/menus/{menu['menuId']}",
        json=_three_page_body(menu, dishes, pageCount=7),
        headers=shop.mutation,
    )
    assert too_many.status_code == 422


def test_old_v1_menu_records_still_load(shop: Shop) -> None:
    menu, _three, _two = _build_menu(shop)
    path = shop.workspace.root / "menus" / menu["menuId"] / "record.json"
    stored = json.loads(path.read_text(encoding="utf-8"))
    stored.pop("pageCount")
    for item in stored["items"]:
        for key in ("pageIndex", "sellPriceOverride", "hideBlurb"):
            item.pop(key)
    path.write_text(json.dumps(stored), encoding="utf-8")
    (path.parent / "record.json.bak").unlink(missing_ok=True)

    loaded = shop.get(f"/api/v1/menus/{menu['menuId']}")

    assert loaded["pageCount"] == 1
    assert {item["pageIndex"] for item in loaded["items"]} == {0}
    # The old "88G" label keeps working as the price.
    assert loaded["items"][0]["effectiveSellPrice"] == 88


def test_duplicate_menu_is_rejected_without_writes_and_layout_reuses_dishes(
    package: bytes, tmp_path: Path
) -> None:
    root = tmp_path / "friend"
    friend = _open_shop(root)
    first = friend.upload(package).json()
    assert (first["importedDishCount"], first["reusedDishCount"]) == (2, 0)

    def snapshot() -> dict[Path, int]:
        return {p: p.stat().st_mtime_ns for p in root.rglob("*") if p.is_file()}

    before = snapshot()
    duplicate = friend.upload(package)
    assert duplicate.status_code == 409
    error = duplicate.json()["error"]
    assert error["code"] == "PTS_MENU_DUPLICATE"
    assert error["details"] == {"existingMenuId": first["menuId"], "existingMenuTitle": first["title"]}
    assert snapshot() == before

    entries = _entries(package)
    manifest = json.loads(entries["menu-manifest.json"])
    manifest["menu"]["items"][0]["hideBlurb"] = not manifest["menu"]["items"][0]["hideBlurb"]
    entries["menu-manifest.json"] = json.dumps(manifest).encode()
    shared = friend.upload(_repack(entries)).json()
    assert (shared["importedDishCount"], shared["reusedDishCount"]) == (0, 2)
    assert shared["menuId"] != first["menuId"]
    assert [b["dishId"] for b in shared["items"]] == [b["dishId"] for b in first["items"]]
    assert len(friend.archives.list_active()) == 2
    dishes = json.loads(entries["dishes.json"])
    dishes["dishes"][0]["presentation"]["displayName"] += " Deluxe"
    entries["dishes.json"] = json.dumps(dishes).encode()
    mixed = friend.upload(_repack(entries)).json()
    assert (mixed["importedDishCount"], mixed["reusedDishCount"]) == (1, 1)
    assert len(friend.archives.list_active()) == 3


def test_local_menu_also_blocks_its_own_export(shop: Shop, package: bytes) -> None:
    response = shop.upload(package)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "PTS_MENU_DUPLICATE"
    assert len(shop.archives.list_active()) == 2


def test_new_ids_on_another_machine_do_not_defeat_content_deduplication(
    package: bytes, tmp_path: Path
) -> None:
    other = _open_shop(tmp_path / "second")
    menu, _, _ = _build_menu(other)
    rebuilt = other.client.get(f"/api/v1/menus/{menu['menuId']}/export-package", headers=other.headers).content
    assert _entries(rebuilt)["dishes.json"] != _entries(package)["dishes.json"]
    friend = _open_shop(tmp_path / "recipient")
    first = friend.upload(package).json()
    duplicate = friend.upload(rebuilt)
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["details"]["existingMenuId"] == first["menuId"]
    assert len(friend.archives.list_active()) == 2


# --- Tech Pack T9D: an optional author name on the menu -------------------------


def _signed_menu(shop: Shop, author: str | None, *, seed: int = 70) -> dict[str, Any]:
    """A saved one-dish menu that compiles into a mod, signed by ``author``."""
    dish = _archive_dish(shop, name="署名拿铁", with_preview=True, seed=seed, valid_hash=True)
    menu = shop.post("/api/v1/menus", {"title": "署名菜单", "dishIds": [str(dish.dish_id)]})
    return _sign(shop, menu, author)


def _sign(shop: Shop, menu: dict[str, Any], author: str | None) -> dict[str, Any]:
    body = {key: menu[key] for key in ("title", "subtitle", "templateId", "layoutPreset", "pageCount")}
    items = [
        {"blockId": item["blockId"], "dishId": item["dishId"], "displayMode": item["displayMode"]}
        for item in menu["items"]
    ]
    return shop.put(
        f"/api/v1/menus/{menu['menuId']}",
        {**body, "menuSlug": "signed-menu", "authorName": author, "items": items},
    )


def _export_package(shop: Shop, menu: dict[str, Any]) -> bytes:
    response = shop.client.get(f"/api/v1/menus/{menu['menuId']}/export-package", headers=shop.headers)
    assert response.status_code == 200, response.text
    return response.content


def _mod_manifest(shop: Shop, menu: dict[str, Any], key: str) -> tuple[dict[str, Any], dict[str, Any]]:
    export = shop.post(f"/api/v1/menus/{menu['menuId']}/export-mod", {}, **{"Idempotency-Key": key})
    assert export["status"] == "SUCCEEDED", export
    return export, _mod_files(shop, export)["manifest.json"]


def _friend_with_other_author(root: Path) -> Shop:
    """A second install whose default author name differs from today's."""
    metadata = _open_shop(root).workspace.root / "app-state" / "workspace.json"
    stored = json.loads(metadata.read_text(encoding="utf-8"))
    metadata.write_text(json.dumps({**stored, "authorName": "D20200101"}), encoding="utf-8")
    friend = _open_shop(root)
    assert friend.workspace.author_name == "D20200101"
    return friend


def test_an_unsigned_menu_uses_the_install_author_everywhere(shop: Shop) -> None:
    default = shop.workspace.author_name
    created = shop.post("/api/v1/menus", {"dishIds": []})
    assert (created["authorName"], created["effectiveAuthorName"]) == (None, default)

    menu = _signed_menu(shop, "   ")
    assert (menu["authorName"], menu["effectiveAuthorName"], menu["defaultAuthorName"]) == (None, default, default)
    summary = next(item for item in shop.get("/api/v1/menus")["items"] if item["menuId"] == menu["menuId"])
    assert (summary["authorName"], summary["effectiveAuthorName"]) == (None, default)

    manifest = json.loads(_entries(_export_package(shop, menu))["menu-manifest.json"])
    assert (manifest["author"], manifest["menu"]["authorName"]) == (default, None)
    export, mod = _mod_manifest(shop, menu, "unsigned")
    assert mod["Author"] == export["authorName"] == default
    assert mod["UniqueID"] == f"{default}.PelicanTownSpecials.SignedMenu"


@pytest.mark.parametrize("author", ["小林的厨房", "Robin O'Hara", "大厨👩‍🍳"])
def test_a_signed_menu_shows_its_author_everywhere_with_a_safe_mod_id(
    shop: Shop, tmp_path: Path, author: str
) -> None:
    default = shop.workspace.author_name
    menu = _signed_menu(shop, f"  {author} ")
    assert (menu["authorName"], menu["effectiveAuthorName"]) == (author, author)
    assert menu["defaultAuthorName"] == default
    assert shop.get("/api/v1/menus")["items"][0]["effectiveAuthorName"] == author

    package = _export_package(shop, menu)
    manifest = json.loads(_entries(package)["menu-manifest.json"])
    assert manifest["author"] == manifest["menu"]["authorName"] == author

    export, mod = _mod_manifest(shop, menu, "signed")
    assert mod["Author"] == export["authorName"] == author
    assert mod["UniqueID"] == export["uniqueId"] == f"{default}.PelicanTownSpecials.SignedMenu"
    assert mod["UniqueID"].isascii()
    # The saved record reads back with the human-readable name.
    assert shop.get(f"/api/v1/exports/{export['exportId']}")["authorName"] == author

    friend = _friend_with_other_author(tmp_path / "friend")
    imported = friend.upload(package).json()
    assert imported["authorName"] == imported["importedFromAuthor"] == imported["effectiveAuthorName"] == author
    assert imported["defaultAuthorName"] == "D20200101"
    _, friend_mod = _mod_manifest(friend, imported, "friend-signed")
    assert friend_mod["Author"] == author
    assert friend_mod["UniqueID"] == "D20200101.PelicanTownSpecials.SignedMenu"


def test_changing_only_the_author_keeps_the_mod_id(shop: Shop) -> None:
    menu = _signed_menu(shop, None)
    _, before = _mod_manifest(shop, menu, "before")
    _, after = _mod_manifest(shop, _sign(shop, menu, "小林"), "after")
    assert (before["Author"], after["Author"]) == (shop.workspace.author_name, "小林")
    assert before["UniqueID"] == after["UniqueID"]


def test_signed_packages_are_still_recognised_as_duplicates(shop: Shop, tmp_path: Path) -> None:
    package = _export_package(shop, _signed_menu(shop, "小林的厨房"))
    friend = _friend_with_other_author(tmp_path / "friend")
    first = friend.upload(package)
    assert first.status_code == 201, first.text
    # The friend again, the creator's own copy, and the friend's re-export sent back.
    returned = _export_package(friend, first.json())
    for target, data in ((friend, package), (shop, package), (shop, returned), (friend, returned)):
        duplicate = target.upload(data)
        assert duplicate.status_code == 409, duplicate.text
        assert duplicate.json()["error"]["code"] == "PTS_MENU_DUPLICATE"

    # A menu signed by somebody else is a different menu, but its dishes are reused.
    other = json.loads(_entries(package)["menu-manifest.json"])
    other["author"] = other["menu"]["authorName"] = "别人"
    changed = friend.upload(_repack({**_entries(package), "menu-manifest.json": json.dumps(other).encode()}))
    assert changed.status_code == 201
    assert changed.json()["reusedDishCount"] == 1


def test_clearing_the_author_of_an_imported_menu_falls_back_to_its_source(shop: Shop, tmp_path: Path) -> None:
    friend = _friend_with_other_author(tmp_path / "friend")
    imported = friend.upload(_export_package(shop, _signed_menu(shop, "小林"))).json()
    cleared = _sign(friend, imported, None)
    assert (cleared["authorName"], cleared["effectiveAuthorName"]) == (None, "小林")
    assert json.loads(_entries(_export_package(friend, cleared))["menu-manifest.json"])["author"] == "小林"


def test_menus_and_packages_from_before_author_names_still_work(shop: Shop, tmp_path: Path) -> None:
    menu = _signed_menu(shop, None)
    path = shop.workspace.root / "menus" / menu["menuId"] / "record.json"
    stored = json.loads(path.read_text(encoding="utf-8"))
    del stored["authorName"]
    path.write_text(json.dumps(stored), encoding="utf-8")
    assert shop.get(f"/api/v1/menus/{menu['menuId']}")["effectiveAuthorName"] == shop.workspace.author_name

    entries = _entries(_export_package(shop, menu))
    manifest = json.loads(entries["menu-manifest.json"])
    del manifest["menu"]["authorName"]
    entries["menu-manifest.json"] = json.dumps(manifest).encode()
    friend = _friend_with_other_author(tmp_path / "friend")
    imported = friend.upload(_repack(entries)).json()
    assert imported["authorName"] is None
    assert imported["effectiveAuthorName"] == shop.workspace.author_name
    assert friend.upload(_repack(entries)).status_code == 409


def test_author_names_are_limited_and_stripped_of_hidden_characters(shop: Shop, tmp_path: Path) -> None:
    menu = _signed_menu(shop, "小林")
    too_long = shop.client.post("/api/v1/menus", json={"authorName": "长" * 61}, headers=shop.mutation)
    assert too_long.status_code == 422
    created = shop.post("/api/v1/menus", {"authorName": " 小林 "})
    assert created["authorName"] == "小林"

    entries = _entries(_export_package(shop, menu))
    manifest = json.loads(entries["menu-manifest.json"])
    manifest["menu"]["authorName"] = "小\u202e林\n"
    entries["menu-manifest.json"] = json.dumps(manifest).encode()
    imported = _open_shop(tmp_path / "friend").upload(_repack(entries)).json()
    assert imported["authorName"] == imported["importedFromAuthor"] == "小林"


def test_opening_menus_after_deleting_a_dish_never_writes_or_fails(shop: Shop) -> None:
    """Reads used to rewrite the cookbook index once any dish had been deleted.

    The editor loads the menu and the cookbook at the same time, so on Windows
    the two requests blocked each other's file and the menu "was not found".
    """
    dishes = [_archive_dish(shop, name=f"菜{index}", with_preview=False, seed=100 + index) for index in range(4)]
    menu = shop.post("/api/v1/menus", {"dishIds": [str(dish.dish_id) for dish in dishes[1:]]})
    deleted = shop.client.delete(f"/api/v1/cookbook/{dishes[0].dish_id}", headers=shop.mutation)
    assert deleted.status_code == 204, deleted.text

    cookbook = shop.workspace.cookbook_dir
    shop.get("/api/v1/cookbook")
    before = {path.name: path.stat().st_mtime_ns for path in cookbook.glob("*.json*")}
    assert before
    paths = [f"/api/v1/menus/{menu['menuId']}", "/api/v1/cookbook"] * 30
    shop.client._transport.raise_server_exceptions = False  # type: ignore[attr-defined]
    with ThreadPoolExecutor(4) as pool:
        codes = list(pool.map(lambda path: shop.client.get(path, headers=shop.headers).status_code, paths))
    assert codes == [200] * len(paths)
    assert {path.name: path.stat().st_mtime_ns for path in cookbook.glob("*.json*")} == before


def test_menus_stay_readable_while_dishes_and_menus_are_being_saved(shop: Shop) -> None:
    first = _archive_dish(shop, name="拿铁", with_preview=False, seed=120)
    menu = shop.post("/api/v1/menus", {"dishIds": [str(first.dish_id)]})
    service = shop.client.app.state.menu_service  # type: ignore[attr-defined]
    menu_id, done = UUID(menu["menuId"]), Event()
    opened = 0

    def read() -> None:
        nonlocal opened
        while not done.is_set():
            assert service.get_menu(menu_id).menu_id == menu_id
            assert [item.menu_id for item in service.list_menus().items] == [menu_id]
            opened += 1

    # Write through the app's own repositories, as an import or a save does.
    shop.archives, menus = service._archives, service._menus
    record = menus.get(menu_id)
    with ThreadPoolExecutor(2) as pool:
        readers = [pool.submit(read) for _ in range(2)]
        try:
            for index in range(25):
                menus.save(record)
                _archive_dish(shop, name=f"新菜{index}", with_preview=False, seed=130 + index)
        finally:
            done.set()
        for reader in readers:
            reader.result()
    assert opened > 0
