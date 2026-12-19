"""Tech Pack T7C: achievements unlock from real business actions, fail open and feed stickers."""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
from backend.tests.api.test_blueprint_studio import open_studio
from backend.tests.api.test_menus import Shop, _archive_dish, _build_menu, _open_shop
from backend.tests.api.test_onboarding import _start
from backend.tests.api.test_pixel_only_blueprint import _pixel_only_dish
from PIL import Image

from pelican_town_specials.application.pixel_studio import PIXEL_STUDIO_DIR
from pelican_town_specials.domain.achievements import (
    ACHIEVEMENT_IDS,
    ACHIEVEMENT_STICKER_IDS,
    ACHIEVEMENTS,
)
from pelican_town_specials.domain.fishing import REWARD_STICKER_IDS
from pelican_town_specials.persistence.achievements import ACHIEVEMENTS_FILE

_REPO_ROOT = Path(__file__).resolve().parents[3]


def _wall(client: Any, headers: dict[str, str]) -> dict[str, Any]:
    response = client.get("/api/v1/achievements", headers=headers)
    assert response.status_code == 200, response.text
    return dict(response.json())


def _unlocked(client: Any, headers: dict[str, str]) -> set[str]:
    return {item["id"] for item in _wall(client, headers)["achievements"] if item["unlocked"]}


def _stickers(client: Any, headers: dict[str, str]) -> dict[str, bool]:
    response = client.get("/api/v1/pixel-studio/manifest", headers=headers)
    assert response.status_code == 200
    return {sticker["id"]: sticker["unlocked"] for sticker in response.json()["unlockedStickers"]}


def _package(shop: Shop) -> bytes:
    menu, _three, _two = _build_menu(shop)
    response = shop.client.get(f"/api/v1/menus/{menu['menuId']}/export-package", headers=shop.headers)
    assert response.status_code == 200
    return response.content


@pytest.fixture
def shop(tmp_path: Path) -> Shop:
    return _open_shop(tmp_path / "home")


def test_a_fresh_workspace_lists_nine_locked_achievements(shop: Shop) -> None:
    body = _wall(shop.client, shop.headers)

    assert (body["unlockedCount"], body["totalCount"]) == (0, 9)
    items = body["achievements"]
    assert [item["id"] for item in items] == list(ACHIEVEMENT_IDS)
    first = items[0]
    assert first == {
        "id": "first_import_menu",
        "titleZh": "第一次导入菜单",
        "titleEn": "First Menu Import",
        "hintZh": "导入一份好友分享的 .ptsmenu 菜单包",
        "hintEn": "Import a shared .ptsmenu package",
        "unlocked": False,
        "unlockedAt": None,
        "rewardBonusTrialQuota": 0,
        "rewardStickerId": "ach-wax-seal",
        "rewardStickerLabelZh": "远方来信火漆印",
        "rewardStickerLabelEn": "Wax Seal",
        "rewardStickerSpriteUrl": "/api/v1/pixel-studio/sprites/stickers/ach-wax-seal",
    }
    rewards = {item["id"]: item["rewardStickerId"] for item in items}
    assert rewards["first_fish_caught"] is None and rewards["first_shop_badge"] is None
    assert sorted(r for r in rewards.values() if r) == sorted(ACHIEVEMENT_STICKER_IDS)
    assert not (shop.workspace.app_state_dir / ACHIEVEMENTS_FILE).exists()


def test_the_manifest_lists_all_ten_stickers_and_importing_unlocks_the_wax_seal(
    shop: Shop, tmp_path: Path
) -> None:
    package = _package(shop)
    friend = _open_shop(tmp_path / "friend")
    before = _stickers(friend.client, friend.headers)
    assert list(before) == [*REWARD_STICKER_IDS, *ACHIEVEMENT_STICKER_IDS]
    assert not any(before.values())

    imported = friend.upload(package)

    assert imported.status_code == 201, imported.text
    body = _wall(friend.client, friend.headers)
    item = next(i for i in body["achievements"] if i["id"] == "first_import_menu")
    assert item["unlocked"] is True and item["unlockedAt"].endswith("Z")
    after = _stickers(friend.client, friend.headers)
    assert after["ach-wax-seal"] is True
    assert sum(after.values()) == 1
    sprite = friend.client.get(item["rewardStickerSpriteUrl"], headers=friend.headers)
    assert sprite.status_code == 200 and sprite.headers["content-type"] == "image/png"

    # A second import keeps the first unlock time.
    assert friend.upload(package).status_code == 409
    again = next(i for i in _wall(friend.client, friend.headers)["achievements"] if i["id"] == "first_import_menu")
    assert again["unlockedAt"] == item["unlockedAt"]


def test_saving_a_menu_and_exporting_a_mod_unlock_their_achievements(shop: Shop, tmp_path: Path) -> None:
    _wall(shop.client, shop.headers)  # baseline (the fixture dishes skip the archive service)
    package = _package(shop)  # creates and saves a LOCAL menu
    assert _unlocked(shop.client, shop.headers) == {"first_menu_created"}

    friend = _open_shop(tmp_path / "friend")
    imported = friend.upload(package).json()
    export = friend.post(
        f"/api/v1/menus/{imported['menuId']}/export-mod",
        {"language": "zh-CN"},
        **{"Idempotency-Key": "friend-menu"},
    )

    assert export["status"] == "SUCCEEDED"
    assert _unlocked(friend.client, friend.headers) == {"first_import_menu", "first_mod_export"}
    assert _stickers(friend.client, friend.headers)["ach-forest-leaf"] is True


def test_a_failed_export_unlocks_nothing(shop: Shop) -> None:
    # The fixture dishes carry a placeholder hash, so the mod export fails validation.
    package_menu, _three, _two = _build_menu(shop)
    export = shop.post(
        f"/api/v1/menus/{package_menu['menuId']}/export-mod",
        {"language": "zh-CN"},
        **{"Idempotency-Key": "broken"},
    )

    assert export["status"] == "FAILED"
    assert "first_mod_export" not in _unlocked(shop.client, shop.headers)


def test_five_dishes_of_your_own_unlock_town_master_chef(shop: Shop, tmp_path: Path) -> None:
    package = _package(shop)  # two dishes
    friend = _open_shop(tmp_path / "friend")
    for seed in (31, 32, 33):
        _archive_dish(friend, name=f"自创料理{seed}", with_preview=False, seed=seed)
    _wall(friend.client, friend.headers)  # baseline: 3 dishes, nothing yet
    assert "five_dishes_collected" not in _unlocked(friend.client, friend.headers)

    assert friend.upload(package).status_code == 201

    assert "five_dishes_collected" in _unlocked(friend.client, friend.headers)
    assert _stickers(friend.client, friend.headers)["ach-kitchen-spark"] is True
    chef = next(
        item for item in _wall(friend.client, friend.headers)["achievements"] if item["id"] == "five_dishes_collected"
    )
    assert chef["hintZh"] == "收集品中累计拥有 5 道自创或好友导入的料理"
    assert chef["hintEn"] == "Collect 5 dishes you created or imported"


def test_archiving_an_ask_gus_dish_unlocks_gus_approval(tmp_path: Path) -> None:
    app = _start(tmp_path / "ws", seed=False)
    draft = app.post(
        "/api/v1/onboarding/precached-samples/sample_blueberry_tiramisu/create-draft",
        {"language": "zh-CN", "generatePreview": False},
        status=201,
    )
    assert draft["mode"] == "ASK_GUS"

    app.post(f"/api/v1/drafts/{draft['draftId']}/archive", status=201, **{"Idempotency-Key": "gus-1"})

    assert _unlocked(app.client, app.headers) == {"first_gus_dish"}
    assert _stickers(app.client, app.headers)["ach-chef-hat"] is True


def test_archiving_a_blueprint_dish_unlocks_the_pixel_chef(tmp_path: Path) -> None:
    studio = open_studio(tmp_path)

    _pixel_only_dish(studio)

    assert _unlocked(studio.client, studio.headers) == {"first_blueprint_dish"}
    assert _stickers(studio.client, studio.headers)["ach-heart-garnish"] is True


def test_fishing_and_willys_shop_unlock_their_achievements(shop: Shop) -> None:
    catch = shop.client.post(
        "/api/v1/fishing/catches",
        json={"speciesId": "carp", "goldEarned": 500, "perfect": False},
        headers=shop.mutation,
    )
    assert catch.status_code == 200
    assert _unlocked(shop.client, shop.headers) == {"first_fish_caught"}

    bought = shop.client.post(
        "/api/v1/fishing/shop/purchase",
        json={"stickerId": "reward-golden-star"},
        headers=shop.mutation,
    )

    assert bought.status_code == 200, bought.text
    assert _unlocked(shop.client, shop.headers) == {"first_fish_caught", "first_shop_badge"}
    stickers = _stickers(shop.client, shop.headers)
    assert stickers["reward-golden-star"] is True
    assert not any(stickers[sticker_id] for sticker_id in ACHIEVEMENT_STICKER_IDS)


def test_a_broken_ledger_never_blocks_importing_or_fishing(shop: Shop, tmp_path: Path) -> None:
    package = _package(shop)
    friend = _open_shop(tmp_path / "friend")
    # A directory in place of the ledger makes every read and write fail.
    (friend.workspace.app_state_dir / ACHIEVEMENTS_FILE).mkdir(parents=True)

    assert friend.upload(package).status_code == 201
    catch = friend.client.post(
        "/api/v1/fishing/catches",
        json={"speciesId": "sunfish", "goldEarned": 20, "perfect": False},
        headers=friend.mutation,
    )
    assert catch.status_code == 200
    assert _wall(friend.client, friend.headers)["unlockedCount"] == 0
    assert not any(_stickers(friend.client, friend.headers).values())


def test_history_from_before_t7c_is_backfilled_quietly(tmp_path: Path) -> None:
    root = tmp_path / "upgraded"
    home = _open_shop(root)
    _build_menu(home)  # a LOCAL menu and two LOCAL Ask Gus dishes
    (home.workspace.app_state_dir / "fishing-stats.json").write_text(
        json.dumps(
            {
                "schemaVersion": 2,
                "totalFishCaught": 3,
                "totalGoldEarned": 400,
                "bestCatchGold": 200,
                "bestCatchSpeciesId": "carp",
                "caughtSpeciesIds": ["carp"],
                "unlockedStickerIds": ["reward-golden-star"],
                "goldSpent": 150,
                "speciesCatchCounts": {"carp": 3},
                "purchasedStickerIds": ["reward-golden-star"],
            }
        ),
        encoding="utf-8",
    )
    # The ledger is gone, as on a workspace from before T7C.
    (home.workspace.app_state_dir / ACHIEVEMENTS_FILE).unlink(missing_ok=True)

    upgraded = _open_shop(root)
    unlocked = _unlocked(upgraded.client, upgraded.headers)

    assert unlocked == {"first_gus_dish", "first_menu_created", "first_fish_caught", "first_shop_badge"}


def test_seeded_showcase_content_earns_nothing(tmp_path: Path) -> None:
    app = _start(tmp_path / "ws", seed=True)

    assert app.get("/api/v1/achievements")["unlockedCount"] == 0
    assert len(app.get("/api/v1/cookbook")["items"]) > 0


def test_achievement_sticker_pngs_ship_at_16x16() -> None:
    stickers = _REPO_ROOT / PIXEL_STUDIO_DIR / "stickers"
    manifest = json.loads((stickers / "manifest.json").read_text(encoding="utf-8"))
    entries = {entry["id"]: entry for entry in manifest["stickers"]}
    for spec in ACHIEVEMENTS:
        if spec.reward_sticker_id is None:
            continue
        entry = entries[spec.reward_sticker_id]
        assert entry["unlockHintZh"] == f"解锁成就「{spec.title_zh}」获得"
        with Image.open(io.BytesIO((stickers / entry["file"]).read_bytes())) as image:
            assert image.size == (16, 16)
            assert image.mode == "RGBA"


def test_unknown_routes_next_to_achievements_stay_404(shop: Shop) -> None:
    response = shop.client.get(f"/api/v1/achievements/{uuid4()}", headers=shop.headers)
    assert response.status_code in (404, 405)


@pytest.mark.parametrize("badge_last", [True, False])
def test_grand_finale_requires_all_eight_and_four_and_recovers_on_restart(
    shop: Shop, tmp_path: Path, badge_last: bool
) -> None:
    from pelican_town_specials.domain.achievements import (
        BASE_ACHIEVEMENT_IDS,
        PELICAN_TOWN_THANK_YOU,
    )

    app = shop.client.app.state
    service = app.achievement_service
    trial = app.trial_service
    assert len(BASE_ACHIEVEMENT_IDS) == 8
    service.record(*BASE_ACHIEVEMENT_IDS[:-1])
    shop.post("/api/v1/fishing/catches", {"speciesId": "carp", "goldEarned": 9200, "perfect": True}, status=200)
    if badge_last:
        service.record(BASE_ACHIEVEMENT_IDS[-1])
    for badge in REWARD_STICKER_IDS:
        assert trial.status().limit == 2
        shop.post("/api/v1/fishing/shop/purchase", {"stickerId": badge}, status=200)
    if not badge_last:
        assert trial.status().limit == 2
        service.record(BASE_ACHIEVEMENT_IDS[-1])
    assert trial.status().limit == 3
    finale = _wall(shop.client, shop.headers)["achievements"][-1]
    assert finale["id"] == PELICAN_TOWN_THANK_YOU and finale["unlocked"]
    assert finale["rewardBonusTrialQuota"] == 1 and finale["rewardStickerId"] is None
    assert trial.claim_attempt()
    if badge_last:
        # Simulate an interruption after unlocking but before the quota ledger write.
        interrupted = json.loads(trial.state_path.read_bytes())
        interrupted.update(bonusGrants=[], bonusAttempts=0)
        trial.state_path.write_text(json.dumps(interrupted), encoding="utf-8")
    for _ in range(2):
        restored = _open_shop(tmp_path / "home")
        assert _wall(restored.client, restored.headers)["unlockedCount"] == 9
        assert restored.client.app.state.trial_service.status().remaining == 2
    assert json.loads(trial.state_path.read_bytes())["bonusGrants"] == ["achievement:pelican_town_thank_you"]
