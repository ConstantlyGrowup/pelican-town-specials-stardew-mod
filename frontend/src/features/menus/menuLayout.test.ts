import { describe, expect, it } from "vitest";
import {
  availableModes,
  cardLayout,
  cardTypography,
  classicRowLayout,
  effectiveMode,
  fitRect,
  freeformRect,
  gridRect,
  imageAssetId,
  layoutBlocks,
  pixelIconRect,
  signatureRect,
  toFreeform,
  wrapText,
  type Rect,
} from "./menuLayout";

const body: Rect = { x: 80, y: 200, width: 1040, height: 1300 };

function inside(rect: Rect) {
  expect(rect.x).toBeGreaterThanOrEqual(body.x);
  expect(rect.y).toBeGreaterThanOrEqual(body.y);
  expect(rect.x + rect.width).toBeLessThanOrEqual(body.x + body.width + 1);
  expect(rect.y + rect.height).toBeLessThanOrEqual(body.y + body.height + 1);
}

describe("author signature (Tech Pack T9D)", () => {
  it("sits centred between the dishes and the paper's bottom edge", () => {
    const rect = signatureRect(body);
    expect(rect.y).toBeGreaterThanOrEqual(body.y + body.height);
    expect(rect.y + rect.height).toBeLessThanOrEqual(1550);
    expect(rect.x + rect.width / 2).toBe(600);
  });
});

describe("menu layout presets", () => {
  it("stacks two featured dishes full width", () => {
    const [first, second] = layoutBlocks("TWO_HERO", [{}, {}], body);
    expect(first).toEqual({ x: 80, y: 200, width: 1040, height: 638 });
    expect(second.y).toBe(200 + 638 + 24);
    inside(second);
  });

  it("uses a 2×2 grid for four dishes and two columns of three for six", () => {
    const four = layoutBlocks("FOUR_GRID", [{}, {}, {}, {}], body);
    expect(four.map((rect) => [rect.x, rect.y])).toEqual([
      [80, 200],
      [612, 200],
      [80, 862],
      [612, 862],
    ]);
    const six = layoutBlocks("SIX_COLUMNS", Array.from({ length: 6 }, () => ({})), body);
    expect(new Set(six.map((rect) => rect.x)).size).toBe(2);
    expect(new Set(six.map((rect) => rect.y)).size).toBe(3);
    six.forEach(inside);
  });

  it("grows rows instead of overflowing the paper", () => {
    const twelve = layoutBlocks("SIX_COLUMNS", Array.from({ length: 12 }, () => ({})), body);
    twelve.forEach(inside);
  });

  it("places freeform blocks by their normalized box and falls back to the grid", () => {
    const [placed, fallback] = layoutBlocks("FREEFORM", [{ x: 0.5, y: 0.25, w: 0.4, h: 0.3 }, {}], body);
    expect(placed).toEqual({ x: 600, y: 525, width: 416, height: 390 });
    expect(fallback).toEqual(gridRect("FOUR_GRID", 1, 2, body));
  });

  it("keeps freeform boxes on the paper and above a minimum size", () => {
    const rect = freeformRect({ x: 0.95, y: 0.95, w: 0.01, h: 0.5 }, body, body);
    expect(rect.width).toBe(Math.round(0.12 * body.width));
    inside(rect);
  });

  it("round-trips a grid slot through the normalized freeform box", () => {
    const slot = gridRect("FOUR_GRID", 3, 4, body);
    expect(freeformRect(toFreeform(slot, body), body, body)).toEqual(slot);
  });
});

describe("card contents", () => {
  it("puts the picture beside the text on wide cards and above it on tall ones", () => {
    const wide = cardLayout({ x: 0, y: 0, width: 1040, height: 400 });
    expect(wide.horizontal).toBe(true);
    expect(wide.title.x).toBeGreaterThan(wide.image.x + wide.image.width);
    const tall = cardLayout({ x: 0, y: 0, width: 500, height: 640 });
    expect(tall.horizontal).toBe(false);
    expect(tall.title.y).toBeGreaterThan(tall.image.y + tall.image.height);
  });

  it("scales a 16×16 icon by whole pixels only", () => {
    expect(pixelIconRect({ x: 0, y: 0, width: 100, height: 70 })).toEqual({ x: 18, y: 3, width: 64, height: 64 });
  });

  it("fits pictures by contain and cover", () => {
    const box = { x: 0, y: 0, width: 200, height: 100 };
    expect(fitRect(100, 100, box, "contain")).toEqual({ x: 50, y: 0, width: 100, height: 100 });
    expect(fitRect(100, 100, box, "cover")).toEqual({ x: 0, y: -50, width: 200, height: 200 });
  });
});

describe("readable card text", () => {
  it("keeps closing punctuation with the character before it", () => {
    const measure = (value: string) => value.length;
    expect(wrapText("奶香更加平衡。", 6, measure, 3)).toEqual(["奶香更加平", "衡。"]);
    expect(wrapText("冰绿茶，奶霜", 3, measure, 3)).toEqual(["冰绿", "茶，奶", "霜"]);
  });

  const hero: Rect = { x: 0, y: 0, width: 1040, height: 638 };
  const quarter: Rect = { x: 0, y: 0, width: 508, height: 638 };
  const long = "将小麦粉制成的柔软蛋糕胚浸入浓缩咖啡，叠入细腻奶酪与糖的奶油层，".repeat(8);

  it("prints short names and blurbs large", () => {
    const layout = cardLayout(hero, true, "蓝莓咖啡提拉米苏");
    expect(layout.titleSize).toBeGreaterThanOrEqual(50);
    expect(cardTypography(layout, "冷藏后配上蓝莓，口感清爽。").blurbSize).toBeGreaterThanOrEqual(34);
  });

  it.each([
    ["two featured", hero, 35, 24],
    ["four grid", quarter, 30, 20],
  ])("shrinks long text back to the old sizes, never below (%s)", (_name, card, title, blurb) => {
    const layout = cardLayout(card, true, "特别特别特别特别特别特别特别长的菜名");
    expect(layout.titleSize).toBe(title);
    expect(cardTypography(layout, long).blurbSize).toBe(blurb);
  });

  it("keeps the text inside the card at every size", () => {
    for (const card of [hero, quarter, { ...quarter, height: 417 }, { ...quarter, height: 120 }]) {
      for (const title of ["茶", "草莓奶酪茶点酥", long]) {
        const layout = cardLayout(card, true, title);
        const type = cardTypography(layout, long);
        const lines = type.blurbLines * Math.round(type.blurbSize * 1.4);
        expect(layout.blurb.y + Math.min(lines, layout.blurb.height)).toBeLessThanOrEqual(card.height);
        expect(lines).toBeLessThanOrEqual(Math.max(0, layout.blurb.height));
      }
    }
  });
});

describe("display modes", () => {
  const three = { previewAssetId: "p", originalImageAssetId: "o", icon16AssetId: "i" };
  const two = { previewAssetId: null, originalImageAssetId: "o", icon16AssetId: "i" };

  it("never offers the attribute preview for a two-picture dish", () => {
    expect(availableModes(three)).toEqual(["PREVIEW", "ORIGINAL", "PIXEL_ICON", "NONE"]);
    expect(availableModes(two)).toEqual(["ORIGINAL", "PIXEL_ICON", "NONE"]);
    expect(effectiveMode("NONE", three)).toBe("NONE");
    expect(imageAssetId("NONE", three)).toBeNull();
    expect(effectiveMode("PREVIEW", two)).toBe("ORIGINAL");
    expect(imageAssetId(effectiveMode("PREVIEW", two), two)).toBe("o");
    expect(imageAssetId("PIXEL_ICON", three)).toBe("i");
  });

  it("offers only the pixel icon or no picture for a pixel-only dish", () => {
    const one = { previewAssetId: null, originalImageAssetId: null, icon16AssetId: "i" };
    expect(availableModes(one)).toEqual(["PIXEL_ICON", "NONE"]);
    expect(effectiveMode("PREVIEW", one)).toBe("PIXEL_ICON");
    expect(effectiveMode("ORIGINAL", one)).toBe("PIXEL_ICON");
    expect(effectiveMode("NONE", one)).toBe("NONE");
    expect(imageAssetId(effectiveMode("ORIGINAL", one), one)).toBe("i");
  });
});

describe("text wrapping", () => {
  const measure = (value: string) => value.length * 10;

  it("breaks CJK text by character and ends with an ellipsis when cut", () => {
    expect(wrapText("鹈鹕镇的春日下午茶", 40, measure, 2)).toEqual(["鹈鹕镇的", "春日下…"]);
    expect(wrapText("鹈鹕镇", 40, measure, 2)).toEqual(["鹈鹕镇"]);
  });

  it("keeps English words whole", () => {
    expect(wrapText("Pumpkin soup tonight", 80, measure, 3)).toEqual(["Pumpkin", "soup", "tonight"]);
  });
});

describe("classic price list (T4B)", () => {
  it("lists up to ten lines in one column and switches to two columns beyond that", () => {
    const ten = layoutBlocks("CLASSIC_LIST", Array.from({ length: 10 }, () => ({})), body);
    expect(new Set(ten.map((rect) => rect.x)).size).toBe(1);
    expect(ten[1].y).toBeGreaterThan(ten[0].y);
    ten.forEach(inside);

    const fourteen = layoutBlocks("CLASSIC_LIST", Array.from({ length: 14 }, () => ({})), body);
    expect(new Set(fourteen.map((rect) => rect.x)).size).toBe(2);
    // Column by column, like a printed price list.
    expect(fourteen[1].x).toBe(fourteen[0].x);
    fourteen.forEach(inside);
  });

  it("puts the name left, the price right and dotted leaders between", () => {
    const row = classicRowLayout({ x: 80, y: 200, width: 1040, height: 150 });
    expect(row.title.x).toBeLessThan(row.leader.x);
    expect(row.leader.x + row.leader.width).toBeLessThanOrEqual(row.price.x);
    expect(row.price.x + row.price.width).toBeLessThanOrEqual(80 + 1040);
  });

  it("gives a text-only card the whole width", () => {
    const card = { x: 0, y: 0, width: 500, height: 300 };
    const layout = cardLayout(card, false);
    expect(layout.image.width).toBe(0);
    expect(layout.title.x).toBe(18);
    expect(layout.blurb.width).toBe(500 - 36);
  });
});
