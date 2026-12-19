import { describe, expect, it } from "vitest";
import { fitPages, itemsOnPage, type DraftItem, type MenuDraft } from "./menuDraft";

/** A menu with `counts[n]` dishes on page n, named 1, 2, 3… in reading order. */
function draft(counts: number[]): MenuDraft {
  let next = 0;
  const items = counts.flatMap((count, pageIndex) =>
    Array.from({ length: count }, () => {
      next += 1;
      return { blockId: String(next), pageIndex, x: 0.5, y: 0.5, w: 0.2, h: 0.2 } as DraftItem;
    }),
  );
  return { pageCount: counts.length, items } as MenuDraft;
}

function counts(menu: MenuDraft | null) {
  if (!menu) return null;
  return Array.from({ length: menu.pageCount }, (_, page) => itemsOnPage(menu, page).length);
}

describe("fitPages", () => {
  it.each([
    ["six dishes into a four grid", [6], 4, [4, 2]],
    ["six dishes into two featured", [6], 2, [2, 2, 2]],
    ["an empty next page before adding one", [6, 0], 4, [4, 2]],
    ["overflow through full pages", [6, 6], 4, [4, 4, 4]],
    ["back into earlier space at the page limit", [1, 1, 1, 1, 1, 6], 4, [1, 1, 1, 1, 3, 4]],
    ["exactly the most a layout can hold", [6, 6, 6, 6], 4, [4, 4, 4, 4, 4, 4]],
  ])("moves %s", (_name, before, capacity, after) => {
    const fitted = fitPages(draft(before), capacity);
    expect(counts(fitted)).toEqual(after);
    // Nobody is lost and the reading order stays.
    const total = before.reduce((sum, count) => sum + count, 0);
    const order = after.flatMap((_count, page) => itemsOnPage(fitted as MenuDraft, page).map((item) => Number(item.blockId)));
    expect(order).toEqual(Array.from({ length: total }, (_, index) => index + 1));
  });

  it("leaves a menu that already fits alone", () => {
    const menu = draft([4, 1]);
    expect(fitPages(menu, 4)).toBe(menu);
  });

  it("gives up when even six pages are not enough", () => {
    expect(fitPages(draft([6, 6, 6, 6, 1]), 4)).toBeNull();
  });

  it("forgets the freeform place of moved dishes only", () => {
    const fitted = fitPages(draft([5]), 4) as MenuDraft;
    expect(fitted.items[0].x).toBe(0.5);
    expect(fitted.items[4]).toMatchObject({ pageIndex: 1, x: null, y: null, w: null, h: null });
  });
});
