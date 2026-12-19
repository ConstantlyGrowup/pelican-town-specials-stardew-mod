/**
 * Client-side 1200×1600 poster export (Tech Pack T4). Browser only: tests mock
 * this module. Uses the same rectangles as the on-screen canvas.
 */

import { assetUrl } from "../../api/client";
import { itemBlurb, itemPrice, itemTitle, itemsOnPage, menuAuthor, type MenuDraft, type MenuTemplateView } from "./menuDraft";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  MENU_FONT_STACK,
  SIGNATURE_FONT_SIZE,
  SIGNATURE_PADDING,
  cardLayout,
  cardTypography,
  classicRowLayout,
  effectiveMode,
  fitRect,
  headerTypography,
  imageAssetId,
  layoutBlocks,
  pixelIconRect,
  signatureRect,
  wrapText,
  type Rect,
} from "./menuLayout";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function hexToRgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

function drawCover(context: CanvasRenderingContext2D, image: HTMLImageElement, box: Rect) {
  const drawn = fitRect(image.naturalWidth, image.naturalHeight, box, "cover");
  context.save();
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.clip();
  context.drawImage(image, drawn.x, drawn.y, drawn.width, drawn.height);
  context.restore();
}

/**
 * The poster is drawn on a canvas, which silently falls back to another font
 * if the pixel font has not loaded yet: load it and wait for every face first.
 */
export async function ensureMenuFontLoaded(): Promise<void> {
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  if (!fonts) {
    return;
  }
  try {
    await fonts.load('16px "PTS Pixel"');
    await fonts.ready;
  } catch {
    // Drawing still works with the fallback font.
  }
}

/** Render one page of the menu (Tech Pack T4B: menus may have up to six). */
export async function renderMenuPoster(
  draft: MenuDraft,
  template: MenuTemplateView,
  pageIndex = 0,
): Promise<Blob> {
  await ensureMenuFontLoaded();
  const pageItems = itemsOnPage(draft, pageIndex);
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("canvas unavailable");
  }

  const paper = await loadImage(template.paperUrl);
  if (paper) {
    context.drawImage(paper, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  } else {
    context.fillStyle = template.cardBackgroundColor;
    context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  // Header: title and optional subtitle centred in the safe rectangle.
  const header = template.headerSafeRect;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const centerX = header.x + header.width / 2;
  const { titleSize, subtitleSize } = headerTypography(header, Boolean(draft.subtitle));
  context.fillStyle = template.primaryTextColor;
  context.font = `400 ${titleSize}px ${MENU_FONT_STACK}`;
  const titleLine = wrapText(draft.title, header.width, (value) => context.measureText(value).width, 1)[0] ?? "";
  if (draft.subtitle) {
    context.fillText(titleLine, centerX, header.y + header.height * 0.34);
    context.fillStyle = template.secondaryTextColor;
    context.font = `400 ${subtitleSize}px ${MENU_FONT_STACK}`;
    const subtitleLine =
      wrapText(draft.subtitle, header.width, (value) => context.measureText(value).width, 1)[0] ?? "";
    context.fillText(subtitleLine, centerX, header.y + header.height * 0.8);
  } else {
    context.fillText(titleLine, centerX, header.y + header.height / 2);
  }

  // The author's name tag, in the same place as on the editor canvas.
  const tag = signatureRect(template.bodySafeRect);
  context.font = `400 ${SIGNATURE_FONT_SIZE}px ${MENU_FONT_STACK}`;
  const signature =
    wrapText(`— ${menuAuthor(draft)} —`, tag.width - SIGNATURE_PADDING * 2, (value) => context.measureText(value).width, 1)[0] ?? "";
  const tagWidth = context.measureText(signature).width + SIGNATURE_PADDING * 2;
  const tagCenter = tag.x + tag.width / 2;
  context.fillStyle = template.cardBackgroundColor;
  context.fillRect(tagCenter - tagWidth / 2, tag.y, tagWidth, tag.height);
  context.fillStyle = template.secondaryTextColor;
  context.fillText(signature, tagCenter, tag.y + tag.height / 2);

  const rects = layoutBlocks(draft.layoutPreset, pageItems, template.bodySafeRect);
  const classic = draft.layoutPreset === "CLASSIC_LIST";
  const pictures = await Promise.all(
    pageItems.map((item) => {
      if (classic) return Promise.resolve(null);
      const id = imageAssetId(effectiveMode(item.displayMode, item.dish), item.dish);
      const url = assetUrl(id);
      return url ? loadImage(url) : Promise.resolve(null);
    }),
  );

  pageItems.forEach((item, index) => {
    const card = rects[index];
    if (classic) {
      // `Dish name ·········· 325G`
      const row = classicRowLayout(card);
      const measureRow = (value: string) => context.measureText(value).width;
      context.textBaseline = "middle";
      context.textAlign = "left";
      context.fillStyle = template.primaryTextColor;
      context.font = `400 ${row.fontSize}px ${MENU_FONT_STACK}`;
      const centerY = row.title.y + row.title.height / 2;
      context.fillText(wrapText(itemTitle(item), row.title.width, measureRow, 1)[0] ?? "", row.title.x, centerY);
      context.textAlign = "right";
      context.fillText(itemPrice(item), row.price.x + row.price.width, centerY);
      context.fillStyle = template.secondaryTextColor;
      for (let dotX = row.leader.x; dotX < row.leader.x + row.leader.width; dotX += 14) {
        context.fillRect(dotX, centerY + row.fontSize * 0.3, 4, 4);
      }
      return;
    }
    const mode = effectiveMode(item.displayMode, item.dish);
    const withImage = mode !== null && mode !== "NONE";
    const layout = cardLayout(card, withImage, itemTitle(item));
    const type = cardTypography(layout, item.hideBlurb ? "" : itemBlurb(item));
    context.fillStyle = hexToRgba(template.cardBackgroundColor, 0.9);
    context.fillRect(card.x, card.y, card.width, card.height);
    context.strokeStyle = hexToRgba(template.secondaryTextColor, 0.55);
    context.lineWidth = 3;
    context.strokeRect(card.x + 1.5, card.y + 1.5, card.width - 3, card.height - 3);

    const picture = withImage ? pictures[index] : null;
    if (picture && mode === "PIXEL_ICON") {
      context.imageSmoothingEnabled = false;
      const icon = pixelIconRect(layout.image, picture.naturalWidth || 16);
      context.drawImage(picture, icon.x, icon.y, icon.width, icon.height);
      context.imageSmoothingEnabled = true;
    } else if (picture && mode === "PREVIEW") {
      const drawn = fitRect(picture.naturalWidth, picture.naturalHeight, layout.image, "contain");
      context.drawImage(picture, drawn.x, drawn.y, drawn.width, drawn.height);
    } else if (picture) {
      drawCover(context, picture, layout.image);
    }

    const measure = (value: string) => context.measureText(value).width;
    context.textBaseline = "top";
    context.textAlign = "left";
    context.fillStyle = template.primaryTextColor;
    context.font = `400 ${type.titleSize}px ${MENU_FONT_STACK}`;
    const title = wrapText(itemTitle(item), layout.title.width, measure, 1)[0] ?? "";
    context.fillText(title, layout.title.x, layout.title.y);

    context.font = `400 ${type.priceSize}px ${MENU_FONT_STACK}`;
    if (layout.horizontal && withImage) {
      context.fillText(itemPrice(item), layout.price.x, layout.price.y);
    } else {
      context.textAlign = "right";
      context.fillText(itemPrice(item), layout.price.x + layout.price.width, layout.price.y);
      context.textAlign = "left";
    }

    context.fillStyle = template.secondaryTextColor;
    context.font = `400 ${type.blurbSize}px ${MENU_FONT_STACK}`;
    const lines = item.hideBlurb ? [] : wrapText(itemBlurb(item), layout.blurb.width, measure, type.blurbLines);
    lines.forEach((line, lineIndex) => {
      context.fillText(line, layout.blurb.x, layout.blurb.y + lineIndex * Math.round(type.blurbSize * 1.4));
    });
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("poster encoding failed"))), "image/png");
  });
}

/** Save a blob through the browser (works inside the desktop window too). */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
