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
    orderIndex: 0,
    x: null,
    y: null,
    w: null,
    h: null,
    title: dish.displayName,
    blurb: dish.description,
    priceLabel: `${dish.sellPrice}G`,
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
    items,
    origin: "LOCAL",
    importedFromAuthor: null,
    createdAt: "2026-12-04T00:00:00Z",
    updatedAt: "2026-12-04T00:00:00Z",
    ...overrides,
  };
}

let puts: Array<Record<string, unknown>> = [];

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  puts = [];
  poster.renderMenuPoster.mockClear();
  poster.downloadBlob.mockClear();
  server.use(
    http.get("/api/v1/menu-templates", () => HttpResponse.json(templates)),
    http.get(`/api/v1/menus/${MENU_ID}`, () =>
      HttpResponse.json(menu([item(latte, "b-1"), item(oolong, "b-2", { orderIndex: 1 })])),
    ),
    http.get("/api/v1/cookbook", () =>
      HttpResponse.json({
        items: [
          {
            dishId: latte.dishId,
            archivedAt: "2026-12-04T00:00:00Z",
            displayName: latte.displayName,
            categoryLabel: "饮品",
            description: latte.description,
            tags: [],
            originalImageAssetId: "o-1",
            previewAssetId: "p-1",
            icon16AssetId: "i-1",
            origin: "LOCAL",
          },
          {
            dishId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            archivedAt: "2026-12-04T00:00:00Z",
            displayName: "枫糖可颂",
            categoryLabel: "甜点",
            description: "酥脆。",
            tags: [],
            originalImageAssetId: "o-3",
            previewAssetId: null,
            icon16AssetId: "i-3",
            origin: "LOCAL",
          },
        ],
        nextCursor: null,
        total: 2,
      }),
    ),
    http.put(`/api/v1/menus/${MENU_ID}`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      puts.push(body);
      const items = (body.items as Array<Record<string, unknown>>).map((entry, index) => {
        const dish =
          entry.dishId === latte.dishId
            ? latte
            : entry.dishId === oolong.dishId
              ? oolong
              : { ...oolong, dishId: String(entry.dishId), displayName: "枫糖可颂", sellPrice: 95 };
        return item(dish, String(entry.blockId), { ...entry, orderIndex: index });
      });
      return HttpResponse.json(menu(items, { ...body, items, menuId: MENU_ID }));
    }),
  );
});
afterEach(() => server.resetHandlers());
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
  return screen.getByRole("complementary", { name });
}

describe("MenuEditorPage", () => {
  it("renders the menu on the paper canvas with resolved texts", async () => {
    renderEditor();
    const canvas = await screen.findByRole("region", { name: copy.menuCanvasLabel });
    expect(within(canvas).getByText("春日茶点")).toBeInTheDocument();
    expect(within(canvas).getByText("榛果拿铁")).toBeInTheDocument();
    expect(within(canvas).getAllByText("180G")).toHaveLength(2);
    expect(screen.getByText(copy.menuAllSaved)).toBeInTheDocument();
  });

  it("offers only photo and pixel icon for a two-picture dish", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "桃桃乌龙" }));
    const block = panel(copy.menuBlockPanel);
    expect(within(block).getByLabelText(copy.menuModePreview)).toBeDisabled();
    expect(within(block).getByLabelText(copy.menuModeOriginal)).toBeChecked();
    expect(within(block).getByText(copy.menuNoPreviewHint)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "榛果拿铁" }));
    expect(within(panel(copy.menuBlockPanel)).getByLabelText(copy.menuModePreview)).toBeChecked();
  });

  it("edits blurbs, template, preset and order, then saves the whole menu", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "榛果拿铁" }));
    fireEvent.change(within(panel(copy.menuBlockPanel)).getByLabelText(copy.menuItemBlurbField), {
      target: { value: "店长推荐" },
    });
    fireEvent.click(screen.getByRole("button", { name: /苦茶竹简茶卷/ }));
    fireEvent.click(screen.getByRole("button", { name: copy.menuPresetTwoHero }));
    fireEvent.click(screen.getByRole("button", { name: copy.menuMoveDown.replace("{name}", "榛果拿铁") }));
    expect(screen.getByText(copy.menuUnsaved)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: copy.menuSave }));

    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toMatchObject({
      templateId: "kutea-scroll",
      layoutPreset: "TWO_HERO",
      items: [
        { dishId: oolong.dishId, blurbOverride: null },
        { dishId: latte.dishId, blurbOverride: "店长推荐" },
      ],
    });
    expect(await screen.findByText(copy.menuSaved)).toBeInTheDocument();
    expect(screen.getByText(copy.menuAllSaved)).toBeInTheDocument();
  });

  it("adds a cookbook dish by saving so its price and pictures resolve", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuAddDish.replace("{name}", "枫糖可颂") }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect((puts[0].items as unknown[]).length).toBe(3);
    const canvas = screen.getByRole("region", { name: copy.menuCanvasLabel });
    expect(await within(canvas).findByText("95G")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.menuAddDish.replace("{name}", "榛果拿铁") })).toBeDisabled();
  });

  it("switches to freeform with each card keeping its current place", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuPresetFreeform }));
    fireEvent.click(screen.getByRole("button", { name: copy.menuSave }));
    await waitFor(() => expect(puts).toHaveLength(1));
    const [first, second] = puts[0].items as Array<Record<string, number>>;
    expect(first.x).toBe(0);
    expect(first.w).toBeGreaterThan(0.4);
    expect(second.x).toBeGreaterThan(0.5);
  });

  it("exports the poster from the current draft", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuExportPoster }));
    await waitFor(() => expect(poster.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "spring-tea.png"));
    expect(poster.renderMenuPoster).toHaveBeenCalledWith(
      expect.objectContaining({ menuSlug: "spring-tea" }),
      expect.objectContaining({ templateId: "tavern-oak" }),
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

  it("explains a taken menu code", async () => {
    server.use(
      http.put(`/api/v1/menus/${MENU_ID}`, () =>
        HttpResponse.json(
          { error: { code: "PTS_MENU_INVALID", details: { field: "menuSlug" } } },
          { status: 422 },
        ),
      ),
    );
    renderEditor();
    fireEvent.change(await screen.findByLabelText(copy.menuSlugField), { target: { value: "taken" } });
    fireEvent.click(screen.getByRole("button", { name: copy.menuSave }));
    expect(await screen.findByText(copy.menuSlugInvalid)).toBeInTheDocument();
  });
});
