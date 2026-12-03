"""Read-only pixel-studio sprite library (Art Pack A2 layers + rare-fish stickers).

Sprites are served strictly by table lookup: the request path never reaches the
filesystem, so a crafted ``category`` or ``item_id`` cannot escape the library.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import Any

from pydantic import Field

from pelican_town_specials.domain.common import StrictModel
from pelican_town_specials.domain.errors import AppError

PIXEL_STUDIO_DIR = Path("resources") / "pixel-studio"
FISHING_STATS_FILE = "fishing-stats.json"
STICKER_CATEGORY = "stickers"
LAYER_CATEGORIES = ("vessels", "fillings", "toppings")
_ITEM_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
_SPRITE_URL = "/api/v1/pixel-studio/sprites/{category}/{item_id}"


@dataclass(frozen=True, slots=True)
class _StickerSpec:
    sticker_id: str
    label_zh: str
    label_en: str


# Rare-fish stickers unlocked by the fishing minigame (Tech Pack T3B).
RARE_FISH_STICKERS = (
    _StickerSpec("fish-pufferfish", "鼓鼓河豚", "Pufferfish"),
    _StickerSpec("fish-lava-eel", "熔岩红鳗", "Lava Eel"),
    _StickerSpec("fish-legend", "鹈鹕镇传说鱼王", "The Legend"),
)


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
    sprite_paths: dict[tuple[str, str], Path]


class PixelStudioService:
    def __init__(self, *, library_dir: Path, app_state_dir: Path) -> None:
        self._library_dir = library_dir
        self._fishing_stats_path = app_state_dir / FISHING_STATS_FILE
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
                )
                for sticker in RARE_FISH_STICKERS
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

    def _unlocked_sticker_ids(self) -> frozenset[str]:
        """Read T3B's fishing stats fail-open: a missing or broken file unlocks nothing."""
        try:
            payload = json.loads(self._fishing_stats_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return frozenset()
        if not isinstance(payload, dict):
            return frozenset()
        raw_ids = payload.get("unlockedStickerIds")
        if not isinstance(raw_ids, list):
            return frozenset()
        known = {sticker.sticker_id for sticker in RARE_FISH_STICKERS}
        return frozenset(value for value in raw_ids if isinstance(value, str) and value in known)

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
    for sticker in RARE_FISH_STICKERS:
        sprite_paths[(STICKER_CATEGORY, sticker.sticker_id)] = _contained_file(
            root, f"{STICKER_CATEGORY}/{sticker.sticker_id}.png"
        )
    palette = tuple(str(color) for color in payload["recommendedPalette"])
    return _Library(
        schema_version=int(payload["schemaVersion"]),
        canvas_size=int(payload["canvasSize"]),
        palette=palette,
        categories=tuple(categories),
        sprite_paths=sprite_paths,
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
