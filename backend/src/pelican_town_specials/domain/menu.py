"""Menu Studio records (Tech Pack T4): a themed paper menu made of archived dishes.

Menus are plain editable documents. They only *reference* immutable
``ArchivedDish`` records by id; display overrides never touch the dish.
The models accept JSON strings for UUIDs, enums and datetimes (lax mode) so
the same schema validates API bodies, stored records and imported packages.
"""

from __future__ import annotations

import re
from datetime import datetime
from enum import StrEnum
from typing import Literal
from uuid import UUID

from pydantic import (
    ConfigDict,
    Field,
    field_serializer,
    field_validator,
    model_validator,
)
from pydantic.alias_generators import to_camel

from .common import StrictModel, ensure_utc

MENU_SLUG_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{1,47}$")
MAX_MENU_ITEMS = 36
MAX_MENU_PAGES = 6
MAX_SELL_PRICE = 50_000
MENU_SCHEMA_VERSION = 1

MenuOrigin = Literal["LOCAL", "IMPORTED", "SEEDED"]


class MenuImageDisplayMode(StrEnum):
    PREVIEW = "PREVIEW"
    ORIGINAL = "ORIGINAL"
    PIXEL_ICON = "PIXEL_ICON"
    NONE = "NONE"


class MenuLayoutPreset(StrEnum):
    TWO_HERO = "TWO_HERO"
    FOUR_GRID = "FOUR_GRID"
    SIX_COLUMNS = "SIX_COLUMNS"
    FREEFORM = "FREEFORM"
    CLASSIC_LIST = "CLASSIC_LIST"


class _MenuModel(StrictModel):
    model_config = ConfigDict(
        extra="forbid",
        strict=False,
        populate_by_name=True,
        alias_generator=to_camel,
    )


def _clean_optional_text(value: object) -> object:
    if isinstance(value, str):
        stripped = value.strip()
        return stripped or None
    return value


class MenuItemBlock(_MenuModel):
    block_id: UUID
    dish_id: UUID
    display_mode: MenuImageDisplayMode = MenuImageDisplayMode.ORIGINAL
    title_override: str | None = Field(default=None, max_length=60)
    blurb_override: str | None = Field(default=None, max_length=400)
    price_label_override: str | None = Field(default=None, max_length=24)
    order_index: int = Field(ge=0, le=MAX_MENU_ITEMS - 1)
    # Tech Pack T4B; defaults keep v1 menus and packages valid.
    page_index: int = Field(default=0, ge=0, le=MAX_MENU_PAGES - 1)
    sell_price_override: int | None = Field(default=None, ge=1, le=MAX_SELL_PRICE)
    hide_blurb: bool = False
    x: float | None = Field(default=None, ge=0.0, le=1.0)
    y: float | None = Field(default=None, ge=0.0, le=1.0)
    w: float | None = Field(default=None, ge=0.0, le=1.0)
    h: float | None = Field(default=None, ge=0.0, le=1.0)

    @field_validator("title_override", "blurb_override", "price_label_override", mode="before")
    @classmethod
    def _blank_is_none(cls, value: object) -> object:
        return _clean_optional_text(value)


class MenuRecord(_MenuModel):
    schema_version: Literal[1] = 1
    menu_id: UUID
    menu_slug: str
    title: str = Field(min_length=1, max_length=60)
    subtitle: str | None = Field(default=None, max_length=120)
    # Tech Pack T9D: who signs this menu; None means the install's default author.
    author_name: str | None = Field(default=None, max_length=60)
    template_id: str = Field(min_length=1, max_length=64)
    layout_preset: MenuLayoutPreset = MenuLayoutPreset.FOUR_GRID
    page_count: int = Field(default=1, ge=1, le=MAX_MENU_PAGES)
    items: list[MenuItemBlock] = Field(default_factory=list, max_length=MAX_MENU_ITEMS)
    origin: MenuOrigin = "LOCAL"
    imported_from_author: str | None = Field(default=None, max_length=60)
    created_at: datetime
    updated_at: datetime

    @field_validator("menu_slug")
    @classmethod
    def _validate_slug(cls, value: str) -> str:
        if not MENU_SLUG_PATTERN.fullmatch(value):
            raise ValueError("menuSlug must match ^[a-z0-9][a-z0-9-]{1,47}$")
        return value

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("title must not be blank")
        return stripped

    @field_validator("subtitle", "author_name", mode="before")
    @classmethod
    def _blank_text(cls, value: object) -> object:
        return _clean_optional_text(value)

    @field_validator("created_at", "updated_at")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        return ensure_utc(value)

    @model_validator(mode="after")
    def _items_fit_pages(self) -> MenuRecord:
        if any(item.page_index >= self.page_count for item in self.items):
            raise ValueError("every item pageIndex must be below pageCount")
        return self

    @field_serializer("created_at", "updated_at", when_used="json")
    def _serialize_datetime(self, value: datetime) -> str:
        return ensure_utc(value).isoformat().replace("+00:00", "Z")


def menu_slug_to_pack_slug(menu_slug: str) -> str:
    """Map a menu slug onto the Content Patcher pack slug grammar.

    ``spring-picnic`` → ``SpringPicnic``; a leading digit gets a ``Menu`` prefix
    so the result always matches ``^[A-Za-z][A-Za-z0-9_]{2,47}$``.
    """
    words = [part for part in menu_slug.split("-") if part]
    pack = "".join(word[:1].upper() + word[1:] for word in words) or "Menu"
    if not pack[0].isalpha():
        pack = f"Menu{pack}"
    if len(pack) < 3:
        pack = f"{pack}Menu"
    return pack[:48]


_PRICE_LABEL = re.compile(r"^\s*(\d{1,6})\s*[Gg]?\s*$")


def price_from_label(label: str | None) -> int | None:
    """Legacy ``priceLabelOverride`` such as ``"325G"`` read as a sell price."""
    if not label:
        return None
    match = _PRICE_LABEL.fullmatch(label)
    if match is None:
        return None
    value = int(match.group(1))
    return value if 1 <= value <= MAX_SELL_PRICE else None


def effective_sell_price(block: MenuItemBlock, dish_sell_price: int) -> int:
    """Menu override first, then a numeric legacy price label, then the dish price."""
    if block.sell_price_override is not None:
        return block.sell_price_override
    legacy = price_from_label(block.price_label_override)
    return legacy if legacy is not None else dish_sell_price
