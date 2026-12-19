/**
 * Pure layout maths for the 1200×1600 menu paper (Tech Pack T4).
 *
 * The editor canvas (DOM) and the exported poster (Canvas 2D) both place
 * every block from these rectangles, so what you see is what you export.
 */

export const CANVAS_WIDTH = 1200;
export const CANVAS_HEIGHT = 1600;
export const MAX_MENU_ITEMS = 36;
export const MAX_MENU_PAGES = 6;
const GAP = 24;
const CARD_PADDING = 18;

export type Rect = { x: number; y: number; width: number; height: number };

export type LayoutPreset = "TWO_HERO" | "FOUR_GRID" | "SIX_COLUMNS" | "FREEFORM" | "CLASSIC_LIST";
export type DisplayMode = "PREVIEW" | "ORIGINAL" | "PIXEL_ICON" | "NONE";

export type FreeformBox = {
  x?: number | null;
  y?: number | null;
  w?: number | null;
  h?: number | null;
};

function grid(preset: Exclude<LayoutPreset, "FREEFORM">, count: number): { cols: number; rows: number } {
  switch (preset) {
    case "TWO_HERO":
      return { cols: 1, rows: Math.max(2, count) };
    case "FOUR_GRID":
      return { cols: 2, rows: Math.max(2, Math.ceil(count / 2)) };
    case "SIX_COLUMNS":
      return { cols: 2, rows: Math.max(3, Math.ceil(count / 2)) };
    case "CLASSIC_LIST": {
      // A tavern price list: one column of 8–10 lines, two columns beyond that.
      const cols = count > 10 ? 2 : 1;
      return { cols, rows: Math.max(8, Math.ceil(count / cols)) };
    }
  }
}

const CLASSIC_GAP = 12;

/** Grid slot `index` of `count` blocks inside the body rectangle. */
export function gridRect(preset: Exclude<LayoutPreset, "FREEFORM">, index: number, count: number, body: Rect): Rect {
  const { cols, rows } = grid(preset, count);
  const gap = preset === "CLASSIC_LIST" ? CLASSIC_GAP : GAP;
  const width = (body.width - GAP * (cols - 1)) / cols;
  const height = (body.height - gap * (rows - 1)) / rows;
  // Classic lists fill column by column, like a printed price list.
  const col = preset === "CLASSIC_LIST" ? Math.floor(index / rows) : index % cols;
  const row = preset === "CLASSIC_LIST" ? index % rows : Math.floor(index / cols);
  return {
    x: Math.round(body.x + col * (width + GAP)),
    y: Math.round(body.y + row * (height + gap)),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** Tech Pack T9D: the author's name tag in the strip below the dishes. */
export const SIGNATURE_FONT_SIZE = 26;
export const SIGNATURE_PADDING = 14;
const SIGNATURE_WIDTH = 600;

/** The area the (centred) name tag may fill; it shrinks to fit the name. */
export function signatureRect(body: Rect): Rect {
  return {
    x: Math.round(body.x + (body.width - SIGNATURE_WIDTH) / 2),
    y: body.y + body.height + 8,
    width: SIGNATURE_WIDTH,
    height: 32,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** The normalized (0..1, relative to the body rect) box of a grid slot. */
export function toFreeform(rect: Rect, body: Rect): Required<{ [K in keyof FreeformBox]: number }> {
  return {
    x: clamp01((rect.x - body.x) / body.width),
    y: clamp01((rect.y - body.y) / body.height),
    w: clamp01(rect.width / body.width),
    h: clamp01(rect.height / body.height),
  };
}

const MIN_FREEFORM_SIZE = 0.12;

export function freeformRect(box: FreeformBox, fallback: Rect, body: Rect): Rect {
  if (box.x == null || box.y == null || box.w == null || box.h == null) {
    return fallback;
  }
  const w = Math.max(MIN_FREEFORM_SIZE, box.w);
  const h = Math.max(MIN_FREEFORM_SIZE, box.h);
  const x = Math.min(box.x, 1 - w);
  const y = Math.min(box.y, 1 - h);
  return {
    x: Math.round(body.x + Math.max(0, x) * body.width),
    y: Math.round(body.y + Math.max(0, y) * body.height),
    width: Math.round(w * body.width),
    height: Math.round(h * body.height),
  };
}

/** Every block's rectangle on the 1200×1600 paper, in item order. */
export function layoutBlocks(preset: LayoutPreset, items: FreeformBox[], body: Rect): Rect[] {
  return items.map((item, index) => {
    if (preset === "FREEFORM") {
      return freeformRect(item, gridRect("FOUR_GRID", index, items.length, body), body);
    }
    return gridRect(preset, index, items.length, body);
  });
}

export type CardLayout = {
  image: Rect;
  title: Rect;
  price: Rect;
  blurb: Rect;
  /** Horizontal cards put the picture left of the text. */
  horizontal: boolean;
};

/** Split one card into picture and text areas; `withImage: false` is text only. */
export function cardLayout(card: Rect, withImage = true): CardLayout {
  const inner: Rect = {
    x: card.x + CARD_PADDING,
    y: card.y + CARD_PADDING,
    width: card.width - CARD_PADDING * 2,
    height: card.height - CARD_PADDING * 2,
  };
  if (!withImage) {
    const titleHeight = Math.round(Math.min(56, Math.max(28, inner.height * 0.22)));
    return {
      horizontal: true,
      image: { x: inner.x, y: inner.y, width: 0, height: 0 },
      title: { x: inner.x, y: inner.y, width: Math.round(inner.width * 0.72), height: titleHeight },
      price: {
        x: inner.x + Math.round(inner.width * 0.72),
        y: inner.y,
        width: inner.width - Math.round(inner.width * 0.72),
        height: titleHeight,
      },
      blurb: {
        x: inner.x,
        y: inner.y + titleHeight + 8,
        width: inner.width,
        height: Math.max(0, inner.height - titleHeight - 8),
      },
    };
  }
  const horizontal = card.width >= card.height * 1.25;
  if (horizontal) {
    const imageSize = Math.min(inner.height, Math.round(inner.width * 0.48));
    const textX = inner.x + imageSize + CARD_PADDING;
    const textWidth = inner.x + inner.width - textX;
    const titleHeight = Math.round(Math.min(56, inner.height * 0.24));
    return {
      horizontal,
      image: { x: inner.x, y: inner.y + Math.round((inner.height - imageSize) / 2), width: imageSize, height: imageSize },
      title: { x: textX, y: inner.y, width: textWidth, height: titleHeight },
      price: { x: textX, y: inner.y + titleHeight, width: textWidth, height: Math.round(titleHeight * 0.75) },
      blurb: {
        x: textX,
        y: inner.y + Math.round(titleHeight * 1.9),
        width: textWidth,
        height: Math.max(0, inner.height - Math.round(titleHeight * 1.9)),
      },
    };
  }
  const imageHeight = Math.round(inner.height * 0.56);
  const titleHeight = Math.round(Math.min(48, inner.height * 0.13));
  const textY = inner.y + imageHeight + 10;
  return {
    horizontal,
    image: { x: inner.x, y: inner.y, width: inner.width, height: imageHeight },
    title: { x: inner.x, y: textY, width: Math.round(inner.width * 0.7), height: titleHeight },
    price: {
      x: inner.x + Math.round(inner.width * 0.7),
      y: textY,
      width: inner.width - Math.round(inner.width * 0.7),
      height: titleHeight,
    },
    blurb: {
      x: inner.x,
      y: textY + titleHeight + 4,
      width: inner.width,
      height: Math.max(0, inner.y + inner.height - (textY + titleHeight + 4)),
    },
  };
}

/** Fit `source` inside `box` (contain) or over it (cover); returns the drawn rect. */
export function fitRect(sourceWidth: number, sourceHeight: number, box: Rect, mode: "contain" | "cover"): Rect {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return box;
  }
  const scale =
    mode === "contain"
      ? Math.min(box.width / sourceWidth, box.height / sourceHeight)
      : Math.max(box.width / sourceWidth, box.height / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

/** Largest integer zoom of a 16×16 icon that fits the box, for crisp pixels. */
export function pixelIconRect(box: Rect, size = 16): Rect {
  const zoom = Math.max(1, Math.floor(Math.min(box.width, box.height) / size));
  const edge = size * zoom;
  return {
    x: Math.round(box.x + (box.width - edge) / 2),
    y: Math.round(box.y + (box.height - edge) / 2),
    width: edge,
    height: edge,
  };
}

export type ImageSource = {
  previewAssetId?: string | null;
  originalImageAssetId?: string | null;
  icon16AssetId?: string | null;
};

/** The picture a block shows; a two-picture dish never offers PREVIEW. */
export function availableModes(dish: ImageSource | null | undefined): DisplayMode[] {
  if (!dish) {
    return ["NONE"];
  }
  const modes: DisplayMode[] = [];
  if (dish.previewAssetId) modes.push("PREVIEW");
  if (dish.originalImageAssetId) modes.push("ORIGINAL");
  if (dish.icon16AssetId) modes.push("PIXEL_ICON");
  modes.push("NONE");
  return modes;
}

export function effectiveMode(mode: DisplayMode, dish: ImageSource | null | undefined): DisplayMode | null {
  if (mode === "NONE") {
    return "NONE";
  }
  const modes = availableModes(dish).filter((candidate) => candidate !== "NONE");
  if (modes.includes(mode)) {
    return mode;
  }
  return modes.find((candidate) => candidate !== "PREVIEW") ?? modes[0] ?? null;
}

export function imageAssetId(mode: DisplayMode | null, dish: ImageSource | null | undefined): string | null {
  if (!dish || !mode || mode === "NONE") return null;
  if (mode === "PREVIEW") return dish.previewAssetId ?? null;
  if (mode === "ORIGINAL") return dish.originalImageAssetId ?? null;
  return dish.icon16AssetId ?? null;
}

/** Break text into at most `maxLines` lines that fit `maxWidth` (CJK-safe). */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (value: string) => number,
  maxLines: number,
): string[] {
  if (maxLines <= 0) {
    return [];
  }
  const tokens = text.replace(/\s+/g, " ").trim().match(/[A-Za-z0-9'’.,!?-]+|\s|./gu) ?? [];
  const lines: string[] = [];
  let current = "";
  let truncated = false;
  for (const token of tokens) {
    const candidate = current + token;
    if (current === "" || measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    lines.push(current.trimEnd());
    if (lines.length === maxLines) {
      truncated = true;
      current = "";
      break;
    }
    current = token.trimStart();
  }
  if (current) {
    lines.push(current.trimEnd());
  }
  if (truncated) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && measure(`${last}…`) > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last}…`;
  }
  return lines.filter((line) => line.length > 0);
}

export type CardTypography = { titleSize: number; priceSize: number; blurbSize: number; blurbLines: number };

/** Font sizes and blurb line budget for one card, shared by editor and poster. */
export function cardTypography(layout: CardLayout): CardTypography {
  const titleSize = Math.max(18, Math.min(36, Math.round(layout.title.height * 0.62)));
  const blurbSize = Math.max(14, Math.min(24, Math.round(titleSize * 0.68)));
  const lineHeight = Math.round(blurbSize * 1.4);
  return {
    titleSize,
    priceSize: Math.max(16, Math.round(titleSize * 0.8)),
    blurbSize,
    blurbLines: Math.max(0, Math.min(5, Math.floor(layout.blurb.height / lineHeight))),
  };
}

/**
 * Tech Pack T5A: menus speak in the bundled offline pixel font (Fusion Pixel
 * 12px, SIL OFL 1.1). It ships one weight, so menu text is drawn at 400 to
 * avoid smeared faux-bold.
 */
export const MENU_FONT_STACK = '"PTS Pixel", "Fusion Pixel 12px Proportional zh_hans", monospace';

export type ClassicRowLayout = { title: Rect; leader: Rect; price: Rect; fontSize: number };

/** One `Dish name ········ 325G` line of the classic price list. */
export function classicRowLayout(row: Rect): ClassicRowLayout {
  const fontSize = Math.max(20, Math.min(40, Math.round(row.height * 0.42)));
  const priceWidth = Math.round(fontSize * 4.2);
  const titleWidth = Math.round((row.width - priceWidth) * 0.62);
  const baseline = { y: row.y + Math.round((row.height - fontSize * 1.3) / 2), height: Math.round(fontSize * 1.3) };
  return {
    fontSize,
    title: { x: row.x + 12, ...baseline, width: titleWidth - 12 },
    leader: { x: row.x + titleWidth + 8, ...baseline, width: row.width - titleWidth - priceWidth - 16 },
    price: { x: row.x + row.width - priceWidth, ...baseline, width: priceWidth - 12 },
  };
}
