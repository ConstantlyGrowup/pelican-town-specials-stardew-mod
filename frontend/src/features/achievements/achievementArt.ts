import blueprintDish from "../../assets/achievements/ach-first-blueprint-dish.png";
import fishCaught from "../../assets/achievements/ach-first-fish-caught.png";
import gusDish from "../../assets/achievements/ach-first-gus-dish.png";
import importMenu from "../../assets/achievements/ach-first-import-menu.png";
import menuCreated from "../../assets/achievements/ach-first-menu-created.png";
import modExport from "../../assets/achievements/ach-first-mod-export.png";
import shopBadge from "../../assets/achievements/ach-first-shop-badge.png";
import fiveDishes from "../../assets/achievements/ach-five-dishes-collected.png";
import townThanks from "../../assets/achievements/ach-pelican-town-thanks.png";
import trophyUrl from "../../assets/ui/t7/icon-achievement-trophy.png";
import type { Language } from "../../i18n/copy";
import type { AchievementView } from "./achievementStore";

export const GRAND_FINALE = "pelican_town_thank_you";

const BADGES: Record<string, string> = {
  first_import_menu: importMenu,
  first_gus_dish: gusDish,
  first_blueprint_dish: blueprintDish,
  first_menu_created: menuCreated,
  first_mod_export: modExport,
  first_fish_caught: fishCaught,
  first_shop_badge: shopBadge,
  five_dishes_collected: fiveDishes,
  [GRAND_FINALE]: townThanks,
};

export { trophyUrl };

export function achievementBadgeUrl(achievementId: string): string {
  return BADGES[achievementId] ?? trophyUrl;
}

export function achievementTitle(item: AchievementView, locale: Language): string {
  return locale === "zh-CN" ? item.titleZh : item.titleEn;
}

export function achievementHint(item: AchievementView, locale: Language): string {
  return locale === "zh-CN" ? item.hintZh : item.hintEn;
}

export function achievementStickerLabel(item: AchievementView, locale: Language): string | null {
  return locale === "zh-CN" ? item.rewardStickerLabelZh : item.rewardStickerLabelEn;
}
