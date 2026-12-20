import { afterEach, describe, expect, it, vi } from "vitest";
import { MENU_FONT_STACK } from "./menuLayout";
import { ensureMenuFontLoaded } from "./menuPoster";

const original = Object.getOwnPropertyDescriptor(document, "fonts");

afterEach(() => {
  if (original) {
    Object.defineProperty(document, "fonts", original);
  } else {
    delete (document as { fonts?: unknown }).fonts;
  }
});

describe("menu pixel font (Tech Pack T5A)", () => {
  it("draws menus in the bundled offline pixel font", () => {
    expect(MENU_FONT_STACK.startsWith('"PTS Pixel"')).toBe(true);
    expect(MENU_FONT_STACK).not.toMatch(/https?:/);
  });

  it("loads the pixel font and waits for every face before a poster is drawn", async () => {
    const order: string[] = [];
    const fonts = {
      load: vi.fn(async (font: string) => {
        order.push(`load ${font}`);
        return [];
      }),
      get ready() {
        order.push("ready");
        return Promise.resolve(fonts);
      },
    };
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });

    await ensureMenuFontLoaded();

    expect(order).toEqual(['load 16px "PTS Pixel"', "ready"]);
  });

  it("never blocks the export when font loading fails", async () => {
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { load: () => Promise.reject(new Error("blocked")), ready: Promise.resolve() },
    });

    await expect(ensureMenuFontLoaded()).resolves.toBeUndefined();
  });
});
