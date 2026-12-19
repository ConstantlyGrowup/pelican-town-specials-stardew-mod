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
from pelican_town_specials.domain.fishing import REWARD_STICKER_IDS, WILLY_SHOP_BADGES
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
    # Achievement stickers (Tech Pack T7C) are covered by test_achievements.py.
    for stale in stickers.glob("ach-*.png"):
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


# --- Tech Pack T4C: v2 ledger, fish codex counts and Willy's shop --------------------


def test_stats_start_empty_without_a_file(pond: Pond) -> None:
    response = pond.client.get("/api/v1/fishing/stats", headers=pond.headers)

    assert response.status_code == 200
    assert response.json() == {
        "schemaVersion": 2,
        "totalFishCaught": 0,
        "totalGoldEarned": 0,
        "bestCatchGold": 0,
        "bestCatchSpeciesId": None,
        "caughtSpeciesIds": [],
        "unlockedStickerIds": [],
        "goldSpent": 0,
        "goldBalance": 0,
        "speciesCatchCounts": {},
        "purchasedStickerIds": [],
    }
    assert not pond.stats_path.exists()


def test_catches_accumulate_counts_and_gold_atomically(pond: Pond) -> None:
    pond.catch("carp", 30)
    pond.catch("rainbow-trout", 81, perfect=True)
    pond.catch("carp", 38)
    result = pond.catch("carp", 30)

    assert result["newlyUnlockedStickerIds"] == []
    stats = pond.client.get("/api/v1/fishing/stats", headers=pond.headers).json()
    assert stats["totalFishCaught"] == 4
    assert stats["totalGoldEarned"] == 179
    assert stats["goldBalance"] == 179
    assert stats["speciesCatchCounts"] == {"carp": 3, "rainbow-trout": 1}
    assert stats["caughtSpeciesIds"] == ["carp", "rainbow-trout"]
    assert stats["bestCatchSpeciesId"] == "rainbow-trout"
    on_disk = json.loads(pond.stats_path.read_text(encoding="utf-8"))
    assert on_disk["schemaVersion"] == 2
    assert on_disk["speciesCatchCounts"] == {"carp": 3, "rainbow-trout": 1}
    assert on_disk["totalGoldEarned"] == 179
    # atomic_write_json keeps the previous version as a backup.
    assert pond.stats_path.with_suffix(".json.bak").exists()
    assert not list(pond.stats_path.parent.glob(".fishing-stats.json.*.tmp"))


@pytest.mark.parametrize("species", ["pufferfish", "lava-eel", "legend"])
def test_rare_catches_now_earn_gold_instead_of_badges(pond: Pond, species: str) -> None:
    result = pond.catch(species, 200)

    assert result["newlyUnlockedStickerIds"] == []
    assert result["stats"]["unlockedStickerIds"] == []
    assert result["stats"]["goldBalance"] == 200
    assert not any(pond.manifest_stickers().values())


def test_v1_files_migrate_without_losing_history_or_badges(pond: Pond) -> None:
    pond.stats_path.write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "totalFishCaught": 11,
                "totalGoldEarned": 1640,
                "bestCatchGold": 700,
                "bestCatchSpeciesId": "lava-eel",
                "caughtSpeciesIds": ["sardine", "lava-eel"],
                "unlockedStickerIds": ["reward-pearl-glaze", "reward-iridium-sparkle"],
            }
        ),
        encoding="utf-8",
    )

    stats = pond.client.get("/api/v1/fishing/stats", headers=pond.headers).json()

    assert (stats["totalFishCaught"], stats["totalGoldEarned"]) == (11, 1640)
    assert stats["goldBalance"] == stats["totalGoldEarned"] == 1640
    assert stats["goldSpent"] == 0
    assert stats["caughtSpeciesIds"] == ["sardine", "lava-eel"]
    assert stats["speciesCatchCounts"] == {"sardine": 1, "lava-eel": 1}
    assert stats["unlockedStickerIds"] == ["reward-pearl-glaze", "reward-iridium-sparkle"]
    assert pond.manifest_stickers()["reward-pearl-glaze"] is True
    shop = pond.client.get("/api/v1/fishing/shop", headers=pond.headers).json()
    owned = {item["stickerId"]: item["owned"] for item in shop["items"]}
    assert owned == {
        "reward-golden-star": False,
        "reward-pearl-glaze": True,
        "reward-iridium-sparkle": True,
        "reward-legend-crown": False,
    }

    pond.catch("sardine", 40)
    stored = json.loads(pond.stats_path.read_text(encoding="utf-8"))
    assert stored["schemaVersion"] == 2
    assert stored["speciesCatchCounts"] == {"sardine": 2, "lava-eel": 1}
    assert stored["totalGoldEarned"] == 1680


def test_the_shop_lists_badges_with_prices_and_affordability(pond: Pond) -> None:
    pond.catch("largemouth-bass", 1300)

    shop = pond.client.get("/api/v1/fishing/shop", headers=pond.headers).json()

    assert shop["goldBalance"] == 1300
    assert shop["totalFishCaught"] == 1
    assert shop["speciesCatchCounts"] == {"largemouth-bass": 1}
    assert [(item["stickerId"], item["priceGold"], item["canAfford"]) for item in shop["items"]] == [
        ("reward-golden-star", 500, True),
        ("reward-pearl-glaze", 1200, True),
        ("reward-iridium-sparkle", 2500, False),
        ("reward-legend-crown", 5000, False),
    ]
    first = shop["items"][0]
    assert first["labelZh"] == "垂钓金星奖章"
    assert first["descriptionEn"]
    assert pond.client.get(first["spriteUrl"], headers=pond.headers).status_code == 200


def _buy(pond: Pond, sticker_id: str) -> Any:
    return pond.client.post(
        "/api/v1/fishing/shop/purchase", json={"stickerId": sticker_id}, headers=pond.mutation
    )


def test_purchase_paths(pond: Pond) -> None:
    pond.catch("lava-eel", 700)

    # Not enough gold: refused, nothing spent.
    before = pond.stats_path.read_bytes()
    poor = _buy(pond, "reward-pearl-glaze")
    assert poor.status_code == 409
    assert poor.json()["error"]["code"] == "PTS_FISHING_INSUFFICIENT_GOLD"
    assert pond.stats_path.read_bytes() == before
    assert pond.manifest_stickers()["reward-pearl-glaze"] is False

    # A normal purchase spends atomically and unlocks the sticker at once.
    bought = _buy(pond, "reward-golden-star")
    assert bought.status_code == 200, bought.text
    body = bought.json()
    assert body["purchasedStickerId"] == "reward-golden-star"
    assert body["shop"]["goldBalance"] == 200
    assert body["stats"]["goldSpent"] == 500
    assert body["stats"]["purchasedStickerIds"] == ["reward-golden-star"]
    assert body["stats"]["unlockedStickerIds"] == ["reward-golden-star"]
    assert pond.manifest_stickers()["reward-golden-star"] is True
    stored = json.loads(pond.stats_path.read_text(encoding="utf-8"))
    assert (stored["goldSpent"], stored["totalGoldEarned"]) == (500, 700)

    # Buying it again is refused without spending.
    again = _buy(pond, "reward-golden-star")
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "PTS_FISHING_BADGE_ALREADY_OWNED"
    assert pond.client.get("/api/v1/fishing/stats", headers=pond.headers).json()["goldBalance"] == 200

    # Unknown badges do not exist.
    unknown = _buy(pond, "reward-unicorn")
    assert unknown.status_code == 404
    assert unknown.json()["error"]["code"] == "PTS_FISHING_BADGE_NOT_FOUND"


def test_legacy_unlocked_badges_cannot_be_bought_twice(pond: Pond) -> None:
    pond.stats_path.write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "totalFishCaught": 3,
                "totalGoldEarned": 2000,
                "caughtSpeciesIds": ["legend"],
                "unlockedStickerIds": ["reward-legend-crown"],
            }
        ),
        encoding="utf-8",
    )

    response = _buy(pond, "reward-legend-crown")

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "PTS_FISHING_BADGE_ALREADY_OWNED"


def test_badges_bought_at_the_old_prices_stay_owned(pond: Pond) -> None:
    # Bought for 150G before Tech Pack T9B raised the price to 500G.
    pond.stats_path.write_text(
        json.dumps(
            {
                "schemaVersion": 2,
                "totalFishCaught": 2,
                "totalGoldEarned": 200,
                "goldSpent": 150,
                "caughtSpeciesIds": ["pufferfish"],
                "speciesCatchCounts": {"pufferfish": 2},
                "unlockedStickerIds": ["reward-golden-star"],
                "purchasedStickerIds": ["reward-golden-star"],
            }
        ),
        encoding="utf-8",
    )

    shop = pond.client.get("/api/v1/fishing/shop", headers=pond.headers).json()

    star = shop["items"][0]
    assert (star["stickerId"], star["priceGold"], star["owned"]) == ("reward-golden-star", 500, True)
    assert (shop["goldBalance"], shop["goldSpent"]) == (50, 150)
    assert pond.manifest_stickers()["reward-golden-star"] is True


def test_purchase_requires_the_mutation_csrf_header(pond: Pond) -> None:
    pond.catch("legend", 5000)
    response = pond.client.post(
        "/api/v1/fishing/shop/purchase", json={"stickerId": "reward-golden-star"}, headers=pond.headers
    )
    assert response.status_code in {401, 403}


def test_corrupt_stats_fail_open_and_reset(pond: Pond) -> None:
    pond.stats_path.write_text("{not json", encoding="utf-8")

    stats = pond.client.get("/api/v1/fishing/stats", headers=pond.headers)
    assert stats.status_code == 200
    assert stats.json()["totalFishCaught"] == 0
    assert not any(pond.manifest_stickers().values())

    result = pond.catch("pufferfish", 250)
    assert result["stats"]["totalFishCaught"] == 1
    assert result["stats"]["goldBalance"] == 250


def test_corrupt_stats_recover_from_the_backup(pond: Pond) -> None:
    pond.catch("lava-eel", 700)
    pond.catch("carp", 30)
    pond.stats_path.write_text("[]", encoding="utf-8")

    stats = pond.client.get("/api/v1/fishing/stats", headers=pond.headers).json()

    # The .bak holds the tally before the last catch.
    assert stats["totalFishCaught"] == 1
    assert stats["speciesCatchCounts"] == {"lava-eel": 1}


def test_manifest_lists_reward_stickers_and_points_to_the_shop(pond: Pond) -> None:
    body = pond.client.get("/api/v1/pixel-studio/manifest", headers=pond.headers).json()

    stickers = body["unlockedStickers"]
    assert [sticker["id"] for sticker in stickers] == list(REWARD_STICKER_IDS)
    assert stickers[0]["labelZh"] == "垂钓金星奖章"
    assert stickers[0]["unlockHintZh"] == "在「收集品 → 威利的商店」用 500G 钓鱼金币兑换"
    assert stickers[3]["unlockHintEn"] == "Redeem for 2500G at Willy's Shop in Cookbook"
    sprite = pond.client.get(stickers[0]["spriteUrl"], headers=pond.headers)
    assert sprite.status_code == 200
    old = pond.client.get(
        "/api/v1/pixel-studio/sprites/stickers/fish-pufferfish", headers=pond.headers
    )
    assert old.status_code == 404


def test_the_shipped_sticker_manifest_points_to_the_shop() -> None:
    manifest = json.loads(
        (_REPO_ROOT / PIXEL_STUDIO_DIR / "stickers" / "manifest.json").read_text(encoding="utf-8")
    )
    entries = {entry["id"]: entry for entry in manifest["stickers"]}
    # The hints quote a price, so they must follow the shop's single source.
    for badge in WILLY_SHOP_BADGES:
        entry = entries[badge.sticker_id]
        assert entry["unlockHintZh"] == f"在「收集品 → 威利的商店」用 {badge.price_gold}G 钓鱼金币兑换"
        assert entry["unlockHintEn"] == f"Redeem for {badge.price_gold}G at Willy's Shop in Cookbook"


def test_missing_reward_pngs_are_skipped_without_errors(tmp_path: Path) -> None:
    pond = _open_pond(tmp_path, sticker_ids=("reward-pearl-glaze",))

    assert pond.manifest_stickers() == {"reward-pearl-glaze": False}
    missing = pond.client.get(
        "/api/v1/pixel-studio/sprites/stickers/reward-golden-star", headers=pond.headers
    )
    assert missing.status_code == 404
    # A purchase still records ownership so the sticker appears once the art lands.
    pond.catch("legend", 5000)
    assert _buy(pond, "reward-golden-star").status_code == 200

