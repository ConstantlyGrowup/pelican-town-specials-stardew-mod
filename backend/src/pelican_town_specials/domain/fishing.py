"""Fishing minigame vocabulary and reward-sticker unlock rules (Tech Pack T3B).

The minigame itself runs entirely in the browser; the backend only keeps the
lifetime tally and decides, deterministically, which plate-friendly reward
stickers a tally has earned.
"""

from __future__ import annotations

from collections.abc import Iterable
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

# First catch of a rare species unlocks its reward sticker.
SPECIES_REWARDS: Final[dict[str, str]] = {
    "pufferfish": REWARD_GOLDEN_STAR,
    "lava-eel": REWARD_PEARL_GLAZE,
    "legend": REWARD_LEGEND_CROWN,
}

IRIDIUM_SPARKLE_TOTAL_CATCHES: Final = 10

MIN_CATCH_GOLD: Final = 1
MAX_CATCH_GOLD: Final = 10_000


def earned_reward_stickers(caught_species_ids: Iterable[str], total_fish_caught: int) -> list[str]:
    """Return every reward sticker the tally has earned, in display order."""
    caught = set(caught_species_ids)
    earned = {
        sticker_id
        for species_id, sticker_id in SPECIES_REWARDS.items()
        if species_id in caught
    }
    if total_fish_caught >= IRIDIUM_SPARKLE_TOTAL_CATCHES:
        earned.add(REWARD_IRIDIUM_SPARKLE)
    return [sticker_id for sticker_id in REWARD_STICKER_IDS if sticker_id in earned]
