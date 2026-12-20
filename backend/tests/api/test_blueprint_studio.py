"""Blueprint 2.0 (Tech Pack T3): 0-token local visuals, hard bounds and cookbook clone."""

from __future__ import annotations

import base64
import io
import json
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from uuid import UUID

import pytest
import respx
from fastapi.testclient import TestClient
from PIL import Image

from pelican_town_specials.api.app import create_app
from pelican_town_specials.api.security import SecurityConfig, SecurityState
from pelican_town_specials.application.trial import TrialAccessService
from pelican_town_specials.catalog.repository import VanillaCatalog
from pelican_town_specials.domain.assets import AssetKind, MediaType
from pelican_town_specials.persistence.asset_store import AssetMetadata, FileAssetStore
from pelican_town_specials.persistence.repositories import DraftRepository
from pelican_town_specials.persistence.secret_store import WindowsEnvironmentSecretStore
from pelican_town_specials.persistence.workspace import WorkspacePaths

_REPO_ROOT = Path(__file__).resolve().parents[3]
_CATALOG_PATH = (
    _REPO_ROOT / "resources" / "catalogs" / "stardew-1.6.15" / "vanilla-ingredients.json"
)
_CATALOG_VERSION = "stardew-1.6.15-v1"


@dataclass
class _EmptyEnvironment:
    """No provider key anywhere: the user has neither a personal nor a trial key."""

    values: dict[str, str] = field(default_factory=dict)

    def get_process(self, name: str) -> str | None:
        return None

    def set_process(self, name: str, value: str) -> None:
        self.values[name] = value

    def delete_process(self, name: str) -> None:
        self.values.pop(name, None)

    def get_current_user(self, name: str) -> str | None:
        return None

    def set_current_user(self, name: str, value: str) -> None:
        self.values[name] = value

    def delete_current_user(self, name: str) -> None:
        self.values.pop(name, None)


@dataclass
class Studio:
    client: TestClient
    workspace: WorkspacePaths
    trial: TrialAccessService
    headers: dict[str, str]
    mutation: dict[str, str]


@pytest.fixture
def studio(tmp_path: Path) -> Studio:
    return open_studio(tmp_path)


def open_studio(tmp_path: Path) -> Studio:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    trial = TrialAccessService(workspace, key_provider=lambda _channel: None)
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
            secret_store=WindowsEnvironmentSecretStore(_EmptyEnvironment()),
            vanilla_catalog=VanillaCatalog.from_json(_CATALOG_PATH),
            security_state=security,
            trial_access_service=trial,
        )
    )
    bootstrap = client.post(
        "/session/bootstrap",
        json={"launchToken": security.issue_launch_token()},
        headers={"Host": "testserver"},
    )
    assert bootstrap.status_code == 204
    return Studio(
        client=client,
        workspace=workspace,
        trial=trial,
        headers={"Host": "testserver"},
        mutation={
            "Host": "testserver",
            "Origin": "http://testserver",
            "X-PTS-CSRF": bootstrap.headers["x-pts-csrf"],
        },
    )


def _png(size: tuple[int, int], color: tuple[int, int, int, int], mode: str = "RGBA") -> bytes:
    output = io.BytesIO()
    Image.new(mode, size, color).save(output, format="PNG")
    return output.getvalue()


def _icon_b64(image: Image.Image | None = None) -> str:
    if image is None:
        image = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
        for x in range(4, 12):
            for y in range(5, 11):
                image.putpixel((x, y), (201, 59, 43, 255))
    output = io.BytesIO()
    image.save(output, format="PNG")
    return base64.b64encode(output.getvalue()).decode("ascii")


def _presentation() -> dict[str, Any]:
    return {
        "displayName": "桂花乌龙奶茶",
        "internalName": "OsmanthusOolongTea",
        "categoryLabel": "饮品",
        "description": "清香的乌龙茶底配上桂花蜜，适合秋天的鹈鹕镇午后。",
        "tags": ["fall"],
    }


def _gameplay(**overrides: Any) -> dict[str, Any]:
    gameplay: dict[str, Any] = {
        "ingredients": [
            {
                "itemId": "256",
                "displayName": "Tomato",
                "quantity": 1,
                "mappingReason": "catalog selection",
                "catalogVersion": _CATALOG_VERSION,
            }
        ],
        "recovery": {"edibility": 40},
        "sellPrice": 220,
        "isDrink": True,
        "buff": {
            "id": "osmanthus_focus",
            "durationMinutes": 120,
            "isDebuff": False,
            "attributes": {"speed": 1, "maxStamina": 30},
        },
    }
    gameplay.update(overrides)
    return gameplay


def _create_blueprint(studio: Studio) -> dict[str, Any]:
    upload = studio.client.post(
        "/api/v1/assets/images",
        headers=studio.mutation,
        files={"file": ("cover.png", _png((64, 48), (230, 200, 150, 255), "RGBA"), "image/png")},
    )
    assert upload.status_code == 201, upload.text
    created = studio.client.post(
        "/api/v1/drafts",
        headers=studio.mutation,
        json={
            "mode": "BLUEPRINT",
            "language": "zh-CN",
            "source": {"originalImageAssetId": upload.json()["assetId"]},
        },
    )
    assert created.status_code == 201, created.text
    return created.json()


def _patch(studio: Studio, draft: dict[str, Any], **gameplay: Any) -> Any:
    return studio.client.patch(
        f"/api/v1/drafts/{draft['draftId']}",
        headers=studio.mutation,
        json={
            "expectedRevision": draft["revision"],
            "presentation": _presentation(),
            "gameplay": _gameplay(**gameplay),
        },
    )


def _local_visuals(studio: Studio, draft: dict[str, Any], icon_b64: str | None = None) -> Any:
    return studio.client.post(
        f"/api/v1/drafts/{draft['draftId']}/blueprint/local-visuals",
        headers=studio.mutation,
        json={
            "expectedRevision": draft["revision"],
            "icon16PngBase64": icon_b64 if icon_b64 is not None else _icon_b64(),
            "language": "zh-CN",
        },
    )


def _archive(studio: Studio, draft_id: str, key: str) -> Any:
    return studio.client.post(
        f"/api/v1/drafts/{draft_id}/archive",
        headers={**studio.mutation, "Idempotency-Key": key},
    )


def _staged_attempts(workspace: WorkspacePaths) -> list[Path]:
    return [path for path in workspace.root.rglob("attempt-*") if path.is_dir()]


def test_zero_token_blueprint_runs_to_exported_mod_without_any_key_or_trial(
    studio: Studio,
) -> None:
    assert studio.trial.available is False
    trial_state_before = studio.trial.state_path.read_bytes() if studio.trial.state_path.exists() else None

    # respx blocks every outbound httpx request: any provider call would fail the test.
    with respx.mock(assert_all_called=False) as outbound:
        draft = _create_blueprint(studio)
        patched = _patch(studio, draft)
        assert patched.status_code == 200, patched.text

        applied = _local_visuals(studio, patched.json())
        assert applied.status_code == 200, applied.text
        body = applied.json()
        assert body["status"] == "REVIEWABLE"
        assert body["revision"] == patched.json()["revision"] + 1
        visuals = body["visuals"]
        assert visuals["sourceRevision"] == body["revision"]
        assert visuals["promptVersion"] == "local-pixel-icon-only-v2"
        assert visuals["icon16AssetId"] == visuals["iconSourceAssetId"]
        assert visuals["previewAssetId"] is None
        assert body["provenance"]["generationSource"] == "USER_AUTHORED"
        assert body["provenance"]["imageModel"] is None
        assert body["provenance"]["cacheEligibility"] is False
        assert len(list(studio.workspace.assets_dir.rglob("*.png"))) == 2

        icon = studio.client.get(
            f"/api/v1/assets/{visuals['icon16AssetId']}", headers=studio.headers
        )
        assert icon.status_code == 200
        with Image.open(io.BytesIO(icon.content)) as image:
            assert image.size == (16, 16)
            assert image.mode == "RGBA"

        archived = _archive(studio, body["draftId"], "zero-token-archive")
        assert archived.status_code == 201, archived.text
        dish_id = archived.json()["dishId"]

        export = studio.client.post(
            "/api/v1/exports",
            headers={**studio.mutation, "Idempotency-Key": "zero-token-export"},
            json={
                "dishIds": [dish_id],
                "packDisplayName": "家庭菜单",
                "packSlug": "ZeroTokenPack",
                "version": "1.0.0",
                "description": "0 Token 料理蓝图导出。",
                "language": "zh-CN",
            },
        )
        assert export.status_code == 201, export.text
        record = export.json()
        assert record["status"] == "SUCCEEDED", record
        download = studio.client.get(
            f"/api/v1/exports/{record['exportId']}/download", headers=studio.headers
        )
        assert download.status_code == 200
        with zipfile.ZipFile(io.BytesIO(download.content)) as archive_zip:
            names = archive_zip.namelist()
            root = names[0].partition("/")[0]
            content = json.loads(archive_zip.read(f"{root}/content.json"))
            assert f"{root}/assets/objects.png" in names
        assert "OsmanthusOolongTea" in json.dumps(content)

        assert outbound.calls.call_count == 0

    assert _staged_attempts(studio.workspace) == []
    trial_state_after = studio.trial.state_path.read_bytes() if studio.trial.state_path.exists() else None
    assert trial_state_after == trial_state_before


@pytest.mark.parametrize(
    "icon",
    [
        Image.new("RGBA", (32, 32), (200, 0, 0, 255)),
        Image.new("RGBA", (16, 15), (200, 0, 0, 255)),
        Image.new("RGBA", (16, 16), (0, 0, 0, 0)),
    ],
    ids=["32x32", "16x15", "fully-transparent"],
)
def test_local_visuals_rejects_invalid_pixel_icons(studio: Studio, icon: Image.Image) -> None:
    patched = _patch(studio, _create_blueprint(studio)).json()

    response = _local_visuals(studio, patched, _icon_b64(icon))

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "PTS_PIXEL_ICON_INVALID"


@pytest.mark.parametrize("payload", ["not-base64!!", base64.b64encode(b"GIF89a").decode()])
def test_local_visuals_rejects_non_png_payloads(studio: Studio, payload: str) -> None:
    patched = _patch(studio, _create_blueprint(studio)).json()

    response = _local_visuals(studio, patched, payload)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "PTS_PIXEL_ICON_INVALID"


def test_zero_sell_price_is_saved_but_blocks_local_visuals(studio: Studio) -> None:
    patched = _patch(studio, _create_blueprint(studio), sellPrice=0)
    assert patched.status_code == 200, patched.text

    response = _local_visuals(studio, patched.json())

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "PTS_BLUEPRINT_GAMEPLAY_INVALID"
    assert "PTS_VALIDATION_SELL_PRICE_OUT_OF_BOUNDS" in error["details"]["issueCodes"]


@pytest.mark.parametrize(
    "gameplay",
    [
        {"sellPrice": 99999},
        {
            "buff": {
                "id": "too_fast",
                "durationMinutes": 120,
                "isDebuff": False,
                "attributes": {"speed": 11},
            }
        },
        {
            "buff": {
                "id": "too_strong",
                "durationMinutes": 120,
                "isDebuff": False,
                "attributes": {"maxStamina": 201},
            }
        },
        {
            "buff": {
                "id": "odd_duration",
                "durationMinutes": 125,
                "isDebuff": False,
                "attributes": {"speed": 1},
            }
        },
        {
            "ingredients": [
                {
                    "itemId": item_id,
                    "displayName": item_id,
                    "quantity": 1,
                    "mappingReason": "catalog selection",
                    "catalogVersion": _CATALOG_VERSION,
                }
                for item_id in ("256", "248", "24", "188", "190", "192")
            ]
        },
    ],
    ids=["sell-99999", "speed-11", "max-stamina-201", "duration-125", "six-ingredients"],
)
def test_out_of_bounds_blueprint_input_is_rejected(
    studio: Studio, gameplay: dict[str, Any]
) -> None:
    response = _patch(studio, _create_blueprint(studio), **gameplay)

    assert response.status_code == 422


def test_blueprint_input_accepts_new_upper_bounds(studio: Studio) -> None:
    response = _patch(
        studio,
        _create_blueprint(studio),
        buff={
            "id": "magnet",
            "durationMinutes": 1440,
            "isDebuff": False,
            "attributes": {"maxStamina": 200, "magneticRadius": 256, "luckLevel": 10},
        },
    )

    assert response.status_code == 200, response.text


def test_local_visuals_requires_saved_fields_and_current_revision(studio: Studio) -> None:
    draft = _create_blueprint(studio)

    incomplete = _local_visuals(studio, draft)
    assert incomplete.status_code == 422
    assert incomplete.json()["error"]["code"] == "PTS_BLUEPRINT_LOCAL_VISUALS_INCOMPLETE"

    patched = _patch(studio, draft).json()
    stale = _local_visuals(studio, {**patched, "revision": patched["revision"] - 1})
    assert stale.status_code == 409


def _archived_dish(
    studio: Studio, *, with_preview: bool = False
) -> tuple[str, dict[str, Any]]:
    patched = _patch(studio, _create_blueprint(studio)).json()
    applied = _local_visuals(studio, patched).json()
    if with_preview:
        asset = FileAssetStore(studio.workspace).put(
            _png((48, 48), (230, 200, 150, 255)),
            AssetMetadata(
                kind=AssetKind.PREVIEW, media_type=MediaType.PNG,
                file_extension=".png", width=48, height=48,
            ),
        )
        drafts = DraftRepository(studio.workspace)
        draft = drafts.get(UUID(applied["draftId"]))
        assert draft.visuals is not None
        updated = draft.model_copy(
            update={"visuals": draft.visuals.model_copy(update={"preview_asset_id": asset.asset_id})}
        )
        drafts.control_write(updated, expected_revision=draft.revision, expected_attempt_id=None)
        applied["visuals"]["previewAssetId"] = str(asset.asset_id)
    archived = _archive(studio, applied["draftId"], f"clone-src-{applied['draftId']}")
    assert archived.status_code == 201, archived.text
    return archived.json()["dishId"], applied


def test_clone_blueprint_creates_independent_reviewable_draft(studio: Studio) -> None:
    dish_id, source_draft = _archived_dish(studio)
    archive_path = studio.workspace.cookbook_dir / dish_id / "record.json"
    archive_bytes = archive_path.read_bytes()

    cloned = studio.client.post(
        f"/api/v1/cookbook/{dish_id}/clone-blueprint", headers=studio.mutation
    )

    assert cloned.status_code == 201, cloned.text
    clone = cloned.json()
    assert clone["draftId"] != source_draft["draftId"]
    assert clone["mode"] == "BLUEPRINT"
    assert clone["baseTemplateVersion"] == "blueprint-v1"
    assert clone["status"] == "REVIEWABLE"
    assert clone["revision"] == 1
    assert clone["presentation"]["displayName"] == "桂花乌龙奶茶"
    assert clone["presentation"]["gusComment"] is None
    assert clone["gameplay"]["sellPrice"] == 220
    assert clone["visuals"]["icon16AssetId"] == source_draft["visuals"]["icon16AssetId"]
    assert clone["visuals"]["previewAssetId"] == source_draft["visuals"]["previewAssetId"]
    assert clone["visuals"]["sourceRevision"] == 1
    assert (
        clone["source"]["originalImageAssetId"]
        == source_draft["source"]["originalImageAssetId"]
    )

    # Editing, regenerating visuals and deleting the clone never touch the dish.
    edited = studio.client.patch(
        f"/api/v1/drafts/{clone['draftId']}",
        headers=studio.mutation,
        json={
            "expectedRevision": clone["revision"],
            "presentation": {**_presentation(), "displayName": "改良版奶茶"},
        },
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["status"] == "STALE_PREVIEW"
    redrawn = _local_visuals(studio, edited.json())
    assert redrawn.status_code == 200, redrawn.text
    discarded = studio.client.post(
        f"/api/v1/drafts/{clone['draftId']}/discard", headers=studio.mutation
    )
    assert discarded.status_code == 204

    assert archive_path.read_bytes() == archive_bytes
    detail = studio.client.get(f"/api/v1/cookbook/{dish_id}", headers=studio.headers)
    assert detail.status_code == 200
    assert detail.json()["displayName"] == "桂花乌龙奶茶"
    for asset_id in (
        source_draft["visuals"]["icon16AssetId"],
        source_draft["source"]["originalImageAssetId"],
    ):
        asset = studio.client.get(f"/api/v1/assets/{asset_id}", headers=studio.headers)
        assert asset.status_code == 200


def test_two_image_archive_keeps_original_photo_after_source_draft_is_gone(studio: Studio) -> None:
    dish_id, source_draft = _archived_dish(studio)
    DraftRepository(studio.workspace).delete(UUID(source_draft["draftId"]))
    original_id = source_draft["source"]["originalImageAssetId"]

    cloned = studio.client.post(
        f"/api/v1/cookbook/{dish_id}/clone-blueprint", headers=studio.mutation
    )
    detail = studio.client.get(f"/api/v1/cookbook/{dish_id}", headers=studio.headers)
    assert detail.json()["originalImageAssetId"] == original_id
    assert cloned.status_code == 201, cloned.text
    assert cloned.json()["source"]["originalImageAssetId"] == original_id


def test_clone_falls_back_to_preview_when_original_photo_is_gone(studio: Studio) -> None:
    dish_id, source_draft = _archived_dish(studio, with_preview=True)
    FileAssetStore(studio.workspace).delete(UUID(source_draft["source"]["originalImageAssetId"]))

    cloned = studio.client.post(
        f"/api/v1/cookbook/{dish_id}/clone-blueprint", headers=studio.mutation
    )

    assert cloned.status_code == 201, cloned.text
    cover_id = cloned.json()["source"]["originalImageAssetId"]
    assert cover_id != source_draft["source"]["originalImageAssetId"]
    cover = studio.client.get(f"/api/v1/assets/{cover_id}", headers=studio.headers)
    preview = studio.client.get(
        f"/api/v1/assets/{source_draft['visuals']['previewAssetId']}", headers=studio.headers
    )
    assert cover.content == preview.content


def test_clone_unknown_dish_returns_404(studio: Studio) -> None:
    response = studio.client.post(
        "/api/v1/cookbook/7c9e6679-7425-40de-944b-e07fc1f90ae7/clone-blueprint",
        headers=studio.mutation,
    )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "PTS_COOKBOOK_NOT_FOUND"


def test_pixel_studio_manifest_and_sprites(studio: Studio) -> None:
    manifest = studio.client.get("/api/v1/pixel-studio/manifest", headers=studio.headers)

    assert manifest.status_code == 200
    body = manifest.json()
    assert body["canvasSize"] == 16
    assert [category["id"] for category in body["categories"]] == [
        "vessels",
        "fillings",
        "toppings",
    ]
    assert sum(len(category["items"]) for category in body["categories"]) == 38
    # Reward stickers (Art Pack A5) and achievement stickers (Art Pack A6 /
    # Tech Pack T7C) are listed only once their PNGs exist; the T3 rare-fish
    # stickers are never exposed again (Tech Pack T3B).
    reward_ids = {
        "reward-golden-star",
        "reward-pearl-glaze",
        "reward-legend-crown",
        "reward-iridium-sparkle",
        "ach-wax-seal",
        "ach-chef-hat",
        "ach-heart-garnish",
        "ach-stardrop-gem",
        "ach-forest-leaf",
        "ach-kitchen-spark",
    }
    assert {sticker["id"] for sticker in body["unlockedStickers"]} <= reward_ids
    assert not any(sticker["unlocked"] for sticker in body["unlockedStickers"])
    first = body["categories"][0]["items"][0]
    sprite = studio.client.get(first["spriteUrl"], headers=studio.headers)
    assert sprite.status_code == 200
    assert sprite.headers["content-type"] == "image/png"
    with Image.open(io.BytesIO(sprite.content)) as image:
        assert image.size == (16, 16)
    for listed in body["unlockedStickers"]:
        sticker = studio.client.get(listed["spriteUrl"], headers=studio.headers)
        assert sticker.status_code == 200


def test_pixel_studio_ignores_corrupt_fishing_stats(studio: Studio) -> None:
    (studio.workspace.app_state_dir / "fishing-stats.json").write_text(
        "{not json", encoding="utf-8"
    )

    response = studio.client.get("/api/v1/pixel-studio/manifest", headers=studio.headers)

    assert response.status_code == 200
    assert not any(sticker["unlocked"] for sticker in response.json()["unlockedStickers"])


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/pixel-studio/sprites/vessels/not-a-real-item",
        "/api/v1/pixel-studio/sprites/secrets/plate-ivory",
        "/api/v1/pixel-studio/sprites/vessels/..%2F..%2Fmanifest",
        "/api/v1/pixel-studio/sprites/stickers/fish-carp",
        "/api/v1/pixel-studio/sprites/stickers/fish-pufferfish",
        "/api/v1/pixel-studio/sprites/stickers/fish-legend",
    ],
)
def test_pixel_studio_sprite_lookup_is_whitelisted(studio: Studio, path: str) -> None:
    response = studio.client.get(path, headers=studio.headers)

    assert response.status_code == 404
