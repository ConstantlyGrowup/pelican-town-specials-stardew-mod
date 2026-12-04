"""Tech Pack T4: Menu Studio, .ptsmenu sharing and one-click mod export."""

from __future__ import annotations

import hashlib
import io
import json
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import pytest
from backend.tests.domain.factories import ask_gus_reviewable_fixture
from fastapi.testclient import TestClient
from PIL import Image

from pelican_town_specials.api.app import create_app
from pelican_town_specials.api.security import SecurityConfig, SecurityState
from pelican_town_specials.application.trial import TrialAccessService
from pelican_town_specials.domain.archive import ArchivedDish, ArchiveSource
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


def _archive_dish(shop: Shop, *, name: str, with_preview: bool, seed: int) -> ArchivedDish:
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
        content_hash=hashlib.sha256(name.encode()).hexdigest(),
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
