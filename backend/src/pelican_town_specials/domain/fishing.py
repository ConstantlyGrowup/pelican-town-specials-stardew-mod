"""Fishing minigame vocabulary and Willy's badge shop (Tech Pack T3B / T4C).

The minigame itself runs entirely in the browser; the backend keeps the
lifetime tally (codex and gold wallet). Since T4C catching fish only lights up
the codex and earns gold; dish badges are bought in Willy's shop. Badges that
T3B unlocked for rare catches stay owned forever.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Literal

FishSpeciesId = Literal[
    "sunfish",
    "carp",
    "sardine",
    "rainbow-trout",
    "largemouth-bass",
    "pufferfish",
    "lava-eel",
    "legend",
]

FISH_SPECIES_IDS: Final[tuple[str, ...]] = (
    "sunfish",
    "carp",
    "sardine",
    "rainbow-trout",
    "largemouth-bass",
    "pufferfish",
    "lava-eel",
    "legend",
)

REWARD_GOLDEN_STAR: Final = "reward-golden-star"
REWARD_PEARL_GLAZE: Final = "reward-pearl-glaze"
REWARD_LEGEND_CROWN: Final = "reward-legend-crown"
REWARD_IRIDIUM_SPARKLE: Final = "reward-iridium-sparkle"

# Display order of the reward stickers, also the order rules are evaluated in.
REWARD_STICKER_IDS: Final[tuple[str, ...]] = (
    REWARD_GOLDEN_STAR,
    REWARD_PEARL_GLAZE,
    REWARD_LEGEND_CROWN,
    REWARD_IRIDIUM_SPARKLE,
)

MIN_CATCH_GOLD: Final = 1
MAX_CATCH_GOLD: Final = 10_000


@dataclass(frozen=True, slots=True)
class WillyShopBadgeSpec:
    """A dish badge sold in Willy's shop (Tech Pack T4C); the single source of prices."""

    sticker_id: str
    label_zh: str
    label_en: str
    description_zh: str
    description_en: str
    price_gold: int


# Shelf order (cheapest first). Owning a badge = legacy unlock or purchase, so
# badges bought before the T9B price rise stay owned. The unlock hints in
# ``resources/pixel-studio/stickers/manifest.json`` quote these prices.
WILLY_SHOP_BADGES: Final[tuple[WillyShopBadgeSpec, ...]] = (
    WillyShopBadgeSpec(
        REWARD_GOLDEN_STAR,
        "垂钓金星奖章",
        "Angler's Gold Star",
        "菜品右上角闪烁的暖金五角星，象征金星品质。",
        "A warm gold star twinkling at the corner of a dish: gold-star quality.",
        500,
    ),
    WillyShopBadgeSpec(
        REWARD_PEARL_GLAZE,
        "珠光糖珠点缀",
        "Pearl Glaze",
        "晶莹的珊瑚金珠光糖珠，百搭甜品与茶饮。",
        "Glistening coral-gold pearls that suit any dessert or drink.",
        1200,
    ),
    WillyShopBadgeSpec(
        REWARD_IRIDIUM_SPARKLE,
        "铱星紫晶星辉",
        "Iridium Sparkle",
        "对角闪烁的紫晶铱星微光，最高品质的荣耀装饰。",
        "Amethyst iridium glints in opposite corners: the highest honour.",
        2500,
    ),
    WillyShopBadgeSpec(
        REWARD_LEGEND_CROWN,
        "传说主厨金冠",
        "Legend Chef Crown",
        "镶绿宝石的迷你三尖金冠，镇店招牌料理专属。",
        "A tiny emerald-set gold crown for the house signature dish.",
        5000,
    ),
)


def shop_badge(sticker_id: str) -> WillyShopBadgeSpec | None:
    return next((badge for badge in WILLY_SHOP_BADGES if badge.sticker_id == sticker_id), None)
