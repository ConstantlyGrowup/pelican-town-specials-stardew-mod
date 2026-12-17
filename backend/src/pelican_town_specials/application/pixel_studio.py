"""Read-only pixel-studio sprite library (Art Pack A2 layers + fishing reward stickers).

Sprites are served strictly by table lookup: the request path never reaches the
filesystem, so a crafted ``category`` or ``item_id`` cannot escape the library.

Reward stickers (Tech Pack T3B / Art Pack A5) are plate-friendly decorations
bought in Willy's shop; achievement stickers (Tech Pack T7C / Art Pack A6) come
with exploration achievements. A sticker whose PNG is not on disk yet is simply
left out of the manifest; the T3 ``fish-*.png`` files are never exposed.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import Any

from pydantic import Field

from pelican_town_specials.domain.achievements import (
    ACHIEVEMENT_STICKERS,
    sticker_unlock_hint_en,
    sticker_unlock_hint_zh,
)
from pelican_town_specials.domain.common import StrictModel
from pelican_town_specials.domain.errors import AppError
from pelican_town_specials.domain.fishing import (
    REWARD_GOLDEN_STAR,
    REWARD_IRIDIUM_SPARKLE,
    REWARD_LEGEND_CROWN,
    REWARD_PEARL_GLAZE,
    shop_badge,
)

PIXEL_STUDIO_DIR = Path("resources") / "pixel-studio"
STICKER_MANIFEST = "manifest.json"
STICKER_CATEGORY = "stickers"
LAYER_CATEGORIES = ("vessels", "fillings", "toppings")
_ITEM_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
_SPRITE_URL = "/api/v1/pixel-studio/sprites/{category}/{item_id}"


@dataclass(frozen=True, slots=True)
class _StickerSpec:
    sticker_id: str
    label_zh: str
    label_en: str
    unlock_hint_zh: str
    unlock_hint_en: str
    file: str


def _shop_price(sticker_id: str) -> int:
    badge = shop_badge(sticker_id)
    return badge.price_gold if badge else 0


def _shop_hint_zh(sticker_id: str) -> str:
    return f"在「收集品 → 威利的商店」用 {_shop_price(sticker_id)}G 钓鱼金币兑换"


def _shop_hint_en(sticker_id: str) -> str:
    return f"Redeem for {_shop_price(sticker_id)}G at Willy's Shop in Cookbook"


# Plate-friendly dish badges, bought in Willy's shop (Tech Pack T3B / T4C).
# ``stickers/manifest.json`` (Art Pack A5) may override labels, hints and files.
REWARD_STICKERS = (
    _StickerSpec(
        REWARD_GOLDEN_STAR,
        "垂钓金星奖章",
        "Angler's Gold Star",
        _shop_hint_zh(REWARD_GOLDEN_STAR),
        _shop_hint_en(REWARD_GOLDEN_STAR),
        f"{REWARD_GOLDEN_STAR}.png",
    ),
    _StickerSpec(
        REWARD_PEARL_GLAZE,
        "珠光糖珠点缀",
        "Pearl Glaze",
        _shop_hint_zh(REWARD_PEARL_GLAZE),
        _shop_hint_en(REWARD_PEARL_GLAZE),
        f"{REWARD_PEARL_GLAZE}.png",
    ),
    _StickerSpec(
        REWARD_LEGEND_CROWN,
        "传说主厨金冠",
        "Legend Chef Crown",
        _shop_hint_zh(REWARD_LEGEND_CROWN),
        _shop_hint_en(REWARD_LEGEND_CROWN),
        f"{REWARD_LEGEND_CROWN}.png",
    ),
    _StickerSpec(
        REWARD_IRIDIUM_SPARKLE,
        "铱星紫晶星辉",
        "Iridium Sparkle",
        _shop_hint_zh(REWARD_IRIDIUM_SPARKLE),
        _shop_hint_en(REWARD_IRIDIUM_SPARKLE),
        f"{REWARD_IRIDIUM_SPARKLE}.png",
    ),
)

# Tech Pack T7C: one plate sticker for six of the exploration achievements.
ACHIEVEMENT_REWARD_STICKERS = tuple(
    _StickerSpec(
        sticker.sticker_id,
        sticker.label_zh,
        sticker.label_en,
        sticker_unlock_hint_zh(sticker),
        sticker_unlock_hint_en(sticker),
        f"{sticker.sticker_id}.png",
    )
    for sticker in ACHIEVEMENT_STICKERS
)

# Shelf order in Blueprint Studio: Willy's badges first, then achievement stickers.
ALL_STICKERS = REWARD_STICKERS + ACHIEVEMENT_REWARD_STICKERS


class PixelSpriteView(StrictModel):
    id: str
    label_zh: str = Field(alias="labelZh")
    label_en: str = Field(alias="labelEn")
    sprite_url: str = Field(alias="spriteUrl")


class PixelLayerCategoryView(StrictModel):
    id: str
    label_zh: str = Field(alias="labelZh")
    label_en: str = Field(alias="labelEn")
    items: list[PixelSpriteView]


class PixelStickerView(PixelSpriteView):
    unlocked: bool
    unlock_hint_zh: str = Field(alias="unlockHintZh")
    unlock_hint_en: str = Field(alias="unlockHintEn")


class PixelStudioManifestView(StrictModel):
    schema_version: int = Field(alias="schemaVersion", ge=1)
    canvas_size: int = Field(alias="canvasSize", ge=1)
    recommended_palette: list[str] = Field(alias="recommendedPalette")
    categories: list[PixelLayerCategoryView]
    unlocked_stickers: list[PixelStickerView] = Field(alias="unlockedStickers")


@dataclass(frozen=True, slots=True)
class _Library:
    schema_version: int
    canvas_size: int
    palette: tuple[str, ...]
    categories: tuple[PixelLayerCategoryView, ...]
    stickers: tuple[_StickerSpec, ...]
    sprite_paths: dict[tuple[str, str], Path]


def _nothing_unlocked() -> frozenset[str]:
    return frozenset()


class PixelStudioService:
    def __init__(
        self,
        *,
        library_dir: Path,
        unlocked_sticker_ids: Callable[[], frozenset[str]] = _nothing_unlocked,
    ) -> None:
        self._library_dir = library_dir
        self._unlocked_sticker_ids = unlocked_sticker_ids
        self._lock = Lock()
        self._library: _Library | None = None

    def manifest(self) -> PixelStudioManifestView:
        library = self._load_library()
        unlocked = self._unlocked_sticker_ids()
        return PixelStudioManifestView(
            schemaVersion=library.schema_version,
            canvasSize=library.canvas_size,
            recommendedPalette=list(library.palette),
            categories=list(library.categories),
            unlockedStickers=[
                PixelStickerView(
                    id=sticker.sticker_id,
                    labelZh=sticker.label_zh,
                    labelEn=sticker.label_en,
                    spriteUrl=_sprite_url(STICKER_CATEGORY, sticker.sticker_id),
                    unlocked=sticker.sticker_id in unlocked,
                    unlockHintZh=sticker.unlock_hint_zh,
                    unlockHintEn=sticker.unlock_hint_en,
                )
                for sticker in library.stickers
            ],
        )

    def sprite(self, category: str, item_id: str) -> bytes:
        path = self._load_library().sprite_paths.get((category, item_id))
        if path is None:
            raise _sprite_not_found()
        try:
            return path.read_bytes()
        except OSError as exc:
            raise _sprite_not_found() from exc

    def _load_library(self) -> _Library:
        with self._lock:
            if self._library is None:
                self._library = self._read_library()
            return self._library

    def _read_library(self) -> _Library:
        try:
            root = self._library_dir.resolve()
            payload = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
            return _parse_library(root, payload)
        except (OSError, ValueError, TypeError, KeyError) as exc:
            raise _library_unavailable() from exc


def _parse_library(root: Path, payload: Any) -> _Library:
    if not isinstance(payload, dict):
        raise TypeError("pixel studio manifest must be an object")
    sprite_paths: dict[tuple[str, str], Path] = {}
    categories: list[PixelLayerCategoryView] = []
    for raw_category in payload["categories"]:
        category_id = raw_category["id"]
        if category_id not in LAYER_CATEGORIES:
            raise ValueError("unknown pixel studio category")
        items: list[PixelSpriteView] = []
        for raw_item in raw_category["items"]:
            item_id = raw_item["id"]
            if not isinstance(item_id, str) or not _ITEM_ID_PATTERN.match(item_id):
                raise ValueError("invalid pixel studio item id")
            path = _contained_file(root, raw_item["file"])
            sprite_paths[(category_id, item_id)] = path
            items.append(
                PixelSpriteView(
                    id=item_id,
                    labelZh=raw_item["labelZh"],
                    labelEn=raw_item["labelEn"],
                    spriteUrl=_sprite_url(category_id, item_id),
                )
            )
        categories.append(
            PixelLayerCategoryView(
                id=category_id,
                labelZh=raw_category["labelZh"],
                labelEn=raw_category["labelEn"],
                items=items,
            )
        )
    stickers = _available_stickers(root)
    for sticker in stickers:
        sprite_paths[(STICKER_CATEGORY, sticker.sticker_id)] = _contained_file(
            root, f"{STICKER_CATEGORY}/{sticker.file}"
        )
    palette = tuple(str(color) for color in payload["recommendedPalette"])
    return _Library(
        schema_version=int(payload["schemaVersion"]),
        canvas_size=int(payload["canvasSize"]),
        palette=palette,
        categories=tuple(categories),
        stickers=stickers,
        sprite_paths=sprite_paths,
    )


def _available_stickers(root: Path) -> tuple[_StickerSpec, ...]:
    """Stickers whose PNG exists; an art pack may not have landed yet."""
    overrides = _sticker_overrides(root / STICKER_CATEGORY / STICKER_MANIFEST)
    available: list[_StickerSpec] = []
    for spec in ALL_STICKERS:
        sticker = _apply_override(spec, overrides.get(spec.sticker_id))
        try:
            path = _contained_file(root, f"{STICKER_CATEGORY}/{sticker.file}")
        except ValueError:
            sticker = spec
            path = _contained_file(root, f"{STICKER_CATEGORY}/{sticker.file}")
        if path.is_file():
            available.append(sticker)
    return tuple(available)


def _sticker_overrides(path: Path) -> dict[str, dict[str, Any]]:
    """Read the optional sticker manifest fail-open; unknown ids are ignored."""
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    entries = payload.get("stickers") if isinstance(payload, dict) else payload
    if not isinstance(entries, list):
        return {}
    known = {spec.sticker_id for spec in ALL_STICKERS}
    return {
        entry["id"]: entry
        for entry in entries
        if isinstance(entry, dict) and entry.get("id") in known
    }


def _apply_override(spec: _StickerSpec, entry: dict[str, Any] | None) -> _StickerSpec:
    if entry is None:
        return spec

    def text(key: str, fallback: str) -> str:
        value = entry.get(key)
        return value.strip() if isinstance(value, str) and value.strip() else fallback

    raw_file = text("file", spec.file)
    # The manifest lives in stickers/, so a "stickers/x.png" path means "x.png".
    file = raw_file.removeprefix(f"{STICKER_CATEGORY}/")
    return _StickerSpec(
        sticker_id=spec.sticker_id,
        label_zh=text("labelZh", spec.label_zh),
        label_en=text("labelEn", spec.label_en),
        unlock_hint_zh=text("unlockHintZh", spec.unlock_hint_zh),
        unlock_hint_en=text("unlockHintEn", spec.unlock_hint_en),
        file=file,
    )


def _contained_file(root: Path, relative: object) -> Path:
    if not isinstance(relative, str) or not relative.endswith(".png"):
        raise ValueError("sprite file must be a PNG path")
    path = (root / relative).resolve()
    if not path.is_relative_to(root):
        raise ValueError("sprite file escapes the pixel studio library")
    return path


def _sprite_url(category: str, item_id: str) -> str:
    return _SPRITE_URL.format(category=category, item_id=item_id)


def _sprite_not_found() -> AppError:
    return AppError(
        code="PTS_PIXEL_STUDIO_SPRITE_NOT_FOUND",
        message="像素贴纸不存在。",
        http_status=404,
        details={},
        retryable=False,
    )


def _library_unavailable() -> AppError:
    return AppError(
        code="PTS_PIXEL_STUDIO_UNAVAILABLE",
        message="像素元件库不可用，请重新安装应用后再试。",
        http_status=503,
        details={},
        retryable=False,
    )
