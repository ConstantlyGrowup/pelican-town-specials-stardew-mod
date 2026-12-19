import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { catalogs } from "../../i18n/copy";
import { CookbookDetailPage } from "./CookbookDetailPage";
import { CookbookPage } from "./CookbookPage";
import { getSelectedDishIds, resetSelectionStore } from "./selectionStore";

const copy = catalogs["zh-CN"];

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
beforeEach(() => {
  resetSelectionStore();
  server.use(
    http.get("/api/v1/cookbook", () => HttpResponse.json({ items: [], total: 0 })),
    http.get("/api/v1/fishing/shop", () => HttpResponse.json({
      goldBalance: 18, caughtSpeciesIds: [], speciesCatchCounts: {}, items: [],
    })),
    http.get("/api/v1/cookbook/:dish_id", () => HttpResponse.json(detail)),
    http.get("/api/v1/achievements", () => HttpResponse.json(achievementWall)),
    http.get("/api/v1/pixel-studio/manifest", () => HttpResponse.json(studioManifest)),
  );
});

// Tech Pack T7C: the eight achievements (two unlocked) and all ten stickers.
const ACHIEVEMENT_ROWS: Array<[string, string, string | null, string | null]> = [
  ["first_import_menu", "第一次导入菜单", "ach-wax-seal", "远方来信火漆印"],
  ["first_gus_dish", "格斯的首肯", "ach-chef-hat", "迷你厨师帽"],
  ["first_blueprint_dish", "零额度像素厨神", "ach-heart-garnish", "暖心糖霜爱心"],
  ["first_menu_created", "鹈鹕镇掌柜", "ach-stardrop-gem", "紫星果小徽章"],
  ["first_mod_export", "搬进星露谷！", "ach-forest-leaf", "森林嫩叶芽"],
  ["first_fish_caught", "栈桥初甩竿", null, null],
  ["first_shop_badge", "威利的常客", null, null],
  ["five_dishes_collected", "小镇名厨", "ach-kitchen-spark", "秘制美味星芒"],
];
const UNLOCKED = new Set(["first_import_menu", "first_fish_caught"]);
const achievementWall = {
  unlockedCount: UNLOCKED.size,
  totalCount: 8,
  achievements: ACHIEVEMENT_ROWS.map(([id, titleZh, stickerId, stickerZh]) => ({
    id,
    titleZh,
    titleEn: id,
    hintZh: `${titleZh}的线索`,
    hintEn: "hint",
    unlocked: UNLOCKED.has(id),
    unlockedAt: UNLOCKED.has(id) ? "2026-12-17T08:30:00Z" : null,
    rewardStickerId: stickerId,
    rewardStickerLabelZh: stickerZh,
    rewardStickerLabelEn: stickerZh ? `${stickerZh} EN` : null,
    rewardStickerSpriteUrl: stickerId ? `/api/v1/pixel-studio/sprites/stickers/${stickerId}` : null,
  })),
};
const STICKERS: Array<[string, string, boolean]> = [
  ["reward-golden-star", "垂钓金星奖章", true],
  ["reward-pearl-glaze", "珠光糖珠点缀", false],
  ["reward-legend-crown", "传说主厨金冠", false],
  ["reward-iridium-sparkle", "铱星紫晶星辉", false],
  ...ACHIEVEMENT_ROWS.filter((row) => row[2]).map(
    ([id, , stickerId, stickerZh]) => [stickerId as string, stickerZh as string, UNLOCKED.has(id)] as [string, string, boolean],
  ),
];
const studioManifest = {
  schemaVersion: 1,
  canvasSize: 16,
  recommendedPalette: [],
  categories: [],
  unlockedStickers: STICKERS.map(([id, labelZh, unlocked]) => ({
    id,
    labelZh,
    labelEn: id,
    spriteUrl: `/api/v1/pixel-studio/sprites/stickers/${id}`,
    unlocked,
    unlockHintZh: `${labelZh}的获取方式`,
    unlockHintEn: "how to unlock",
  })),
};
afterAll(() => server.close());

function renderInRouter(initialEntries: string[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route path="/cookbook" element={<CookbookPage />} />
          <Route path="/cookbook/:dishId" element={<CookbookDetailPage />} />
          <Route path="/drafts/:draftId" element={<div>opened draft</div>} />
          <Route path="/menus/:menuId" element={<div>opened menu</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const summary = {
  dishId: "dish-1",
  archivedAt: "2026-08-04T00:00:00Z",
  displayName: "春日面碗",
  categoryLabel: "主菜",
  description: "一碗春天气息的热汤面。",
  tags: ["spring", "noodles"],
};

const detail = {
  dishId: "dish-1",
  archivedAt: "2026-08-04T00:00:00Z",
  displayName: "春日面碗",
  internalName: "SpringNoodleBowl",
  categoryLabel: "主菜",
  description: "一碗春天气息的热汤面。",
  tags: ["spring", "noodles"],
  gameplay: {
    ingredients: [
      {
        itemId: "24",
        displayName: "Parsnip",
        quantity: 1,
        mappingReason: "catalog match",
        catalogVersion: "stardew-1.6.15-v1",
      },
    ],
    recovery: { edibility: 20, energyRestore: 50, healthRestore: 22, calculationVersion: "stardew-1.6" },
    sellPrice: 35,
    isDrink: false,
    recipeUnlock: "DEFAULT",
  },
  visuals: {
    generatedArtAssetId: "00000000-0000-4000-8000-000000000001",
    previewAssetId: "00000000-0000-4000-8000-000000000002",
    iconSourceAssetId: null,
    icon16AssetId: "00000000-0000-4000-8000-000000000003",
    sourceRevision: 1,
    promptVersion: "visual-v1",
  },
};

const secondSummary = {
  ...summary,
  dishId: "dish-2",
  displayName: "菠菜烟熏三文鱼",
  description: "烟熏香气和春日蔬菜的组合。",
};

const secondDetail = {
  ...detail,
  ...secondSummary,
  internalName: "SmokedSpinachSalmon",
  visuals: {
    ...detail.visuals,
    previewAssetId: "00000000-0000-4000-8000-000000000012",
    icon16AssetId: "00000000-0000-4000-8000-000000000013",
  },
};

function numberedSummary(index: number) {
  return {
    ...summary,
    dishId: `dish-${index}`,
    displayName: `测试菜品 ${String(index).padStart(2, "0")}`,
  };
}

describe("cookbook", () => {
  it("shows the achievement wall and the full sticker cabinet on ?tab=achievements (Tech Pack T7C)", async () => {
    renderInRouter(["/cookbook?tab=achievements"]);

    const tab = await screen.findByRole("tab", { name: `${copy.cookbookTabAchievements} (2/8)` });
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(tab.querySelector("img")).toHaveAttribute("src", expect.stringContaining("icon-achievement-trophy"));
    expect(screen.getByTestId("achievements-count")).toHaveTextContent("2 / 8");
    expect(await screen.findByTestId("stickers-count")).toHaveTextContent("2 / 10");

    const wall = screen.getByRole("region", { name: copy.achievementsWallTitle });
    const cards = within(wall).getAllByRole("listitem");
    expect(cards).toHaveLength(8);
    const imported = cards[0];
    expect(imported).toHaveClass("is-unlocked");
    expect(imported).toHaveAccessibleName(`第一次导入菜单 · ${copy.achievementDone}`);
    expect(imported.querySelector(".achievement-card__badge")).toHaveAttribute(
      "src",
      expect.stringContaining("ach-first-import-menu"),
    );
    expect(imported).toHaveTextContent("远方来信火漆印");
    expect(within(imported).getByRole("link", { name: copy.achievementUseSticker })).toHaveAttribute(
      "href",
      "/create?mode=blueprint",
    );
    const locked = cards[1];
    expect(locked).toHaveClass("is-locked");
    expect(locked).toHaveTextContent("格斯的首肯的线索");
    expect(locked).not.toHaveTextContent("迷你厨师帽");
    // An unlocked achievement without a sticker still shows its date.
    expect(cards[5]).toHaveClass("is-unlocked");
    expect(cards[5].querySelector(".achievement-card__done")).toHaveTextContent("2026");

    const cabinet = screen.getByRole("region", { name: copy.achievementsStickerShelfTitle });
    const stickers = within(cabinet).getAllByRole("listitem");
    expect(stickers.map((item) => item.getAttribute("data-sticker-id"))).toEqual(STICKERS.map(([id]) => id));
    expect(stickers.filter((item) => item.classList.contains("is-owned"))).toHaveLength(2);
    expect(within(stickers[0]).getByRole("link", { name: "垂钓金星奖章" })).toHaveAttribute(
      "href",
      "/create?mode=blueprint",
    );
    const lockedSticker = within(stickers[5]).getByRole("img", { name: `迷你厨师帽 · ${copy.achievementLocked}` });
    fireEvent.pointerEnter(lockedSticker.parentElement as HTMLElement);
    expect(screen.getByRole("tooltip")).toHaveTextContent("迷你厨师帽的获取方式");
  });

  it("renders summaries and never shows source labels even when injected", async () => {
    server.use(
      http.get("/api/v1/cookbook", () =>
        HttpResponse.json({
          items: [
            {
              ...summary,
              mode: "ASK_GUS",
              sourceDraftId: "draft-secret",
              gusComment: "gus-secret",
              visionModel: "model-secret",
            },
          ],
          nextCursor: null,
          total: 1,
        }),
      ),
    );
    renderInRouter(["/cookbook"]);

    expect(await screen.findByRole("heading", { name: "春日面碗" })).toBeVisible();
    expect(screen.getByText("主菜")).toBeVisible();
    expect(screen.queryByText(/ASK_GUS|Gus|model-secret/)).not.toBeInTheDocument();
  });

  it("uses the collection tab icon without implying a recipe capacity", async () => {
    const { container } = renderInRouter(["/cookbook"]);

    expect(await screen.findByRole("heading", { name: copy.cookbookTitle })).toBeVisible();
    expect(container.querySelector(".cookbook-tabs .game-ui-icon--collections")).not.toBeNull();
    expect(screen.queryByText(/\/\s*24/)).not.toBeInTheDocument();
  });

  it("toggles selection by dishId only", async () => {
    server.use(
      http.get("/api/v1/cookbook", () =>
        HttpResponse.json({ items: [summary], nextCursor: null, total: 1 }),
      ),
    );
    renderInRouter(["/cookbook"]);

    await screen.findByRole("heading", { name: "春日面碗" });
    fireEvent.click(screen.getByRole("checkbox"));

    expect(getSelectedDishIds()).toEqual(new Set(["dish-1"]));
  });

  it("switches the right preview without navigating, then opens the full detail page", async () => {
    server.use(
      http.get("/api/v1/cookbook", () =>
        HttpResponse.json({ items: [summary, secondSummary], nextCursor: null, total: 2 }),
      ),
      http.get("/api/v1/cookbook/:dish_id", ({ params }) =>
        HttpResponse.json(params.dish_id === "dish-2" ? secondDetail : detail),
      ),
    );
    renderInRouter(["/cookbook"]);

    expect(await screen.findByRole("img", { name: "春日面碗预览" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "查看菠菜烟熏三文鱼预览" }));

    expect(await screen.findByRole("img", { name: "菠菜烟熏三文鱼预览" })).toHaveAttribute(
      "src",
      "/api/v1/assets/00000000-0000-4000-8000-000000000012",
    );
    expect(screen.getByRole("link", { name: "查看完整菜品 →" })).toHaveAttribute(
      "href",
      "/cookbook/dish-2",
    );
  });

  it("renders detail without source fields", async () => {
    server.use(
      http.get("/api/v1/cookbook/:dish_id", () =>
        HttpResponse.json({ ...detail, internalProvenance: { secret: true } }),
      ),
    );
    const { container } = renderInRouter(["/cookbook/dish-1"]);

    expect(await screen.findByRole("heading", { name: "春日面碗" })).toBeVisible();
    expect(screen.getByText("Parsnip × 1")).toBeVisible();
    expect(screen.getByRole("img", { name: "春日面碗预览" })).toHaveAttribute(
      "src",
      "/api/v1/assets/00000000-0000-4000-8000-000000000002",
    );
    fireEvent.click(screen.getByRole("button", { name: copy.galleryIcon }));
    expect((await screen.findByRole("img", { name: "春日面碗像素图标" }))).toHaveAttribute(
      "src",
      "/api/v1/assets/00000000-0000-4000-8000-000000000003",
    );
    const statRows = [...container.querySelectorAll(".stat-row")];
    expect(statRows[0]?.querySelector(".game-ui-icon--energy")).not.toBeNull();
    expect(statRows[2]?.querySelector(".specific-icon--edibility")).not.toBeNull();
    expect(screen.queryByText(/internalProvenance|secret/)).not.toBeInTheDocument();
  });

  it("floats the action bar only while dishes are checked", async () => {
    server.use(
      http.get("/api/v1/cookbook", () =>
        HttpResponse.json({ items: [summary, secondSummary], nextCursor: null, total: 2 }),
      ),
    );
    renderInRouter(["/cookbook"]);

    await screen.findByRole("heading", { name: "春日面碗" });
    expect(screen.queryByRole("button", { name: copy.batchDelete })).toBeNull();

    expect(document.querySelector(".selection-bar")).toBeNull();
    const check = screen.getByRole("checkbox", { name: /春日面碗/ });
    fireEvent.click(check);
    expect(screen.getByRole("button", { name: copy.batchDelete })).toBeVisible();
    expect(screen.getByRole("button", { name: copy.menuCompose })).toBeEnabled();
    expect(document.querySelector(".selection-bar")).toHaveTextContent("已选 1 道");
    fireEvent.click(screen.getByRole("button", { name: "取消选择" }));
    expect(check).not.toBeChecked();
    expect(document.querySelector(".selection-bar")).toBeNull();
  });

  it("keeps locked fish as silhouettes with clues on hover and focus only", async () => {
    renderInRouter(["/cookbook?tab=fishing"]);
    const fish = await screen.findAllByRole("listitem", { name: copy.codexUnknownFish });
    expect(fish).toHaveLength(8);
    expect(screen.getByRole("tab", { name: /鱼获图鉴.*0\/8/ })).toHaveAttribute("aria-selected", "true");
    const slot = fish[0];
    expect(slot).toHaveClass("is-unknown");
    expect(slot.textContent).toBe("???");
    expect(screen.queryByText(copy.codexUnknownHint)).toBeNull();
    const trigger = slot.querySelector("[tabindex]") as HTMLElement;
    fireEvent.pointerEnter(trigger);
    expect(screen.getByRole("tooltip")).toHaveTextContent(copy.codexUnknownHint);
    fireEvent.pointerLeave(trigger);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.keyDown(document.body, { key: "Tab" });
    fireEvent.focus(trigger);
    expect(trigger).toHaveAccessibleDescription(expect.stringContaining(copy.codexUnknownHint));
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("composes a new menu from the selected dishes", async () => {
    let body: unknown = null;
    server.use(
      http.get("/api/v1/cookbook", () =>
        HttpResponse.json({ items: [summary, secondSummary], nextCursor: null, total: 2 }),
      ),
      http.post("/api/v1/menus", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ menuId: "menu-1" }, { status: 201 });
      }),
    );
    renderInRouter(["/cookbook"]);
    await screen.findByRole("heading", { name: "春日面碗" });
    expect(screen.queryByRole("button", { name: copy.menuCompose })).toBeNull();
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    fireEvent.click(screen.getByRole("button", { name: copy.menuCompose }));

    expect(await screen.findByText("opened menu")).toBeInTheDocument();
    expect(body).toEqual({ title: copy.menuDefaultTitle, dishIds: [secondSummary.dishId] });
  });

  it("confirms batch delete, deletes each selected dish, and clears the selection", async () => {
    const deleted: string[] = [];
    server.use(
      http.get("/api/v1/cookbook", () =>
        HttpResponse.json({ items: [summary, secondSummary], nextCursor: null, total: 2 }),
      ),
      http.delete("/api/v1/cookbook/:dish_id", ({ params }) => {
        deleted.push(String(params.dish_id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderInRouter(["/cookbook"]);

    await screen.findByRole("heading", { name: "春日面碗" });
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    fireEvent.click(screen.getByRole("button", { name: copy.batchDelete }));

    expect(
      screen.getByText(copy.batchDeleteMessage.replace("{count}", "2")),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: copy.deleteDish }));

    await waitFor(() => expect(deleted.sort()).toEqual(["dish-1", "dish-2"]));
    await waitFor(() => expect(getSelectedDishIds().size).toBe(0));
    expect(screen.queryByText(copy.batchDeleteMessage.replace("{count}", "2"))).toBeNull();
  });

  it("keeps the selection and shows an error when a batch delete fails", async () => {
    server.use(
      http.get("/api/v1/cookbook", () =>
        HttpResponse.json({ items: [summary], nextCursor: null, total: 1 }),
      ),
      http.delete("/api/v1/cookbook/:dish_id", () =>
        HttpResponse.json({ detail: "boom" }, { status: 500 }),
      ),
    );
    renderInRouter(["/cookbook"]);

    await screen.findByRole("heading", { name: "春日面碗" });
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.click(screen.getByRole("button", { name: copy.batchDelete }));
    fireEvent.click(screen.getByRole("button", { name: copy.deleteDish }));

    expect(await screen.findByRole("alert")).toHaveTextContent(copy.batchDeleteFailed);
    expect(getSelectedDishIds()).toEqual(new Set(["dish-1"]));
  });

  it("paginates collection items eight at a time and keeps selection across pages", async () => {
    const dishes = Array.from({ length: 11 }, (_, index) => numberedSummary(index + 1));
    server.use(
      http.get("/api/v1/cookbook", () =>
        HttpResponse.json({ items: dishes, nextCursor: null, total: dishes.length }),
      ),
    );
    renderInRouter(["/cookbook"]);

    expect(await screen.findByText(copy.pageIndicator.replace("{current}", "1").replace("{total}", "2"))).toBeVisible();
    expect(screen.getByText(copy.collectionItemsCount.replace("{count}", "11"))).toBeVisible();
    expect(screen.getByRole("button", { name: "查看测试菜品 01预览" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "查看测试菜品 11预览" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: copy.nextPage }));
    expect(await screen.findByRole("button", { name: "查看测试菜品 11预览" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "查看测试菜品 01预览" })).toBeNull();
    fireEvent.click(screen.getAllByRole("checkbox")[0]);

    fireEvent.click(screen.getByRole("button", { name: copy.previousPage }));
    expect(await screen.findByRole("button", { name: "查看测试菜品 01预览" })).toBeVisible();
    expect(screen.getByText(copy.selectedCount.replace("{count}", "1"))).toBeVisible();
  });

  it("restores a requested page and falls back after deleting the last item", async () => {
    let dishes = Array.from({ length: 9 }, (_, index) => numberedSummary(index + 1));
    server.use(
      http.get("/api/v1/cookbook", () =>
        HttpResponse.json({ items: dishes, nextCursor: null, total: dishes.length }),
      ),
      http.delete("/api/v1/cookbook/:dish_id", ({ params }) => {
        dishes = dishes.filter((dish) => dish.dishId !== String(params.dish_id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderInRouter(["/cookbook?page=2"]);

    expect(await screen.findByRole("button", { name: "查看测试菜品 09预览" })).toBeVisible();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: copy.batchDelete }));
    fireEvent.click(screen.getByRole("button", { name: copy.deleteDish }));

    expect(await screen.findByText(copy.pageIndicator.replace("{current}", "1").replace("{total}", "1"))).toBeVisible();
    expect(screen.getByRole("button", { name: "查看测试菜品 01预览" })).toBeVisible();
    expect(screen.getByText(copy.collectionItemsCount.replace("{count}", "8"))).toBeVisible();
  });

  it("confirms before delete, calls DELETE, and navigates back", async () => {
    const deleteSpy = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(
      http.get("/api/v1/cookbook/:dish_id", () => HttpResponse.json(detail)),
      http.delete("/api/v1/cookbook/:dish_id", deleteSpy),
    );
    renderInRouter(["/cookbook/dish-1"]);

    await screen.findByRole("heading", { name: "春日面碗" });
    fireEvent.click(screen.getByRole("button", { name: copy.deleteDish }));
    fireEvent.click(screen.getByRole("button", { name: copy.cancelDelete }));
    expect(deleteSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: copy.deleteDish }));
    fireEvent.click(screen.getByRole("button", { name: copy.confirmDelete }));

    expect(await screen.findByText(copy.cookbookTitle)).toBeVisible();
    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(getSelectedDishIds().has("dish-1")).toBe(false);
  });

  it("copies a dish into a new blueprint draft without touching the dish", async () => {
    const cloneSpy = vi.fn(() =>
      HttpResponse.json({ draftId: "draft-clone", mode: "BLUEPRINT" }, { status: 201 }),
    );
    const deleteSpy = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(
      http.post("/api/v1/cookbook/:dish_id/clone-blueprint", cloneSpy),
      http.delete("/api/v1/cookbook/:dish_id", deleteSpy),
    );
    renderInRouter(["/cookbook/dish-1"]);

    const clone = await screen.findByRole("button", { name: copy.cloneToBlueprint });
    expect(screen.queryByText(copy.cloneToBlueprintHint)).toBeNull();
    fireEvent.keyDown(document.body, { key: "Tab" });
    fireEvent.focus(clone);
    expect(screen.getByRole("tooltip")).toHaveTextContent(copy.cloneToBlueprintHint);
    fireEvent.click(screen.getByRole("button", { name: copy.cloneToBlueprint }));

    expect(await screen.findByText("opened draft")).toBeVisible();
    expect(cloneSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it("stays on the dish and explains when copying fails", async () => {
    server.use(
      http.post("/api/v1/cookbook/:dish_id/clone-blueprint", () =>
        HttpResponse.json({ error: { code: "PTS_COOKBOOK_NOT_FOUND" } }, { status: 404 }),
      ),
    );
    renderInRouter(["/cookbook/dish-1"]);

    fireEvent.click(await screen.findByRole("button", { name: copy.cloneToBlueprint }));

    expect(await screen.findByText(copy.cloneToBlueprintFailed)).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: "春日面碗" })).toBeVisible();
  });
});


it("shows real base and shop progress on the final full-width badge", async () => {
  const finale = {
    ...achievementWall.achievements[1], id: "pelican_town_thank_you", titleZh: "鹈鹕镇的致谢",
    rewardBonusTrialQuota: 1, rewardStickerId: null,
  };
  server.use(http.get("/api/v1/achievements", () => HttpResponse.json({
    ...achievementWall, totalCount: 9, achievements: [...achievementWall.achievements, finale],
  })));
  renderInRouter(["/cookbook?tab=achievements"]);
  const item = (await screen.findByText("鹈鹕镇的致谢")).closest("li")!;
  expect(item).toHaveClass("achievement-card--finale");
  expect(item.querySelector("img")).toHaveAttribute("src", expect.stringContaining("ach-pelican-town-thanks"));
  await waitFor(() => expect(item).toHaveTextContent("基础成就 2/8 · 威利徽章 1/4"));
  expect(item).toHaveTextContent("+1 次公共试用额度");
});
