import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { AchievementToastHost } from "../achievements/AchievementToastHost";
import { resetAchievementWatcher } from "../achievements/achievementStore";
import { MenusPage } from "./MenusPage";

const copy = catalogs["zh-CN"];
const server = setupServer();

let menus = [
  {
    menuId: "11111111-1111-4111-8111-111111111111",
    menuSlug: "spring-tea",
    title: "春日茶点",
    subtitle: "午后小憩",
    authorName: null as string | null,
    effectiveAuthorName: "D20261201",
    templateId: "kutea-scroll",
    layoutPreset: "FOUR_GRID",
    itemCount: 3,
    origin: "IMPORTED",
    icon16AssetIds: ["i-1"],
    updatedAt: "2026-12-04T00:00:00Z",
  },
];

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  menus = menus.slice(0, 1);
  resetAchievementWatcher();
  server.use(
    http.get("/api/v1/menus", () => HttpResponse.json({ items: menus })),
    http.get("/api/v1/menu-templates", () =>
      HttpResponse.json({
        canvasWidth: 1200,
        canvasHeight: 1600,
        defaultTemplateId: "kutea-scroll",
        templates: [
          {
            templateId: "kutea-scroll",
            labelZh: "苦茶竹简茶卷",
            labelEn: "KuTea Bamboo Scroll",
            primaryTextColor: "#2C221A",
            secondaryTextColor: "#614B36",
            cardBackgroundColor: "#FFFBEF",
            headerSafeRect: { x: 1, y: 1, width: 1, height: 1 },
            bodySafeRect: { x: 1, y: 1, width: 1, height: 1 },
            paperUrl: "/p",
            thumbUrl: "/t",
          },
        ],
      }),
    ),
  );
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function renderPage({ withToasts = false } = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/menus"]}>
          <Routes>
            <Route path="/menus" element={<MenusPage />} />
            <Route path="*" element={<LocationProbe />} />
          </Routes>
          {withToasts && <AchievementToastHost />}
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

function achievement(id: string, unlocked: boolean, extra: Record<string, unknown> = {}) {
  return {
    id,
    titleZh: id === "first_import_menu" ? "第一次导入菜单" : id,
    titleEn: id,
    hintZh: "hint",
    hintEn: "hint",
    unlocked,
    unlockedAt: unlocked ? "2026-12-17T08:30:00Z" : null,
    rewardStickerId: null,
    rewardStickerLabelZh: null,
    rewardStickerLabelEn: null,
    rewardStickerSpriteUrl: null,
    ...extra,
  };
}

function importedDish(dishId: string, displayName: string, icon16AssetId: string) {
  return {
    dishId,
    displayName,
    categoryLabel: "饮品",
    description: "香浓。",
    sellPrice: 120,
    isDrink: true,
    originalImageAssetId: null,
    previewAssetId: null,
    icon16AssetId,
  };
}

const importedMenu = {
  menuId: "imported-menu",
  menuSlug: "spring-tea",
  title: "好友的春日茶点",
  subtitle: null,
  templateId: "kutea-scroll",
  layoutPreset: "FOUR_GRID",
  pageCount: 1,
  origin: "IMPORTED",
  importedFromAuthor: "D20261201",
  createdAt: "2026-12-17T00:00:00Z",
  updatedAt: "2026-12-17T00:00:00Z",
  items: [
    { blockId: "b-1", dish: importedDish("d-1", "榛果拿铁", "icon-1") },
    { blockId: "b-2", dish: importedDish("d-2", "桃桃乌龙", "icon-2") },
    { blockId: "b-3", dish: importedDish("d-1", "榛果拿铁", "icon-1") },
  ].map((block, index) => ({
    ...block,
    dishId: block.dish.dishId,
    displayMode: "PIXEL_ICON",
    titleOverride: null,
    blurbOverride: null,
    priceLabelOverride: null,
    sellPriceOverride: null,
    hideBlurb: false,
    pageIndex: 0,
    orderIndex: index,
    x: null,
    y: null,
    w: null,
    h: null,
    title: block.dish.displayName,
    blurb: block.dish.description,
    priceLabel: "120G",
    effectiveSellPrice: 120,
  })),
};

function upload() {
  const input = screen.getByLabelText(copy.menuImportPackage, { selector: "input" });
  fireEvent.change(input, { target: { files: [new File(["zip"], "friend.ptsmenu")] } });
}

describe("MenusPage", () => {
  it("lists menus with their paper, size and imported badge", async () => {
    renderPage();
    const card = (await screen.findByText("春日茶点")).closest("li") as HTMLElement;
    expect(within(card).getByText("3 道菜 · 苦茶竹简茶卷")).toBeInTheDocument();
    expect(within(card).getByText(copy.menuAuthorNote.replace("{author}", "D20261201"))).toBeInTheDocument();
    expect(within(card).getByText(copy.menuOriginImported)).toBeInTheDocument();
  });

  it("creates a blank menu and opens it", async () => {
    server.use(
      http.post("/api/v1/menus", () => HttpResponse.json({ menuId: "new-menu" }, { status: 201 })),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuCreateBlank }));
    expect(await screen.findByTestId("location")).toHaveTextContent("/menus/new-menu");
  });

  it("unboxes an imported package before opening it and unlocks the first-import achievement", async () => {
    let uploaded = false;
    let imported = false;
    let achievementReads = 0;
    server.use(
      http.post("/api/v1/menus/import-package", async ({ request }) => {
        uploaded = (request.headers.get("content-type") ?? "").startsWith("multipart/form-data");
        imported = true;
        return HttpResponse.json(importedMenu, { status: 201 });
      }),
      http.get("/api/v1/achievements", () => {
        achievementReads += 1;
        const unlocked = imported;
        return HttpResponse.json({
          unlockedCount: unlocked ? 1 : 0,
          totalCount: 8,
          achievements: [
            achievement("first_import_menu", unlocked, {
              rewardStickerId: "ach-wax-seal",
              rewardStickerLabelZh: "远方来信火漆印",
              rewardStickerLabelEn: "Wax Seal",
              rewardStickerSpriteUrl: "/api/v1/pixel-studio/sprites/stickers/ach-wax-seal",
            }),
          ],
        });
      }),
    );
    renderPage({ withToasts: true });
    await screen.findByText("春日茶点");
    await waitFor(() => expect(achievementReads).toBe(1)); // the cold-start baseline
    upload();

    const dialog = await screen.findByRole("dialog", { name: "好友的春日茶点" });
    expect(uploaded).toBe(true);
    // Still on Menu Studio: the import no longer jumps straight into the editor.
    expect(screen.queryByTestId("location")).toBeNull();
    expect(within(dialog).getByRole("img", { name: copy.menuUnboxSceneAlt })).toHaveAttribute(
      "src",
      expect.stringContaining("menu-import-celebration"),
    );
    expect(dialog).toHaveTextContent(
      copy.menuUnboxFrom.replace("{author}", "D20261201").replace("{count}", "2"),
    );
    const shelf = within(dialog).getByRole("region", { name: copy.menuUnboxShelf });
    const dishes = within(shelf).getAllByRole("listitem");
    expect(dishes.map((dish) => dish.textContent)).toEqual(["榛果拿铁", "桃桃乌龙"]);
    expect(dishes[0].querySelector("img")).toHaveAttribute("src", "/api/v1/assets/icon-1");
    expect(dishes[1]).toHaveStyle({ "--unbox-delay": "90ms" });
    expect(shelf).toHaveTextContent(copy.menuUnboxCount.replace("{count}", "2"));

    // The "first menu import" toast joins the unboxing.
    const toast = await screen.findByRole("button", {
      name: copy.achievementToastOpen.replace("{name}", "第一次导入菜单"),
    });
    expect(toast).toHaveTextContent(copy.achievementToastKicker);
    expect(toast).toHaveTextContent(copy.achievementToastSticker.replace("{name}", "远方来信火漆印"));

    fireEvent.click(within(dialog).getByRole("button", { name: copy.menuUnboxOpen }));
    expect(await screen.findByTestId("location")).toHaveTextContent("/menus/imported-menu");
  });

  it("goes to the Cookbook from the unboxing, or simply closes it", async () => {
    server.use(
      http.post("/api/v1/menus/import-package", () => HttpResponse.json(importedMenu, { status: 201 })),
    );
    renderPage();
    await screen.findByText("春日茶点");
    upload();
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: copy.pickClose }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByTestId("location")).toBeNull();

    upload();
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: copy.menuUnboxCookbook }));
    expect(await screen.findByTestId("location")).toHaveTextContent("/cookbook");
  });

  it.each([
    ["PTS_MENU_PACKAGE_UNSAFE_PATH", "menuImportUnsafe"],
    ["PTS_MENU_PACKAGE_CHECKSUM_MISMATCH", "menuImportTampered"],
    ["PTS_MENU_PACKAGE_GAMEPLAY_INVALID", "menuImportGameplay"],
    ["PTS_MENU_PACKAGE_INVALID", "menuImportFailed"],
  ] as const)("explains a rejected package (%s)", async (code, key) => {
    server.use(
      http.post("/api/v1/menus/import-package", () =>
        HttpResponse.json({ error: { code } }, { status: 422 }),
      ),
    );
    renderPage();
    await screen.findByText("春日茶点");
    upload();
    expect(await screen.findByRole("alert")).toHaveTextContent(copy[key]);
  });

  it("deletes a menu after confirmation", async () => {
    let deleted = false;
    server.use(
      http.delete("/api/v1/menus/:menuId", () => {
        deleted = true;
        menus = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: copy.menuDelete.replace("{title}", "春日茶点") }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: copy.menuDeleteShort }));
    await waitFor(() => expect(deleted).toBe(true));
    expect(await screen.findByText(copy.menuListEmpty)).toBeInTheDocument();
  });
});


it("links directly to the existing menu on a duplicate", async () => {
  server.use(http.post("/api/v1/menus/import-package", () => HttpResponse.json({
    error: { code: "PTS_MENU_DUPLICATE", details: { existingMenuId: "spring", existingMenuTitle: "春日茶点" } },
  }, { status: 409 })));
  renderPage();
  upload();
  expect(await screen.findByRole("alert")).toHaveTextContent("《春日茶点》");
  fireEvent.click(screen.getByRole("button", { name: "打开已有菜单" }));
  expect(screen.getByTestId("location")).toHaveTextContent("/menus/spring");
});

it.each([[1, 1], [0, 2]])("celebrates %i new dishes and %i reused dishes", async (added, reused) => {
  server.use(http.post("/api/v1/menus/import-package", () => HttpResponse.json({
    ...importedMenu, importedDishCount: added, reusedDishCount: reused,
  })));
  renderPage();
  upload();
  const modal = await screen.findByRole("dialog");
  expect(modal).toHaveTextContent("复用已有 " + reused + " 道");
  if (added) expect(modal).toHaveTextContent("新收入 1 道");
  expect(modal).not.toHaveTextContent("收入 0 道");
  expect(modal).not.toHaveTextContent("道菜已收入收集品");
  expect(modal.querySelector(".import-unboxing__count")).toHaveTextContent("复用已有 " + reused + " 道");
});
