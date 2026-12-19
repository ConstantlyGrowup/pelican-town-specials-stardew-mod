import type { components } from "../../api/generated/schema";
import { stableHash } from "../stableHash";
import { MAX_MENU_PAGES, availableModes, effectiveMode, type DisplayMode, type LayoutPreset } from "./menuLayout";

export type MenuDetailView = components["schemas"]["MenuDetailView"];
export type MenuDishView = components["schemas"]["MenuDishView"];
export type MenuTemplateView = components["schemas"]["MenuTemplateView"];
export type MenuTemplatesView = components["schemas"]["MenuTemplatesView"];
export type UpdateMenuRequest = components["schemas"]["UpdateMenuRequest"];

export type DraftItem = {
  blockId: string;
  dishId: string;
  displayMode: DisplayMode;
  titleOverride: string | null;
  blurbOverride: string | null;
  priceLabelOverride: string | null;
  sellPriceOverride: number | null;
  hideBlurb: boolean;
  pageIndex: number;
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  dish: MenuDishView | null;
};

export type MenuDraft = {
  menuSlug: string;
  title: string;
  subtitle: string | null;
  /** What the player typed; blank means "use the fallback". */
  authorName: string | null;
  /** The friend an imported menu came from, or this install's default author. */
  fallbackAuthorName: string;
  templateId: string;
  layoutPreset: LayoutPreset;
  pageCount: number;
  /** Global order; each page shows its items in this order. */
  items: DraftItem[];
};

/** Keep a menu-specific suffix so two displays can have the same title. */
export function menuSlugForTitle(title: string, menuId: string): string {
  const words = title.normalize("NFKD").toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").slice(0, 39).replace(/^-|-$/g, "");
  const suffix = menuId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
  const stem = words || "menu-" + stableHash(title.trim());
  return stem + "-" + suffix;
}

export function draftFromView(view: MenuDetailView): MenuDraft {
  return {
    menuSlug: view.menuSlug,
    title: view.title,
    subtitle: view.subtitle,
    authorName: view.authorName,
    fallbackAuthorName: view.importedFromAuthor ?? view.defaultAuthorName,
    templateId: view.templateId,
    layoutPreset: view.layoutPreset,
    pageCount: view.pageCount,
    items: view.items.map((item) => ({
      blockId: item.blockId,
      dishId: item.dishId,
      displayMode: item.displayMode,
      titleOverride: item.titleOverride,
      blurbOverride: item.blurbOverride,
      priceLabelOverride: item.priceLabelOverride,
      sellPriceOverride: item.sellPriceOverride,
      hideBlurb: item.hideBlurb,
      pageIndex: item.pageIndex,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
      dish: item.dish,
    })),
  };
}

function blankToNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed : null;
}

export function toUpdateBody(draft: MenuDraft): UpdateMenuRequest {
  return {
    menuSlug: draft.menuSlug.trim(),
    title: draft.title.trim(),
    subtitle: blankToNull(draft.subtitle),
    authorName: blankToNull(draft.authorName),
    templateId: draft.templateId,
    layoutPreset: draft.layoutPreset,
    pageCount: draft.pageCount,
    items: draft.items.map((item) => ({
      blockId: item.blockId,
      dishId: item.dishId,
      displayMode: item.displayMode,
      titleOverride: blankToNull(item.titleOverride),
      blurbOverride: blankToNull(item.blurbOverride),
      priceLabelOverride: blankToNull(item.priceLabelOverride),
      sellPriceOverride: item.sellPriceOverride,
      hideBlurb: item.hideBlurb,
      pageIndex: item.pageIndex,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
    })),
  };
}

/** The name shown on the paper and poster; mirrors the API's effectiveAuthorName. */
export function menuAuthor(draft: MenuDraft): string {
  return blankToNull(draft.authorName) ?? draft.fallbackAuthorName;
}

export function itemTitle(item: DraftItem): string {
  return blankToNull(item.titleOverride) ?? item.dish?.displayName ?? "";
}

export function itemBlurb(item: DraftItem): string {
  return blankToNull(item.blurbOverride) ?? item.dish?.description ?? "";
}

/** The price this menu sells the dish for (what the exported mod uses). */
export function itemSellPrice(item: DraftItem): number | null {
  if (item.sellPriceOverride != null) return item.sellPriceOverride;
  const legacy = /^\s*(\d{1,6})\s*[Gg]?\s*$/.exec(item.priceLabelOverride ?? "");
  if (legacy) {
    const value = Number(legacy[1]);
    if (value >= 1 && value <= 50_000) return value;
  }
  return item.dish ? item.dish.sellPrice : null;
}

export function itemPrice(item: DraftItem): string {
  const label = blankToNull(item.priceLabelOverride);
  if (label && item.sellPriceOverride == null) return label;
  const price = itemSellPrice(item);
  return price == null ? "" : `${price}G`;
}

export function sameDraft(a: MenuDraft | null, b: MenuDraft | null): boolean {
  if (!a || !b) return a === b;
  return JSON.stringify(toUpdateBody(a)) === JSON.stringify(toUpdateBody(b));
}

export function itemsOnPage(draft: MenuDraft, pageIndex: number): DraftItem[] {
  return draft.items.filter((item) => item.pageIndex === pageIndex);
}

/** Show every dish with one kind of picture; `missing` dishes do not have it and stay as they are. */
export function setAllModes(draft: MenuDraft, mode: DisplayMode): { draft: MenuDraft; missing: number } {
  let missing = 0;
  const items = draft.items.map((item) => {
    if (availableModes(item.dish).includes(mode)) return { ...item, displayMode: mode };
    missing += 1;
    return item;
  });
  return { draft: { ...draft, items }, missing };
}

export function allInMode(draft: MenuDraft, mode: DisplayMode): boolean {
  return draft.items.length > 0 && draft.items.every((item) => effectiveMode(item.displayMode, item.dish) === mode);
}

/** The open book (Tech Pack T9D): pages 1–2, 3–4 and 5–6 always face each other. */
export function spreadOf(pageIndex: number): number {
  return Math.floor(pageIndex / 2);
}

/** Pages shown on one spread; an odd last page has nothing on its right. */
export function spreadPages(spreadIndex: number, pageCount: number): { left: number; right: number | null } {
  const left = spreadIndex * 2;
  return { left, right: left + 1 < pageCount ? left + 1 : null };
}

/** Swap two blocks: they trade places (and pages) in the reading order. */
export function swapItems(draft: MenuDraft, blockId: string, targetId: string): MenuDraft {
  const from = draft.items.findIndex((item) => item.blockId === blockId);
  const to = draft.items.findIndex((item) => item.blockId === targetId);
  if (from < 0 || to < 0 || from === to) return draft;
  const items = [...draft.items];
  const moving = items[from];
  const target = items[to];
  items[from] = { ...target, pageIndex: moving.pageIndex };
  items[to] = { ...moving, pageIndex: target.pageIndex };
  return { ...draft, items };
}

/** Move a block to the end of another page. */
export function moveToPage(draft: MenuDraft, blockId: string, pageIndex: number): MenuDraft {
  const moving = draft.items.find((item) => item.blockId === blockId);
  if (!moving || pageIndex < 0 || pageIndex >= draft.pageCount || moving.pageIndex === pageIndex) return draft;
  return {
    ...draft,
    items: [
      ...draft.items.filter((item) => item.blockId !== blockId),
      { ...moving, pageIndex, x: null, y: null, w: null, h: null },
    ],
  };
}

export function removeItem(draft: MenuDraft, blockId: string): MenuDraft {
  return { ...draft, items: draft.items.filter((item) => item.blockId !== blockId) };
}

export function addPage(draft: MenuDraft): MenuDraft {
  if (draft.pageCount >= MAX_MENU_PAGES) return draft;
  return { ...draft, pageCount: draft.pageCount + 1 };
}

/**
 * Let no page hold more than `capacity` dishes: the extra ones flow onto the
 * following pages in reading order, adding pages as needed. At the page limit
 * they flow back into free space on earlier pages. Returns null when the dishes
 * cannot fit at all, and the same draft when nothing has to move.
 */
export function fitPages(draft: MenuDraft, capacity: number): MenuDraft | null {
  if (draft.items.length > capacity * MAX_MENU_PAGES) return null;
  const pages = Array.from({ length: draft.pageCount }, (_, page) => itemsOnPage(draft, page));
  if (pages.every((page) => page.length <= capacity)) return draft;
  for (let page = 0; page < pages.length && page < MAX_MENU_PAGES - 1; page += 1) {
    const extra = pages[page].splice(capacity);
    if (extra.length > 0) pages[page + 1] = [...extra, ...(pages[page + 1] ?? [])];
  }
  for (let page = pages.length - 1; page > 0; page -= 1) {
    const extra = pages[page].splice(0, Math.max(0, pages[page].length - capacity));
    pages[page - 1].push(...extra);
  }
  return {
    ...draft,
    pageCount: pages.length,
    items: pages.flatMap((items, pageIndex) =>
      items.map((item) =>
        item.pageIndex === pageIndex ? item : { ...item, pageIndex, x: null, y: null, w: null, h: null },
      ),
    ),
  };
}

/**
 * Delete a page without losing dishes: its blocks move onto the page before it
 * (or the next one when deleting the first page), later pages shift down.
 */
export function removePage(draft: MenuDraft, pageIndex: number): MenuDraft {
  if (draft.pageCount <= 1 || pageIndex < 0 || pageIndex >= draft.pageCount) return draft;
  const destination = pageIndex === 0 ? 0 : pageIndex - 1;
  const items = draft.items.map((item) => {
    if (item.pageIndex === pageIndex) {
      return { ...item, pageIndex: destination, x: null, y: null, w: null, h: null };
    }
    return item.pageIndex > pageIndex ? { ...item, pageIndex: item.pageIndex - 1 } : item;
  });
  // Keep the merged blocks after the destination page's own blocks.
  const merged = items.filter((item, index) => draft.items[index].pageIndex === pageIndex);
  const others = items.filter((item, index) => draft.items[index].pageIndex !== pageIndex);
  const insertAt = others.reduce((last, item, index) => (item.pageIndex <= destination ? index + 1 : last), 0);
  return {
    ...draft,
    pageCount: draft.pageCount - 1,
    items: [...others.slice(0, insertAt), ...merged, ...others.slice(insertAt)],
  };
}
