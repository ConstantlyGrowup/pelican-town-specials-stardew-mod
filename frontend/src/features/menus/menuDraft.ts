import type { components } from "../../api/generated/schema";
import type { DisplayMode, LayoutPreset } from "./menuLayout";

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
  templateId: string;
  layoutPreset: LayoutPreset;
  items: DraftItem[];
};

export function draftFromView(view: MenuDetailView): MenuDraft {
  return {
    menuSlug: view.menuSlug,
    title: view.title,
    subtitle: view.subtitle,
    templateId: view.templateId,
    layoutPreset: view.layoutPreset,
    items: view.items.map((item) => ({
      blockId: item.blockId,
      dishId: item.dishId,
      displayMode: item.displayMode,
      titleOverride: item.titleOverride,
      blurbOverride: item.blurbOverride,
      priceLabelOverride: item.priceLabelOverride,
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
    templateId: draft.templateId,
    layoutPreset: draft.layoutPreset,
    items: draft.items.map((item) => ({
      blockId: item.blockId,
      dishId: item.dishId,
      displayMode: item.displayMode,
      titleOverride: blankToNull(item.titleOverride),
      blurbOverride: blankToNull(item.blurbOverride),
      priceLabelOverride: blankToNull(item.priceLabelOverride),
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
    })),
  };
}

export function itemTitle(item: DraftItem): string {
  return blankToNull(item.titleOverride) ?? item.dish?.displayName ?? "";
}

export function itemBlurb(item: DraftItem): string {
  return blankToNull(item.blurbOverride) ?? item.dish?.description ?? "";
}

export function itemPrice(item: DraftItem): string {
  return blankToNull(item.priceLabelOverride) ?? (item.dish ? `${item.dish.sellPrice}G` : "");
}

export function sameDraft(a: MenuDraft | null, b: MenuDraft | null): boolean {
  if (!a || !b) return a === b;
  return JSON.stringify(toUpdateBody(a)) === JSON.stringify(toUpdateBody(b));
}
