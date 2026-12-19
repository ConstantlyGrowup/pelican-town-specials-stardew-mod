import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { MenuEditorPage } from "./MenuEditorPage";

const poster = vi.hoisted(() => ({
  renderMenuPoster: vi.fn(async () => new Blob(["png"], { type: "image/png" })),
  downloadBlob: vi.fn(),
}));
vi.mock("./menuPoster", () => poster);

const copy = catalogs["zh-CN"];
const server = setupServer();
const MENU_ID = "11111111-1111-4111-8111-111111111111";

const template = (templateId: string, labelZh: string) => ({
  templateId,
  labelZh,
  labelEn: templateId,
  primaryTextColor: "#2E1D12",
  secondaryTextColor: "#563826",
  cardBackgroundColor: "#FFFDF7",
  headerSafeRect: { x: 256, y: 56, width: 688, height: 76 },
  bodySafeRect: { x: 80, y: 200, width: 1040, height: 1300 },
  paperUrl: `/api/v1/menu-templates/${templateId}/paper`,
  thumbUrl: `/api/v1/menu-templates/${templateId}/thumb`,
});

const templates = {
  canvasWidth: 1200,
  canvasHeight: 1600,
  defaultTemplateId: "tavern-oak",
  templates: [template("tavern-oak", "酒馆暖木单"), template("kutea-scroll", "苦茶竹简茶卷")],
};

type Dish = {
  dishId: string;
  displayName: string;
  categoryLabel: string;
  description: string;
  sellPrice: number;
  isDrink: boolean;
  originalImageAssetId: string;
  previewAssetId: string | null;
  icon16AssetId: string;
};

const latte: Dish = {
  dishId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  displayName: "榛果拿铁",
  categoryLabel: "饮品",
  description: "香浓顺滑。",
  sellPrice: 180,
  isDrink: true,
  originalImageAssetId: "o-1",
  previewAssetId: "p-1",
  icon16AssetId: "i-1",
};
const oolong: Dish = { ...latte, dishId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", displayName: "桃桃乌龙", previewAssetId: null };

function item(dish: Dish, blockId: string, overrides: Record<string, unknown> = {}) {
  return {
    blockId,
    dishId: dish.dishId,
    displayMode: dish.previewAssetId ? "PREVIEW" : "ORIGINAL",
    titleOverride: null,
    blurbOverride: null,
    priceLabelOverride: null,
    sellPriceOverride: null,
    hideBlurb: false,
    pageIndex: 0,
    orderIndex: 0,
    x: null,
    y: null,
    w: null,
    h: null,
    title: dish.displayName,
    blurb: dish.description,
    priceLabel: `${dish.sellPrice}G`,
    effectiveSellPrice: dish.sellPrice,
    dish,
    ...overrides,
  };
}

function menu(items: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    menuId: MENU_ID,
    menuSlug: "spring-tea",
    title: "春日茶点",
    subtitle: null,
    templateId: "tavern-oak",
    layoutPreset: "FOUR_GRID",
    pageCount: 1,
    items,
    origin: "LOCAL",
    authorName: null,
    effectiveAuthorName: "D20261218",
    defaultAuthorName: "D20261218",
    importedFromAuthor: null,
    createdAt: "2026-12-04T00:00:00Z",
    updatedAt: "2026-12-04T00:00:00Z",
    ...overrides,
  };
}

function summary(index: number, name: string, category = "甜点", tags: string[] = []) {
  return {
    dishId: `cccccccc-cccc-4ccc-8ccc-${String(index).padStart(12, "0")}`,
    archivedAt: "2026-12-04T00:00:00Z",
    displayName: name,
    categoryLabel: category,
    description: "酥脆。",
    tags,
    originalImageAssetId: `o-${index}` as string | null,
    previewAssetId: null,
    icon16AssetId: `i-${index}`,
    origin: "LOCAL",
    sellPrice: 90 + index,
  };
}

const cookbookItems = [
  { ...summary(0, latte.displayName, "饮品"), dishId: latte.dishId, previewAssetId: "p-1" },
  summary(1, "枫糖可颂", "甜点", ["maple"]),
  ...Array.from({ length: 9 }, (_, index) => summary(index + 2, `示范甜点${index + 2}`)),
].map((item) =>
  // T4D: a pixel-only dish (no photo, no preview) in the cookbook.
  item.displayName === "示范甜点3" ? { ...item, originalImageAssetId: null } : item,
);

let puts: Array<Record<string, unknown>> = [];
let initialMenu: Record<string, unknown> = {};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  puts = [];
  initialMenu = menu([item(latte, "b-1"), item(oolong, "b-2", { orderIndex: 1 })]);
  poster.renderMenuPoster.mockClear();
  poster.downloadBlob.mockClear();
  server.use(
    http.get("/api/v1/menu-templates", () => HttpResponse.json(templates)),
    http.get(`/api/v1/menus/${MENU_ID}`, () => HttpResponse.json(initialMenu)),
    http.get("/api/v1/cookbook", () =>
      HttpResponse.json({ items: cookbookItems, nextCursor: null, total: cookbookItems.length }),
    ),
    http.put(`/api/v1/menus/${MENU_ID}`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      puts.push(body);
      const items = (body.items as Array<Record<string, unknown>>).map((entry, index) => {
        const known = entry.dishId === latte.dishId ? latte : entry.dishId === oolong.dishId ? oolong : null;
        const dish = known ?? { ...oolong, dishId: String(entry.dishId), displayName: "枫糖可颂", sellPrice: 95 };
        return item(dish, String(entry.blockId), { ...entry, orderIndex: index });
      });
      return HttpResponse.json(menu(items, { ...body, items, menuId: MENU_ID }));
    }),
  );
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}

function renderEditor() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[`/menus/${MENU_ID}`]}>
          <Routes>
            <Route path="/menus/:menuId" element={<MenuEditorPage />} />
            <Route path="*" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

function panel(name: string) {
  return screen.getByRole("tabpanel", { name });
}

function pageCanvas(page: number) {
  return screen.getByRole("region", { name: copy.menuCanvasPageLabel.replace("{page}", String(page)) });
}

function card(blockId: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-block-id="${blockId}"]`);
  if (!element) throw new Error(`card ${blockId} missing`);
  return element;
}

function select(blockId: string) {
  fireEvent.pointerDown(card(blockId), { button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(window, { button: 0, clientX: 10, clientY: 10 });
}

/** Drag a card and drop it on whatever `under` returns for the pointer. */
function drag(blockId: string, under: () => Element[]) {
  Object.defineProperty(document, "elementsFromPoint", { value: vi.fn(under), configurable: true });
  fireEvent.pointerDown(card(blockId), { button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(window, { clientX: 80, clientY: 90 });
  fireEvent.pointerUp(window, { clientX: 80, clientY: 90 });
}

function indicator(pages: string, total: number) {
  return copy.menuPageIndicator.replace("{page}", pages).replace("{total}", String(total));
}

function facingPage() {
  return screen.queryByRole("group", { name: copy.menuFacingPage });
}

function visiblePages() {
  return [...document.querySelectorAll<HTMLElement>("[data-menu-page]")].map((page) => Number(page.dataset.menuPage) + 1);
}

async function save() {
  fireEvent.click(screen.getByRole("button", { name: copy.menuSave }));
  await waitFor(() => expect(puts.length).toBeGreaterThan(0));
  return puts[puts.length - 1] as { pageCount: number; items: Array<Record<string, unknown>>; layoutPreset: string };
}

describe("MenuEditorPage back to Menu Studio (Tech Pack T7C)", () => {
  it("goes straight back to Menu Studio when everything is saved", async () => {
    renderEditor();
    const back = await screen.findByRole("link", { name: `← ${copy.menuBackToList}` });
    expect(back).toHaveAttribute("href", "/menus");
    // The "saved" label is readable warm-brown text (see workbenches.css).
    expect(screen.getByText(copy.menuAllSaved)).toHaveClass("menu-save-state");

    fireEvent.click(back);

    expect(await screen.findByTestId("location")).toHaveTextContent("/menus");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(puts).toHaveLength(0);
  });

  it("asks before leaving with unsaved changes and can keep editing", async () => {
    renderEditor();
    fireEvent.change(await screen.findByLabelText(copy.menuTitleField), { target: { value: "山谷小食" } });
    fireEvent.click(screen.getByRole("link", { name: `← ${copy.menuBackToList}` }));

    const dialog = screen.getByRole("dialog", { name: copy.menuLeaveTitle });
    expect(dialog).toHaveTextContent(copy.menuLeaveMessage);
    expect(within(dialog).getByRole("button", { name: copy.menuLeaveSave })).toHaveClass("btn-primary");
    fireEvent.click(within(dialog).getByRole("button", { name: copy.menuLeaveStay }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByTestId("location")).toBeNull();
    expect(screen.getByLabelText(copy.menuTitleField)).toHaveValue("山谷小食");
  });

  it("saves and goes back", async () => {
    renderEditor();
    fireEvent.change(await screen.findByLabelText(copy.menuTitleField), { target: { value: "山谷小食" } });
    fireEvent.click(screen.getByRole("link", { name: `← ${copy.menuBackToList}` }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: copy.menuLeaveSave }));

    expect(await screen.findByTestId("location")).toHaveTextContent("/menus");
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({ title: "山谷小食" });
  });

  it("leaves without saving", async () => {
    renderEditor();
    fireEvent.change(await screen.findByLabelText(copy.menuTitleField), { target: { value: "山谷小食" } });
    fireEvent.click(screen.getByRole("link", { name: `← ${copy.menuBackToList}` }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: copy.menuLeaveDiscard }));

    expect(await screen.findByTestId("location")).toHaveTextContent("/menus");
    expect(puts).toHaveLength(0);
  });

  it("stays when saving on the way out fails", async () => {
    server.use(http.put(`/api/v1/menus/${MENU_ID}`, () => HttpResponse.json({ error: { code: "X" } }, { status: 500 })));
    renderEditor();
    fireEvent.change(await screen.findByLabelText(copy.menuTitleField), { target: { value: "山谷小食" } });
    fireEvent.click(screen.getByRole("link", { name: `← ${copy.menuBackToList}` }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: copy.menuLeaveSave }));

    expect(await screen.findByText(copy.menuSaveFailed)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByTestId("location")).toBeNull();
  });
});

describe("MenuEditorPage", () => {
  it("shows the paper page without the old side lists", async () => {
    renderEditor();
    const canvas = await screen.findByRole("region", { name: copy.menuCanvasPageLabel.replace("{page}", "1") });
    expect(within(canvas).getByText("春日茶点")).toBeInTheDocument();
    expect(within(canvas).getByText("榛果拿铁")).toBeInTheDocument();
    expect(within(canvas).getAllByText("180G")).toHaveLength(2);
    expect(screen.getByText(copy.menuPageIndicator.replace("{page}", "1").replace("{total}", "1"))).toBeInTheDocument();
    // The cookbook list and the ↑ / ↓ list are gone from the side panel.
    expect(screen.queryByRole("button", { name: /↑|↓/ })).toBeNull();
    expect(screen.queryByText(copy.menuPickFromCookbook)).toBeNull();
    expect(screen.getByRole("button", { name: copy.menuOpenPicker })).toBeInTheDocument();
  });

  it("can select a dish for editing with its native title button", async () => {
    renderEditor();
    await screen.findByRole("region", { name: copy.menuCanvasPageLabel.replace("{page}", "1") });
    const edit = within(card("b-1")).getByRole("button", { name: "榛果拿铁" });
    fireEvent.click(edit);
    expect(edit).toHaveAttribute("aria-pressed", "true");
    expect(within(panel(copy.menuBlockPanel)).getByLabelText(copy.menuItemPriceField)).toBeVisible();
  });

  it("offers photo, pixel icon or no picture for a two-picture dish", async () => {
    renderEditor();
    await screen.findByRole("region", { name: copy.menuCanvasPageLabel.replace("{page}", "1") });
    select("b-2");
    const block = panel(copy.menuBlockPanel);
    expect(within(block).getByLabelText(copy.menuModePreview)).toBeDisabled();
    expect(within(block).getByLabelText(copy.menuModeOriginal)).toBeChecked();
    expect(within(block).getByLabelText(copy.menuModeNone)).toBeEnabled();
    select("b-1");
    expect(within(panel(copy.menuBlockPanel)).getByLabelText(copy.menuModePreview)).toBeChecked();
  });

  it("searches and pages the cookbook picker and adds several dishes in a row", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuOpenPicker }));
    const dialog = screen.getByRole("dialog", { name: copy.menuPickerTitle });

    expect(within(dialog).getAllByRole("listitem")).toHaveLength(8);
    expect(within(dialog).getByText(copy.menuPickerPage.replace("{page}", "1").replace("{total}", "2"))).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: copy.menuDishAddedLabel.replace("{name}", "榛果拿铁") })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: copy.menuPickerNext }));
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);

    fireEvent.change(within(dialog).getByRole("searchbox", { name: copy.menuPickerSearch }), {
      target: { value: "maple" },
    });
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(1);
    expect(within(dialog).getByText("枫糖可颂")).toBeInTheDocument();
    expect(within(dialog).getByText(/· 91G/)).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: copy.menuAddDishToPage.replace("{name}", "枫糖可颂").replace("{page}", "1"),
      }),
    );
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].items).toHaveLength(3);
    expect((puts[0].items as Array<Record<string, unknown>>)[2]).toMatchObject({
      pageIndex: 0,
      // Dishes from the cookbook start on their pixel icon.
      displayMode: "PIXEL_ICON",
    });
    expect(
      await within(dialog).findByRole("button", { name: copy.menuDishAddedLabel.replace("{name}", "枫糖可颂") }),
    ).toBeDisabled();

    fireEvent.change(within(dialog).getByRole("searchbox", { name: copy.menuPickerSearch }), {
      target: { value: "示范甜点3" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /示范甜点3/ }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1].items).toHaveLength(4);
    // A pixel-only dish starts on its 16×16 icon.
    expect((puts[1].items as Array<Record<string, unknown>>)[3]).toMatchObject({ displayMode: "PIXEL_ICON" });

    fireEvent.click(within(dialog).getByRole("button", { name: copy.menuPickerDone }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("removes a card with its × button", async () => {
    renderEditor();
    await screen.findByRole("region", { name: copy.menuCanvasPageLabel.replace("{page}", "1") });
    fireEvent.click(screen.getByRole("button", { name: copy.menuRemoveDish.replace("{name}", "榛果拿铁") }));
    expect(document.querySelector('[data-block-id="b-1"]')).toBeNull();
    const body = await save();
    expect(body.items.map((entry) => entry.blockId)).toEqual(["b-2"]);
  });

  it("swaps two cards by dragging one onto the other", async () => {
    renderEditor();
    await screen.findByRole("region", { name: copy.menuCanvasPageLabel.replace("{page}", "1") });
    drag("b-1", () => [card("b-2")]);
    const body = await save();
    expect(body.items.map((entry) => entry.blockId)).toEqual(["b-2", "b-1"]);
  });

  it("shows two pages side by side and drags a card across", async () => {
    renderEditor();
    await screen.findByRole("region", { name: copy.menuCanvasPageLabel.replace("{page}", "1") });
    fireEvent.click(screen.getByRole("button", { name: copy.menuAddPage }));

    expect(pageCanvas(1)).toBeInTheDocument();
    expect(pageCanvas(2)).toBeInTheDocument();
    expect(screen.getByText(indicator("1–2", 2))).toBeInTheDocument();
    // Two pages are one open spread: nothing to turn and no blank page.
    expect(screen.queryByRole("button", { name: copy.menuNextPage })).toBeNull();
    expect(facingPage()).toBeNull();
    const secondPage = document.querySelector('[data-menu-page="1"]') as Element;
    drag("b-1", () => [secondPage]);

    const body = await save();
    expect(body.pageCount).toBe(2);
    expect(body.items.find((entry) => entry.blockId === "b-1")).toMatchObject({ pageIndex: 1 });
    expect(within(pageCanvas(2)).getByText("榛果拿铁")).toBeInTheDocument();
  });

  it("opens three pages as a book whose last spread keeps a blank facing page", async () => {
    initialMenu = menu(
      [item(latte, "b-1"), item(oolong, "b-2", { pageIndex: 2, orderIndex: 1 })],
      { pageCount: 3 },
    );
    renderEditor();
    await screen.findByText(indicator("1–2", 3));
    expect(visiblePages()).toEqual([1, 2]);
    expect(facingPage()).toBeNull();
    expect(screen.getByRole("button", { name: copy.menuPrevPage })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: copy.menuNextPage }));
    expect(screen.getByText(indicator("3", 3))).toBeInTheDocument();
    expect(visiblePages()).toEqual([3]);
    expect(within(pageCanvas(3)).getByText("桃桃乌龙")).toBeInTheDocument();
    expect(document.querySelector(".menu-book__leaf")).toHaveClass("is-flip-next");
    expect(screen.getByRole("button", { name: copy.menuNextPage })).toBeDisabled();

    // The blank page is the same paper at the same 3:4 size.
    const blank = facingPage() as HTMLElement;
    expect(blank.style.aspectRatio).toBe("1200 / 1600");
    expect(blank.innerHTML).toContain("/api/v1/menu-templates/tavern-oak/paper");

    fireEvent.click(screen.getByRole("button", { name: copy.menuPrevPage }));
    expect(document.querySelector(".menu-book__leaf")).toHaveClass("is-flip-prev");
    expect(visiblePages()).toEqual([1, 2]);
  });

  it("turns the blank facing page into page 4 in place", async () => {
    initialMenu = menu([item(latte, "b-1")], { pageCount: 3 });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuNextPage }));
    const leaf = document.querySelector(".menu-book__leaf");
    fireEvent.click(
      within(facingPage() as HTMLElement).getByRole("button", { name: copy.menuAddFacingPage.replace("{page}", "4") }),
    );

    expect(visiblePages()).toEqual([3, 4]);
    expect(facingPage()).toBeNull();
    expect(screen.getByText(indicator("3–4", 4))).toBeInTheDocument();
    // The same spread stays open: no second page turn.
    expect(document.querySelector(".menu-book__leaf")).toBe(leaf);
    expect(document.querySelector(".is-active-page")).toHaveAttribute("data-menu-page", "3");
    expect((await save()).pageCount).toBe(4);
  });

  it("turns to the new spread when a third page is added", async () => {
    initialMenu = menu([item(latte, "b-1")], { pageCount: 2 });
    renderEditor();
    await screen.findByText(indicator("1–2", 2));
    expect(document.querySelector(".is-flip-next")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: copy.menuAddPage }));
    expect(visiblePages()).toEqual([3]);
    expect(facingPage()).not.toBeNull();
    expect(document.querySelector(".menu-book__leaf")).toHaveClass("is-flip-next");
    expect(document.querySelector(".is-active-page")).toHaveAttribute("data-menu-page", "2");
  });

  it("drags a card between the two pages of a later spread", async () => {
    initialMenu = menu([item(latte, "b-1", { pageIndex: 2 })], { pageCount: 4 });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuNextPage }));
    expect(visiblePages()).toEqual([3, 4]);
    const right = document.querySelector('[data-menu-page="3"]') as Element;
    drag("b-1", () => [right]);
    expect(within(pageCanvas(4)).getByText("榛果拿铁")).toBeInTheDocument();
    expect((await save()).items[0]).toMatchObject({ pageIndex: 3 });
  });

  it("adds dishes to whichever side of the spread was clicked", async () => {
    initialMenu = menu([item(latte, "b-1")], { pageCount: 4 });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuNextPage }));
    expect(document.querySelector(".is-active-page")).toHaveAttribute("data-menu-page", "2");
    fireEvent.pointerDown(document.querySelector('[data-menu-page="3"]') as Element, { button: 0 });
    expect(document.querySelector(".is-active-page")).toHaveAttribute("data-menu-page", "3");
    fireEvent.click(screen.getByRole("button", { name: copy.menuOpenPicker }));
    expect(
      screen.getByRole("button", { name: copy.menuAddDishToPage.replace("{name}", "枫糖可颂").replace("{page}", "4") }),
    ).toBeEnabled();
  });

  it("always lands on a real spread when pages are removed", async () => {
    initialMenu = menu(
      [item(latte, "b-1"), item(oolong, "b-2", { pageIndex: 4, orderIndex: 1 })],
      { pageCount: 5 },
    );
    renderEditor();
    const next = await screen.findByRole("button", { name: copy.menuNextPage });
    fireEvent.click(next);
    fireEvent.click(next);
    expect(visiblePages()).toEqual([5]);

    // Page 5 goes away; its dish moves to page 4 and the book follows it.
    fireEvent.click(screen.getByRole("button", { name: copy.menuRemovePage }));
    expect(screen.getByText(copy.menuPageMerged)).toBeInTheDocument();
    expect(screen.getByText(indicator("3–4", 4))).toBeInTheDocument();
    expect(within(pageCanvas(4)).getByText("桃桃乌龙")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: copy.menuRemovePage }));
    expect(visiblePages()).toEqual([3]);
    expect(facingPage()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: copy.menuRemovePage }));
    expect(screen.getByText(indicator("1–2", 2))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: copy.menuRemovePage }));
    expect(screen.getByText(indicator("1", 1))).toBeInTheDocument();
    expect(visiblePages()).toEqual([1]);
    const body = await save();
    expect(body.pageCount).toBe(1);
    expect(body.items.map((entry) => entry.pageIndex)).toEqual([0, 0]);
  });

  it("saves the price override, hidden blurb and no-picture mode", async () => {
    renderEditor();
    await screen.findByRole("region", { name: copy.menuCanvasPageLabel.replace("{page}", "1") });
    select("b-1");
    const block = panel(copy.menuBlockPanel);
    fireEvent.change(within(block).getByLabelText(copy.menuItemPriceField), { target: { value: "888" } });
    fireEvent.click(within(block).getByLabelText(copy.menuHideBlurb));
    fireEvent.click(within(block).getByLabelText(copy.menuModeNone));
    expect(within(block).queryByText(/修改后的菜名、推荐语与售价/)).toBeNull();

    const canvas = pageCanvas(1);
    expect(within(canvas).getByText("888G")).toBeInTheDocument();
    expect(card("b-1").querySelector(".menu-card__blurb")).toBeNull();
    expect(card("b-1").querySelector(".menu-card__image")).toBeNull();

    const body = await save();
    expect(body.items[0]).toMatchObject({
      sellPriceOverride: 888,
      hideBlurb: true,
      displayMode: "NONE",
      priceLabelOverride: null,
    });
  });

  it("lays out the classic text price list without pictures or blurbs", async () => {
    renderEditor();
    await screen.findByRole("region", { name: copy.menuCanvasPageLabel.replace("{page}", "1") });
    fireEvent.click(screen.getByRole("button", { name: copy.menuPresetClassic }));
    expect(card("b-1")).toHaveClass("is-classic");
    expect(card("b-1").querySelector("img")).toBeNull();
    expect(within(card("b-1")).getByText("180G")).toBeInTheDocument();
    expect(within(pageCanvas(1)).queryByText("香浓顺滑。")).toBeNull();
    const body = await save();
    expect(body.layoutPreset).toBe("CLASSIC_LIST");
  });

  it("switches to freeform with each card keeping its current place", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuPresetFreeform }));
    const body = await save();
    const [first, second] = body.items as Array<Record<string, number>>;
    expect(first.x).toBe(0);
    expect(first.w).toBeGreaterThan(0.4);
    expect(second.x).toBeGreaterThan(0.5);
  });

  it("exports the current page or every page as posters", async () => {
    initialMenu = menu([item(latte, "b-1"), item(oolong, "b-2", { pageIndex: 1 })], { pageCount: 2 });
    renderEditor();
    const trigger = await screen.findByRole("button", { name: "导出" });
    expect(screen.queryByRole("button", { name: copy.menuExportPosterPage })).toBeNull();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: copy.menuExportPosterPage }));
    await waitFor(() => expect(poster.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "spring-tea-p1.png"));

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: copy.menuExportPosterAll }));
    await waitFor(() => expect(poster.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "spring-tea-p2.png"));
    expect(poster.renderMenuPoster).toHaveBeenCalledWith(
      expect.objectContaining({ menuSlug: "spring-tea", pageCount: 2 }),
      expect.objectContaining({ templateId: "tavern-oak" }),
      1,
    );
  });

  it("brings the menu into the game through the export page", async () => {
    const seen: { headers?: Headers } = {};
    server.use(
      http.post(`/api/v1/menus/${MENU_ID}/export-mod`, ({ request }) => {
        seen.headers = request.headers;
        return HttpResponse.json({ exportId: "export-9", status: "SUCCEEDED" }, { status: 201 });
      }),
    );
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuBringIntoGame }));
    expect(await screen.findByTestId("location")).toHaveTextContent("/bring-in-game/export-9");
    expect(seen.headers?.get("Idempotency-Key")).toBeTruthy();
  });

  it("exports the sharing package from the dropdown and closes with Escape", async () => {
    server.use(http.get("/api/v1/menus/:id/export-package", () => new HttpResponse("bundle")));
    renderEditor();
    const trigger = await screen.findByRole("button", { name: "导出" });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("button", { name: copy.menuExportPackage }), { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: copy.menuExportPackage }));
    await waitFor(() => expect(poster.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "spring-tea.ptsmenu"));
  });

  it("derives a valid code on rename and respects an explicit code inside more settings", async () => {
    renderEditor();
    const slug = await screen.findByLabelText(copy.menuSlugField);
    expect(slug).not.toBeVisible();
    const title = screen.getByLabelText(copy.menuTitleField);
    fireEvent.change(title, { target: { value: "山谷小食" } });
    expect(slug).not.toHaveValue("spring-tea");
    expect((slug as HTMLInputElement).value).toMatch(/^[a-z0-9][a-z0-9-]{1,47}$/);
    const firstCode = (slug as HTMLInputElement).value;
    fireEvent.change(title, { target: { value: "河边小食" } });
    expect(slug).not.toHaveValue(firstCode);
    fireEvent.change(title, { target: { value: "Summer Tea!" } });
    expect((slug as HTMLInputElement).value).toMatch(/^summer-tea/);
    fireEvent.click(screen.getByText("更多设置"));
    expect(slug).toBeVisible();
    fireEvent.change(slug, { target: { value: "new-code" } });
    fireEvent.change(title, { target: { value: "Another Tea" } });
    fireEvent.click(screen.getByRole("button", { name: copy.menuSave }));
    await waitFor(() => expect(puts[0]).toMatchObject({ title: "Another Tea", menuSlug: "new-code" }));
  });

  it("explains a taken menu code", async () => {
    server.use(
      http.put(`/api/v1/menus/${MENU_ID}`, () =>
        HttpResponse.json({ error: { code: "PTS_MENU_INVALID", details: { field: "menuSlug" } } }, { status: 422 }),
      ),
    );
    renderEditor();
    fireEvent.click(await screen.findByText("更多设置"));
    fireEvent.change(await screen.findByLabelText(copy.menuSlugField), { target: { value: "taken" } });
    fireEvent.click(screen.getByRole("button", { name: copy.menuSave }));
    expect(await screen.findByText(copy.menuSlugInvalid)).toBeInTheDocument();
  });
});

describe("MenuEditorPage author name (Tech Pack T9D)", () => {
  const note = (author: string) => copy.menuAuthorNote.replace("{author}", author);

  it("signs the paper with the install's default author until a name is typed", async () => {
    renderEditor();
    const field = await screen.findByLabelText(copy.menuAuthorField);
    expect(field).toHaveValue("");
    expect(field).toHaveAttribute("placeholder", "默认：D20261218");
    expect(field).toHaveAttribute("maxLength", "60");
    expect(within(pageCanvas(1)).getByText("— D20261218 —")).toBeInTheDocument();
    expect(screen.getByText(note("D20261218"))).toBeInTheDocument();

    fireEvent.change(field, { target: { value: " 小林的厨房 " } });
    expect(within(pageCanvas(1)).getByText("— 小林的厨房 —")).toBeInTheDocument();
    expect(screen.getByText(note("小林的厨房"))).toBeInTheDocument();
    expect(await save()).toMatchObject({ authorName: "小林的厨房" });
  });

  it("saves a blank author as none", async () => {
    initialMenu = menu([item(latte, "b-1")], { authorName: "小林", effectiveAuthorName: "小林" });
    renderEditor();
    const field = await screen.findByLabelText(copy.menuAuthorField);
    expect(field).toHaveValue("小林");
    fireEvent.change(field, { target: { value: "   " } });
    expect(within(pageCanvas(1)).getByText("— D20261218 —")).toBeInTheDocument();
    expect(await save()).toMatchObject({ authorName: null });
  });

  it("keeps the friend's name on an imported menu", async () => {
    initialMenu = menu([item(latte, "b-1")], {
      origin: "IMPORTED",
      importedFromAuthor: "D20260101",
      effectiveAuthorName: "D20260101",
    });
    renderEditor();
    const field = await screen.findByLabelText(copy.menuAuthorField);
    expect(field).toHaveAttribute("placeholder", "默认：D20260101");
    expect(screen.getByText(copy.menuImportedFrom.replace("{author}", "D20260101"))).toBeInTheDocument();
    expect(within(pageCanvas(1)).getByText("— D20260101 —")).toBeInTheDocument();
    expect(screen.queryByText(note("D20260101"))).toBeNull();
  });

  it("hands the typed author to the poster", async () => {
    renderEditor();
    fireEvent.change(await screen.findByLabelText(copy.menuAuthorField), { target: { value: "小林" } });
    fireEvent.click(screen.getByRole("button", { name: copy.menuExport }));
    fireEvent.click(screen.getByRole("button", { name: copy.menuExportPosterPage }));
    await waitFor(() =>
      expect(poster.renderMenuPoster).toHaveBeenCalledWith(
        expect.objectContaining({ authorName: "小林" }),
        expect.anything(),
        0,
      ),
    );
  });
});

describe("MenuEditorPage layout capacity", () => {
  const many = (count: number, pageSize: number) =>
    Array.from({ length: count }, (_, index) =>
      item(latte, `b-${index + 1}`, { orderIndex: index, pageIndex: Math.floor(index / pageSize) }),
    );

  it("adds a page when six dishes switch to the four grid, says so, then hides the note", async () => {
    initialMenu = menu(many(6, 6), { layoutPreset: "SIX_COLUMNS" });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuPresetFourGrid }));

    expect(visiblePages()).toEqual([1, 2]);
    expect(pageCanvas(1).querySelectorAll("[data-block-id]")).toHaveLength(4);
    expect(pageCanvas(2).querySelectorAll("[data-block-id]")).toHaveLength(2);
    expect(screen.getByText("当前一页放不下，给你加了一页～")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(copy.menuFitAddedOne)).toBeNull(), { timeout: 4000 });

    const body = await save();
    expect(body).toMatchObject({ layoutPreset: "FOUR_GRID", pageCount: 2 });
    expect(body.items.map((entry) => entry.pageIndex)).toEqual([0, 0, 0, 0, 1, 1]);
  });

  it("counts several new pages", async () => {
    initialMenu = menu(many(6, 6), { layoutPreset: "SIX_COLUMNS" });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuPresetTwoHero }));
    expect(screen.getByText(copy.menuFitAddedMany.replace("{count}", "2"))).toBeInTheDocument();
    expect((await save()).pageCount).toBe(3);
  });

  it("uses a free next page before adding one", async () => {
    initialMenu = menu(many(6, 6), { layoutPreset: "SIX_COLUMNS", pageCount: 2 });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuPresetFourGrid }));
    expect(screen.getByText(copy.menuFitMoved)).toBeInTheDocument();
    expect((await save()).pageCount).toBe(2);
  });

  it("stays quiet when the dishes fit or the layout has no limit", async () => {
    initialMenu = menu(many(6, 6), { layoutPreset: "SIX_COLUMNS" });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuPresetClassic }));
    fireEvent.click(screen.getByRole("button", { name: copy.menuPresetFreeform }));
    fireEvent.click(screen.getByRole("button", { name: copy.menuPresetSixColumns }));
    expect(document.querySelector(".menu-toast")).toBeNull();
    expect(visiblePages()).toEqual([1]);
  });

  it("keeps the layout and explains when six pages are not enough", async () => {
    initialMenu = menu(many(25, 6), { layoutPreset: "SIX_COLUMNS", pageCount: 5 });
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuPresetFourGrid }));
    expect(screen.getByText(copy.menuFitTooMany.replace("{max}", "24"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.menuPresetSixColumns })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(copy.menuAllSaved)).toBeInTheDocument();
  });
});

describe("MenuEditorPage single side panel", () => {
  const tab = (name: string) => screen.getByRole("tab", { name });

  it("shows one panel at a time and opens the dish card when a card is clicked", async () => {
    renderEditor();
    await screen.findByRole("tab", { name: copy.menuSetupPanel });
    expect(tab(copy.menuSetupPanel)).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tabpanel")).toEqual([panel(copy.menuSetupPanel)]);

    select("b-1");
    expect(tab(copy.menuBlockPanel)).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tabpanel")).toEqual([panel(copy.menuBlockPanel)]);
    expect(within(panel(copy.menuBlockPanel)).getByLabelText(copy.menuItemPriceField)).toBeVisible();

    fireEvent.click(tab(copy.menuSetupPanel));
    expect(within(panel(copy.menuSetupPanel)).getByLabelText(copy.menuAuthorField)).toBeVisible();
    // Clicking the same card again brings its settings back.
    select("b-1");
    expect(panel(copy.menuBlockPanel)).toBeVisible();
  });

  it("goes back to the menu settings when the menu code is refused", async () => {
    server.use(
      http.put(`/api/v1/menus/${MENU_ID}`, () =>
        HttpResponse.json({ error: { code: "PTS_MENU_INVALID", details: { field: "menuSlug" } } }, { status: 422 }),
      ),
    );
    renderEditor();
    fireEvent.change(await screen.findByLabelText(copy.menuTitleField), { target: { value: "山谷小食" } });
    select("b-1");
    fireEvent.click(screen.getByRole("button", { name: copy.menuSave }));
    expect(await screen.findByText(copy.menuSlugInvalid)).toBeInTheDocument();
    expect(screen.getByLabelText(copy.menuSlugField)).toBeVisible();
  });
});

describe("MenuEditorPage pictures for every dish", () => {
  const all = (name: string) => within(screen.getByRole("group", { name: copy.menuAllImagesField })).getByRole("button", { name });

  it("switches every card to pixel icons or photos, and still allows one to differ", async () => {
    renderEditor();
    await screen.findByRole("group", { name: copy.menuAllImagesField });
    expect(all(copy.menuAllImagesPixel)).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(all(copy.menuAllImagesPixel));
    expect(all(copy.menuAllImagesPixel)).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelectorAll(".menu-card__image.is-pixel_icon")).toHaveLength(2);

    fireEvent.click(all(copy.menuAllImagesPhoto));
    expect(document.querySelectorAll(".menu-card__image.is-original")).toHaveLength(2);
    expect(document.querySelector(".menu-toast")).toBeNull();

    select("b-2");
    fireEvent.click(within(panel(copy.menuBlockPanel)).getByLabelText(copy.menuModePixel));
    fireEvent.click(screen.getByRole("tab", { name: copy.menuSetupPanel }));
    expect(all(copy.menuAllImagesPhoto)).toHaveAttribute("aria-pressed", "false");
    expect((await save()).items.map((entry) => entry.displayMode)).toEqual(["ORIGINAL", "PIXEL_ICON"]);
  });

  it("leaves dishes without a photo as they are and says how many", async () => {
    const pixelOnly = { ...oolong, originalImageAssetId: null } as unknown as Dish;
    initialMenu = menu([item(latte, "b-1"), item(pixelOnly, "b-2", { orderIndex: 1, displayMode: "PIXEL_ICON" })]);
    renderEditor();
    await screen.findByRole("group", { name: copy.menuAllImagesField });
    fireEvent.click(all(copy.menuAllImagesPhoto));
    expect(screen.getByText(copy.menuAllImagesNoPhoto.replace("{count}", "1"))).toBeInTheDocument();
    expect((await save()).items.map((entry) => entry.displayMode)).toEqual(["ORIGINAL", "PIXEL_ICON"]);
  });

  it("has nothing to switch on an empty menu or a text-only layout", async () => {
    initialMenu = menu([item(latte, "b-1")], { layoutPreset: "CLASSIC_LIST" });
    renderEditor();
    await screen.findByRole("group", { name: copy.menuAllImagesField });
    expect(all(copy.menuAllImagesPixel)).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: copy.menuPresetFourGrid }));
    expect(all(copy.menuAllImagesPixel)).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: copy.menuRemoveDish.replace("{name}", "榛果拿铁") }));
    expect(all(copy.menuAllImagesPixel)).toBeDisabled();
  });
});

describe("MenuEditorPage opening a menu", () => {
  /** Everything that was ever on screen, including single frames. */
  function watchText() {
    const seen: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) record.addedNodes.forEach((node) => seen.push(node.textContent ?? ""));
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return { seen, stop: () => observer.disconnect() };
  }

  it("never flashes the error while a loaded menu is being opened", async () => {
    const { seen, stop } = watchText();
    renderEditor();
    await screen.findByLabelText(copy.menuTitleField);
    await waitFor(() => expect(seen.some((text) => text.includes(copy.menuTitleField))).toBe(true));
    stop();
    expect(seen.filter((text) => text.includes(copy.menuNotFound) || text.includes(copy.menuOpenFailed))).toEqual([]);
  });

  it("only says the menu is missing when it really is", async () => {
    server.use(
      http.get(`/api/v1/menus/${MENU_ID}`, () =>
        HttpResponse.json({ error: { code: "PTS_MENU_NOT_FOUND" } }, { status: 404 }),
      ),
    );
    renderEditor();
    expect(await screen.findByRole("heading", { name: copy.menuNotFound })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.menuOpenRetry })).toBeNull();
  });

  it("offers another try when opening fails for a moment", async () => {
    let broken = true;
    server.use(
      http.get(`/api/v1/menus/${MENU_ID}`, () =>
        broken ? HttpResponse.json({ error: { code: "X" } }, { status: 500 }) : HttpResponse.json(initialMenu),
      ),
    );
    renderEditor();
    expect(await screen.findByRole("heading", { name: copy.menuOpenFailed })).toBeInTheDocument();
    expect(screen.queryByText(copy.menuNotFound)).toBeNull();
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: copy.menuOpenRetry }));
    expect(await screen.findByLabelText(copy.menuTitleField)).toHaveValue("春日茶点");
  });
});
