"""Tech Pack T5B: first-start seeding, sample restore and 0-Token sample drafts."""

from __future__ import annotations

import io
import json
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from pelican_town_specials.api.app import create_app
from pelican_town_specials.api.security import SecurityConfig, SecurityState
from pelican_town_specials.application.trial import TrialAccessService
from pelican_town_specials.persistence.canonical_registry import SQLiteCanonicalRegistry
from pelican_town_specials.persistence.workspace import WorkspacePaths

SAMPLE_IDS = ("sample_blueberry_tiramisu", "sample_blue_hawaii", "sample_burrata_salad")


@dataclass
class App:
    client: TestClient
    workspace: WorkspacePaths
    headers: dict[str, str]
    mutation: dict[str, str]

    def get(self, path: str) -> Any:
        response = self.client.get(path, headers=self.headers)
        assert response.status_code == 200, response.text
        return response.json()

    def post(self, path: str, body: object | None = None, *, status: int = 200, **headers: str) -> Any:
        response = self.client.post(path, json=body, headers={**self.mutation, **headers})
        assert response.status_code == status, response.text
        return response.json() if response.content else None


def _start(root: Path, *, seed: bool = True, onboarding_dir: Path | None = None) -> App:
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
            seed_onboarding=seed,
            onboarding_dir=onboarding_dir,
        )
    )
    bootstrap = client.post(
        "/session/bootstrap",
        json={"launchToken": security.issue_launch_token()},
        headers={"Host": "testserver"},
    )
    assert bootstrap.status_code == 204
    return App(
        client=client,
        workspace=workspace,
        headers={"Host": "testserver"},
        mutation={
            "Host": "testserver",
            "Origin": "http://testserver",
            "X-PTS-CSRF": bootstrap.headers["x-pts-csrf"],
        },
    )


def _cookbook(app: App) -> list[dict[str, Any]]:
    return list(app.get("/api/v1/cookbook")["items"])


def _menus(app: App) -> list[dict[str, Any]]:
    return list(app.get("/api/v1/menus")["items"])


def _assert_valid_mod(app: App, export: dict[str, Any]) -> None:
    assert export["status"] == "SUCCEEDED", export
    download = app.client.get(f"/api/v1/exports/{export['exportId']}/download", headers=app.headers)
    assert download.status_code == 200
    with zipfile.ZipFile(io.BytesIO(download.content)) as mod:
        assert mod.testzip() is None
        assert any(name.endswith("content.json") for name in mod.namelist())


def test_first_start_seeds_six_dishes_and_two_menus_once(tmp_path: Path) -> None:
    app = _start(tmp_path / "ws")

    dishes = _cookbook(app)
    assert len(dishes) == 6
    assert {dish["origin"] for dish in dishes} == {"SEEDED"}
    with_preview = [dish for dish in dishes if dish["previewAssetId"]]
    assert len(with_preview) == 3  # Star9ucks: three pictures
    assert all(dish["originalImageAssetId"] and dish["icon16AssetId"] for dish in dishes)
    names = {dish["displayName"] for dish in dishes}
    assert "芝芝多肉紫提苦茶" in names

    menus = _menus(app)
    assert sorted(menu["menuSlug"] for menu in menus) == ["kutea-menu", "star9ucks-menu"]
    assert {menu["origin"] for menu in menus} == {"SEEDED"}
    assert all(menu["itemCount"] == 3 for menu in menus)
    kutea = next(menu for menu in menus if menu["menuSlug"] == "kutea-menu")
    detail = app.get(f"/api/v1/menus/{kutea['menuId']}")
    assert detail["templateId"] == "kutea-scroll"
    assert all(item["dish"] is not None and item["dish"]["previewAssetId"] is None for item in detail["items"])

    state = json.loads((app.workspace.app_state_dir / "onboarding-state.json").read_text(encoding="utf-8"))
    assert state["schemaVersion"] == 1
    assert state["seedVersion"] == "v2-star9ucks-kutea-1"
    assert len(state["seededDishIds"]) == 6 and len(state["seededMenuIds"]) == 2
    assert SQLiteCanonicalRegistry(app.workspace).count_valid() == 0

    # A seeded menu goes straight into the game.
    star = next(menu for menu in menus if menu["menuSlug"] == "star9ucks-menu")
    export = app.post(
        f"/api/v1/menus/{star['menuId']}/export-mod", {}, status=201, **{"Idempotency-Key": "seed-menu"}
    )
    _assert_valid_mod(app, export)


def test_deleted_samples_stay_deleted_until_restored(tmp_path: Path) -> None:
    app = _start(tmp_path / "ws")
    victim = _cookbook(app)[0]
    deleted = app.client.delete(f"/api/v1/cookbook/{victim['dishId']}", headers=app.mutation)
    assert deleted.status_code in {200, 204}
    menu = _menus(app)[0]
    assert app.client.delete(f"/api/v1/menus/{menu['menuId']}", headers=app.mutation).status_code == 204

    restarted = _start(tmp_path / "ws")
    assert len(_cookbook(restarted)) == 5
    assert len(_menus(restarted)) == 1

    restored = restarted.post("/api/v1/onboarding/restore-samples", {"language": "zh-CN"})
    assert restored == {"restoredDishCount": 1, "restoredMenuCount": 1}
    assert len(_cookbook(restarted)) == 6
    assert len(_menus(restarted)) == 2
    # The surviving seeded menu points at the restored copy, not the deleted dish.
    for summary in _menus(restarted):
        detail = restarted.get(f"/api/v1/menus/{summary['menuId']}")
        assert all(item["dish"] is not None for item in detail["items"])

    again = restarted.post("/api/v1/onboarding/restore-samples")
    assert again == {"restoredDishCount": 0, "restoredMenuCount": 0}
    assert len(_cookbook(restarted)) == 6
    assert SQLiteCanonicalRegistry(restarted.workspace).count_valid() == 0


def test_seeding_is_off_without_the_flag_and_fail_open_without_resources(tmp_path: Path) -> None:
    plain = _start(tmp_path / "plain", seed=False)
    assert _cookbook(plain) == []
    assert not (plain.workspace.app_state_dir / "onboarding-state.json").exists()

    bare = _start(tmp_path / "bare", onboarding_dir=tmp_path / "missing")
    assert _cookbook(bare) == []
    assert bare.client.get("/api/v1/onboarding/precached-samples", headers=bare.headers).json() == {"items": []}
    response = bare.client.post("/api/v1/onboarding/restore-samples", json={}, headers=bare.mutation)
    assert response.status_code == 503


def test_precached_samples_are_listed_with_photos(tmp_path: Path) -> None:
    app = _start(tmp_path / "ws", seed=False)

    zh = app.get("/api/v1/onboarding/precached-samples?language=zh-CN")["items"]
    en = app.get("/api/v1/onboarding/precached-samples?language=en-US")["items"]

    assert [item["sampleId"] for item in zh] == list(SAMPLE_IDS)
    assert all(item["hasPreview"] for item in zh)
    assert zh[0]["displayName"] != en[0]["displayName"]
    photo = app.client.get(zh[0]["photoUrl"], headers=app.headers)
    assert photo.status_code == 200 and photo.headers["content-type"] == "image/png"
    for bad in ("..%2Fseed-pack", "unknown", "sample_blue_hawaii%2F..%2F..%2Fprovenance"):
        assert app.client.get(
            f"/api/v1/onboarding/precached-samples/{bad}/photo", headers=app.headers
        ).status_code == 404


@pytest.mark.parametrize("sample_id", SAMPLE_IDS)
@pytest.mark.parametrize("generate_preview", [True, False])
def test_sample_drafts_cost_nothing_and_reach_the_game(
    tmp_path: Path, sample_id: str, generate_preview: bool
) -> None:
    workspace = WorkspacePaths.create(tmp_path / "ws")
    # No API key anywhere and both base attempts already used up.
    (workspace.app_state_dir / "trial-state.json").write_text(
        json.dumps(
            {
                "schemaVersion": 5,
                "enabled": True,
                "consumedAttempts": 2,
                "bonusAttempts": 0,
                "bonusGrants": [],
                "reservations": [],
                "committedAttempts": {},
                "providerPreference": "TRIAL_FIRST",
            }
        ),
        encoding="utf-8",
    )
    app = _start(tmp_path / "ws", seed=False)
    trial_before = (workspace.app_state_dir / "trial-state.json").read_bytes()

    draft = app.post(
        f"/api/v1/onboarding/precached-samples/{sample_id}/create-draft",
        {"language": "en-US", "generatePreview": generate_preview},
        status=201,
    )

    assert draft["status"] == "REVIEWABLE"
    assert draft["mode"] == "ASK_GUS"
    assert draft["provenance"]["generationSource"] == "CACHE_REUSED"
    assert draft["provenance"]["cacheEligibility"] is False
    assert (draft["visuals"]["previewAssetId"] is not None) is generate_preview
    icon = app.client.get(f"/api/v1/assets/{draft['visuals']['icon16AssetId']}", headers=app.headers)
    with Image.open(io.BytesIO(icon.content)) as image:
        assert image.size == (16, 16)

    archived = app.post(
        f"/api/v1/drafts/{draft['draftId']}/archive", status=201, **{"Idempotency-Key": f"keep-{sample_id}"}
    )
    export = app.post(
        "/api/v1/exports",
        {
            "dishIds": [archived["dishId"]],
            "packDisplayName": "Sample",
            "packSlug": "SampleMenu",
            "version": "1.0.0",
            "description": "Sample dish",
            "language": "en-US",
        },
        status=201,
        **{"Idempotency-Key": f"export-{sample_id}"},
    )
    _assert_valid_mod(app, export)

    trial = app.get("/api/v1/settings/provider/trial")
    assert trial["remaining"] == 0
    assert (workspace.app_state_dir / "trial-state.json").read_bytes() == trial_before
    assert SQLiteCanonicalRegistry(app.workspace).count_valid() == 0


def test_unknown_samples_are_rejected(tmp_path: Path) -> None:
    app = _start(tmp_path / "ws", seed=False)
    response = app.client.post(
        "/api/v1/onboarding/precached-samples/not-a-sample/create-draft",
        json={"language": "zh-CN", "generatePreview": False},
        headers=app.mutation,
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "PTS_ONBOARDING_SAMPLE_NOT_FOUND"
