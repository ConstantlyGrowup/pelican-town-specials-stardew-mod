"""Exploration achievements and their reward stickers (Tech Pack T7C).

The single source of truth for the nine milestones, their bilingual titles and
hints, and the six plate stickers (Art Pack A6) they unlock in Blueprint
Studio. Achievements are a light reward layer: recording one must never block
or slow down the business action that earned it.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Protocol

FIRST_IMPORT_MENU: Final = "first_import_menu"
FIRST_GUS_DISH: Final = "first_gus_dish"
FIRST_BLUEPRINT_DISH: Final = "first_blueprint_dish"
FIRST_MENU_CREATED: Final = "first_menu_created"
FIRST_MOD_EXPORT: Final = "first_mod_export"
FIRST_FISH_CAUGHT: Final = "first_fish_caught"
FIRST_SHOP_BADGE: Final = "first_shop_badge"
FIVE_DISHES_COLLECTED: Final = "five_dishes_collected"

PELICAN_TOWN_THANK_YOU: Final = "pelican_town_thank_you"

ACH_WAX_SEAL: Final = "ach-wax-seal"
ACH_CHEF_HAT: Final = "ach-chef-hat"
ACH_HEART_GARNISH: Final = "ach-heart-garnish"
ACH_STARDROP_GEM: Final = "ach-stardrop-gem"
ACH_FOREST_LEAF: Final = "ach-forest-leaf"
ACH_KITCHEN_SPARK: Final = "ach-kitchen-spark"

# ``five_dishes_collected``: 10+ dishes in the cookbook, or 5 the player made
# or imported (showcase dishes seeded by onboarding do not count toward the 5).
COLLECTION_TOTAL_THRESHOLD: Final = 10
COLLECTION_OWN_THRESHOLD: Final = 5


@dataclass(frozen=True, slots=True)
class AchievementSpec:
    achievement_id: str
    title_zh: str
    title_en: str
    hint_zh: str
    hint_en: str
    reward_sticker_id: str | None
    reward_bonus_trial_quota: int = 0


@dataclass(frozen=True, slots=True)
class AchievementStickerSpec:
    sticker_id: str
    label_zh: str
    label_en: str
    achievement_id: str


# Display order of the achievement wall.
_BASE_ACHIEVEMENTS: Final[tuple[AchievementSpec, ...]] = (
    AchievementSpec(
        FIRST_IMPORT_MENU,
        "第一次导入菜单",
        "First Menu Import",
        "导入一份好友分享的 .ptsmenu 菜单包",
        "Import a shared .ptsmenu package",
        ACH_WAX_SEAL,
    ),
    AchievementSpec(
        FIRST_GUS_DISH,
        "格斯的首肯",
        "Gus's Approval",
        "用「问问 Gus」将一道菜收入收集品",
        "Archive your first Ask Gus dish",
        ACH_CHEF_HAT,
    ),
    AchievementSpec(
        FIRST_BLUEPRINT_DISH,
        "零额度像素厨神",
        "Pixel Blueprint Chef",
        "用「料理蓝图」手绘并收藏一道菜",
        "Archive a dish from Blueprint Studio",
        ACH_HEART_GARNISH,
    ),
    AchievementSpec(
        FIRST_MENU_CREATED,
        "鹈鹕镇掌柜",
        "Pelican Proprietor",
        "创建并保存一张属于自己的主题菜单",
        "Save a custom menu in Menu Studio",
        ACH_STARDROP_GEM,
    ),
    AchievementSpec(
        FIRST_MOD_EXPORT,
        "搬进星露谷！",
        "Into the Valley!",
        "首次成功打包一份游戏 Mod ZIP",
        "Export your first Stardew Mod ZIP",
        ACH_FOREST_LEAF,
    ),
    AchievementSpec(
        FIRST_FISH_CAUGHT,
        "栈桥初甩竿",
        "First Pier Catch",
        "在河畔钓起你的第一条鹈鹕镇鱼",
        "Catch your first fish on the pier",
        None,
    ),
    AchievementSpec(
        FIRST_SHOP_BADGE,
        "威利的常客",
        "Willy's Regular",
        "在威利的商店用金币兑换一枚徽章",
        "Redeem a badge at Willy's Shop",
        None,
    ),
    AchievementSpec(
        FIVE_DISHES_COLLECTED,
        "小镇名厨",
        "Town Master Chef",
        "收集品中累计拥有 10 道以上料理（或 5 道自创/导入料理）",
        "Collect 10+ dishes in your Cookbook",
        ACH_KITCHEN_SPARK,
    ),
)

BASE_ACHIEVEMENT_IDS: Final = tuple(spec.achievement_id for spec in _BASE_ACHIEVEMENTS)
ACHIEVEMENTS: Final = (
    *_BASE_ACHIEVEMENTS,
    AchievementSpec(
        PELICAN_TOWN_THANK_YOU,
        "鹈鹕镇的致谢",
        "Pelican Town's Thanks",
        "集齐其余全部 8 项成就与威利商店全部 4 枚徽章，感谢一路相伴！解锁后额外获赠 +1 次公共试用额度。",
        "Unlock all 8 base achievements and collect all 4 badges from Willy's Shop. "
        "Thank you for playing! Grants +1 bonus trial quota.",
        reward_sticker_id=None,
        reward_bonus_trial_quota=1,
    ),
)

ACHIEVEMENT_IDS: Final[tuple[str, ...]] = tuple(spec.achievement_id for spec in ACHIEVEMENTS)

# Shelf order of the achievement stickers in Blueprint Studio (Art Pack A6).
ACHIEVEMENT_STICKERS: Final[tuple[AchievementStickerSpec, ...]] = (
    AchievementStickerSpec(ACH_WAX_SEAL, "远方来信火漆印", "Wax Seal", FIRST_IMPORT_MENU),
    AchievementStickerSpec(ACH_CHEF_HAT, "迷你厨师帽", "Mini Chef Hat", FIRST_GUS_DISH),
    AchievementStickerSpec(ACH_HEART_GARNISH, "暖心糖霜爱心", "Heart Garnish", FIRST_BLUEPRINT_DISH),
    AchievementStickerSpec(ACH_STARDROP_GEM, "紫星果小徽章", "Starfruit Gem", FIRST_MENU_CREATED),
    AchievementStickerSpec(ACH_FOREST_LEAF, "森林嫩叶芽", "Forest Sprout", FIRST_MOD_EXPORT),
    AchievementStickerSpec(ACH_KITCHEN_SPARK, "秘制美味星芒", "Flavor Sparkle", FIVE_DISHES_COLLECTED),
)

ACHIEVEMENT_STICKER_IDS: Final[tuple[str, ...]] = tuple(
    sticker.sticker_id for sticker in ACHIEVEMENT_STICKERS
)


def achievement(achievement_id: str) -> AchievementSpec | None:
    return next((spec for spec in ACHIEVEMENTS if spec.achievement_id == achievement_id), None)


def achievement_sticker(sticker_id: str) -> AchievementStickerSpec | None:
    return next((spec for spec in ACHIEVEMENT_STICKERS if spec.sticker_id == sticker_id), None)


def sticker_unlock_hint_zh(sticker: AchievementStickerSpec) -> str:
    spec = achievement(sticker.achievement_id)
    title = spec.title_zh if spec else sticker.achievement_id
    return f"解锁成就「{title}」获得"


def sticker_unlock_hint_en(sticker: AchievementStickerSpec) -> str:
    spec = achievement(sticker.achievement_id)
    title = spec.title_en if spec else sticker.achievement_id
    return f"Unlock the achievement “{title}”"


def collection_milestone_reached(total_dishes: int, own_dishes: int) -> bool:
    return total_dishes >= COLLECTION_TOTAL_THRESHOLD or own_dishes >= COLLECTION_OWN_THRESHOLD


class AchievementRecorder(Protocol):
    """What business services see: fire-and-forget, never raises."""

    def record(self, *achievement_ids: str) -> None: ...

    def check_collection(self) -> None: ...

    def check_grand_finale(self) -> None: ...


class NoopAchievementRecorder:
    def check_grand_finale(self) -> None:
        return None

    def record(self, *achievement_ids: str) -> None:
        return None

    def check_collection(self) -> None:
        return None
