"""Tech Pack T3B: fishing tally API and reward-sticker unlocks in the pixel studio."""

from __future__ import annotations

import io
import json
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from pelican_town_specials.api.app import create_app
from pelican_town_specials.api.security import SecurityConfig, SecurityState
from pelican_town_specials.application.fishing import FishingService
from pelican_town_specials.application.pixel_studio import (
    PIXEL_STUDIO_DIR,
    PixelStudioService,
)
from pelican_town_specials.application.trial import TrialAccessService
from pelican_town_specials.domain.fishing import REWARD_STICKER_IDS
from pelican_town_specials.persistence.fishing_stats import (
    FISHING_STATS_FILE,
    FishingStatsStore,
)
from pelican_town_specials.persistence.workspace import WorkspacePaths

_REPO_ROOT = Path(__file__).resolve().parents[3]


@dataclass
class Pond:
    client: TestClient
    stats_path: Path
    library: Path
    headers: dict[str, str]
    mutation: dict[str, str]

    def catch(self, species: str, gold: int = 30, *, perfect: bool = False) -> Any:
        response = self.client.post(
            "/api/v1/fishing/catches",
            json={"speciesId": species, "goldEarned": gold, "perfect": perfect},
            headers=self.mutation,
        )
        assert response.status_code == 200, response.text
        return response.json()

    def manifest_stickers(self) -> dict[str, bool]:
        response = self.client.get("/api/v1/pixel-studio/manifest", headers=self.headers)
        assert response.status_code == 200
        return {sticker["id"]: sticker["unlocked"] for sticker in response.json()["unlockedStickers"]}


def _sticker_png() -> bytes:
    output = io.BytesIO()
    Image.new("RGBA", (16, 16), (244, 200, 82, 255)).save(output, format="PNG")
    return output.getvalue()


def _make_library(tmp_path: Path, sticker_ids: tuple[str, ...]) -> Path:
    library = tmp_path / "pixel-studio"
    shutil.copytree(_REPO_ROOT / PIXEL_STUDIO_DIR, library)
    stickers = library / "stickers"
    for stale in stickers.glob("reward-*.png"):
        stale.unlink()
    (stickers / "manifest.json").unlink(missing_ok=True)
    # The T3 rare-fish files may still be on disk; they must never be exposed.
    (stickers / "fish-pufferfish.png").write_bytes(_sticker_png())
    for sticker_id in sticker_ids:
        (stickers / f"{sticker_id}.png").write_bytes(_sticker_png())
    return library


def _open_pond(tmp_path: Path, sticker_ids: tuple[str, ...] = REWARD_STICKER_IDS) -> Pond:
    workspace = WorkspacePaths.create(tmp_path / "workspace")
    library = _make_library(tmp_path, sticker_ids)
    stats_path = workspace.app_state_dir / FISHING_STATS_FILE
    fishing = FishingService(FishingStatsStore(stats_path))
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
            fishing_service=fishing,
            pixel_studio_service=PixelStudioService(
                library_dir=library,
                unlocked_sticker_ids=fishing.unlocked_sticker_ids,
            ),
        )
    )
    bootstrap = client.post(
        "/session/bootstrap",
        json={"launchToken": security.issue_launch_token()},
        headers={"Host": "testserver"},
    )
    assert bootstrap.status_code == 204
    return Pond(
        client=client,
        stats_path=stats_path,
        library=library,
        headers={"Host": "testserver"},
        mutation={
            "Host": "testserver",
            "Origin": "http://testserver",
            "X-PTS-CSRF": bootstrap.headers["x-pts-csrf"],
        },
    )


@pytest.fixture
def pond(tmp_path: Path) -> Pond:
    return _open_pond(tmp_path)


def test_stats_start_empty_without_a_file(pond: Pond) -> None:
    response = pond.client.get("/api/v1/fishing/stats", headers=pond.headers)

    assert response.status_code == 200
    assert response.json() == {
        "schemaVersion": 1,
        "totalFishCaught": 0,
        "totalGoldEarned": 0,
        "bestCatchGold": 0,
        "bestCatchSpeciesId": None,
        "caughtSpeciesIds": [],
        "unlockedStickerIds": [],
    }
    assert not pond.stats_path.exists()


def test_catches_accumulate_atomically_on_disk(pond: Pond) -> None:
    pond.catch("carp", 30)
    result = pond.catch("rainbow-trout", 81, perfect=True)
    pond.catch("sunfish", 38)

    assert result["newlyUnlockedStickerIds"] == []
    stats = pond.client.get("/api/v1/fishing/stats", headers=pond.headers).json()
    assert stats["totalFishCaught"] == 3
    assert stats["totalGoldEarned"] == 149
    assert stats["bestCatchGold"] == 81
    assert stats["bestCatchSpeciesId"] == "rainbow-trout"
    assert stats["caughtSpeciesIds"] == ["sunfish", "carp", "rainbow-trout"]
    on_disk = json.loads(pond.stats_path.read_text(encoding="utf-8"))
    assert on_disk == stats
    # atomic_write_json keeps the previous version as a backup.
    assert pond.stats_path.with_suffix(".json.bak").exists()
    assert not list(pond.stats_path.parent.glob(".fishing-stats.json.*.tmp"))


@pytest.mark.parametrize(
    ("species", "sticker"),
    [
        ("pufferfish", "reward-golden-star"),
        ("lava-eel", "reward-pearl-glaze"),
        ("legend", "reward-legend-crown"),
    ],
)
def test_first_rare_catch_unlocks_its_reward_sticker(
    pond: Pond, species: str, sticker: str
) -> None:
    first = pond.catch(species, 200)
    again = pond.catch(species, 200)

    assert first["newlyUnlockedStickerIds"] == [sticker]
    assert first["stats"]["unlockedStickerIds"] == [sticker]
    assert again["newlyUnlockedStickerIds"] == []
    assert pond.manifest_stickers()[sticker] is True


def test_ten_catches_unlock_the_iridium_sparkle(pond: Pond) -> None:
    for _ in range(9):
        assert pond.catch("sardine", 40)["newlyUnlockedStickerIds"] == []

    tenth = pond.catch("legend", 6250, perfect=True)

    assert tenth["newlyUnlockedStickerIds"] == ["reward-legend-crown", "reward-iridium-sparkle"]
    assert tenth["stats"]["totalFishCaught"] == 10
    assert tenth["stats"]["bestCatchSpeciesId"] == "legend"
    assert pond.manifest_stickers() == {
        "reward-golden-star": False,
        "reward-pearl-glaze": False,
        "reward-legend-crown": True,
        "reward-iridium-sparkle": True,
    }


@pytest.mark.parametrize(
    "body",
    [
        {"speciesId": "goldfish", "goldEarned": 30, "perfect": False},
        {"speciesId": "carp", "goldEarned": 0, "perfect": False},
        {"speciesId": "carp", "goldEarned": 10_001, "perfect": False},
        {"speciesId": "carp", "goldEarned": "30", "perfect": False},
        {"speciesId": "carp", "goldEarned": 30},
        {"speciesId": "carp", "goldEarned": 30, "perfect": False, "unlock": "x"},
    ],
)
def test_invalid_catches_are_rejected(pond: Pond, body: dict[str, Any]) -> None:
    response = pond.client.post("/api/v1/fishing/catches", json=body, headers=pond.mutation)

    assert response.status_code == 422
    assert not pond.stats_path.exists()


def test_catch_requires_the_mutation_csrf_header(pond: Pond) -> None:
    response = pond.client.post(
        "/api/v1/fishing/catches",
        json={"speciesId": "carp", "goldEarned": 30, "perfect": False},
        headers=pond.headers,
    )

    assert response.status_code in {401, 403}
    assert not pond.stats_path.exists()


def test_corrupt_stats_fail_open_and_reset(pond: Pond) -> None:
    pond.stats_path.write_text("{not json", encoding="utf-8")

    stats = pond.client.get("/api/v1/fishing/stats", headers=pond.headers)
    assert stats.status_code == 200
    assert stats.json()["totalFishCaught"] == 0
    assert not any(pond.manifest_stickers().values())

    result = pond.catch("pufferfish", 250)
    assert result["stats"]["totalFishCaught"] == 1
    assert result["newlyUnlockedStickerIds"] == ["reward-golden-star"]


def test_corrupt_stats_recover_from_the_backup(pond: Pond) -> None:
    pond.catch("lava-eel", 700)
    pond.catch("carp", 30)
    pond.stats_path.write_text("[]", encoding="utf-8")

    stats = pond.client.get("/api/v1/fishing/stats", headers=pond.headers).json()

    # The .bak holds the tally before the last catch.
    assert stats["totalFishCaught"] == 1
    assert stats["unlockedStickerIds"] == ["reward-pearl-glaze"]


def test_hand_edited_unknown_ids_are_dropped(pond: Pond) -> None:
    pond.stats_path.write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "totalFishCaught": 2,
                "unlockedStickerIds": ["reward-pearl-glaze", "fish-legend", "reward-x", 7],
                "caughtSpeciesIds": ["lava-eel", "goldfish"],
            }
        ),
        encoding="utf-8",
    )

    stats = pond.client.get("/api/v1/fishing/stats", headers=pond.headers).json()

    assert stats["unlockedStickerIds"] == ["reward-pearl-glaze"]
    assert stats["caughtSpeciesIds"] == ["lava-eel"]
    assert pond.manifest_stickers()["reward-pearl-glaze"] is True


def test_manifest_lists_reward_stickers_and_never_the_old_fish(pond: Pond) -> None:
    body = pond.client.get("/api/v1/pixel-studio/manifest", headers=pond.headers).json()

    stickers = body["unlockedStickers"]
    assert [sticker["id"] for sticker in stickers] == list(REWARD_STICKER_IDS)
    assert stickers[0]["labelZh"] == "垂钓金星奖章"
    assert stickers[0]["unlockHintZh"] == "首次钓到鼓鼓河豚解锁"
    assert stickers[3]["unlockHintEn"] == "Catch 10 fish in total"
    sprite = pond.client.get(stickers[0]["spriteUrl"], headers=pond.headers)
    assert sprite.status_code == 200
    old = pond.client.get(
        "/api/v1/pixel-studio/sprites/stickers/fish-pufferfish", headers=pond.headers
    )
    assert old.status_code == 404


def test_missing_reward_pngs_are_skipped_without_errors(tmp_path: Path) -> None:
    pond = _open_pond(tmp_path, sticker_ids=("reward-pearl-glaze",))

    assert pond.manifest_stickers() == {"reward-pearl-glaze": False}
    missing = pond.client.get(
        "/api/v1/pixel-studio/sprites/stickers/reward-golden-star", headers=pond.headers
    )
    assert missing.status_code == 404
    # Catching still records the unlock so the sticker appears once the art lands.
    assert pond.catch("pufferfish", 200)["newlyUnlockedStickerIds"] == ["reward-golden-star"]


def test_sticker_manifest_overrides_labels_and_files(tmp_path: Path) -> None:
    pond = _open_pond(tmp_path, sticker_ids=())
    stickers = pond.library / "stickers"
    (stickers / "crown-v2.png").write_bytes(_sticker_png())
    (stickers / "manifest.json").write_text(
        json.dumps(
            {
                "stickers": [
                    {
                        "id": "reward-legend-crown",
                        "labelZh": "迷你金冠",
                        "labelEn": "Mini Crown",
                        "unlockHintZh": "钓到传说鱼王",
                        "unlockHintEn": "Land The Legend",
                        "file": "stickers/crown-v2.png",
                    },
                    {"id": "reward-golden-star", "file": "../../escape.png"},
                    {"id": "fish-legend", "file": "fish-legend.png"},
                ]
            }
        ),
        encoding="utf-8",
    )
    fishing = FishingService(FishingStatsStore(pond.stats_path))
    service = PixelStudioService(
        library_dir=pond.library, unlocked_sticker_ids=fishing.unlocked_sticker_ids
    )

    stickers_view = service.manifest().unlocked_stickers

    assert [(s.id, s.label_zh, s.unlock_hint_en) for s in stickers_view] == [
        ("reward-legend-crown", "迷你金冠", "Land The Legend")
    ]
    assert service.sprite("stickers", "reward-legend-crown") == (stickers / "crown-v2.png").read_bytes()


def test_broken_sticker_manifest_is_ignored(tmp_path: Path) -> None:
    pond = _open_pond(tmp_path, sticker_ids=("reward-golden-star",))
    (pond.library / "stickers" / "manifest.json").write_text("{broken", encoding="utf-8")
    service = PixelStudioService(library_dir=pond.library)

    assert [s.id for s in service.manifest().unlocked_stickers] == ["reward-golden-star"]
