import { installStardewRoutes } from "./support/stardew";
import { installMenuTemplates } from "./support/menu-templates";
import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Tech Pack T4 fake-flow E2E: Menu Studio with every API call intercepted.
 * The paper templates are the real Art Pack A3 files from resources/.
 */

const CSRF = "e2e-csrf-token";
const MENU_ID = "11111111-1111-4111-8111-111111111111";
const DEFAULT_AUTHOR = "D20261204";
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJUlEQVR4nGM8UaHxn4ECwESJ5lEDIICJgULANGoAw2gYMFAeBgAB6gKHluAefQAAAABJRU5ErkJggg==",
  "base64",
);

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

const dish = {
  dishId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  displayName: "榛果拿铁",
  categoryLabel: "饮品",
  description: "香浓顺滑的榛果拿铁。",
  sellPrice: 180,
  isDrink: true,
  originalImageAssetId: "asset-photo",
  previewAssetId: null,
  icon16AssetId: "asset-icon",
};

type State = { menu: Record<string, unknown> | null; exports: number };

function menuView(items: unknown[], body: Record<string, unknown> = {}) {
  return {
    menuId: MENU_ID,
    menuSlug: "spring-tea",
    title: "鹈鹕镇新菜单",
    subtitle: null,
    templateId: "tavern-oak",
    layoutPreset: "TWO_HERO",
    pageCount: 1,
    origin: "LOCAL",
    importedFromAuthor: null,
    authorName: null,
    defaultAuthorName: DEFAULT_AUTHOR,
    createdAt: "2026-12-04T00:00:00Z",
    updatedAt: "2026-12-04T00:00:00Z",
    ...body,
    effectiveAuthorName: (body.authorName as string | null | undefined) ?? DEFAULT_AUTHOR,
    items,
  };
}

function itemView(entry: Record<string, unknown>, index: number) {
  return {
    blockId: entry.blockId ?? `block-${index}`,
    dishId: dish.dishId,
    displayMode: entry.displayMode ?? "ORIGINAL",
    titleOverride: entry.titleOverride ?? null,
    blurbOverride: entry.blurbOverride ?? null,
    priceLabelOverride: entry.priceLabelOverride ?? null,
    sellPriceOverride: entry.sellPriceOverride ?? null,
    hideBlurb: entry.hideBlurb ?? false,
    pageIndex: entry.pageIndex ?? 0,
    effectiveSellPrice: (entry.sellPriceOverride as number) ?? 180,
    orderIndex: index,
    x: entry.x ?? null,
    y: entry.y ?? null,
    w: entry.w ?? null,
    h: entry.h ?? null,
    title: (entry.titleOverride as string) ?? dish.displayName,
    blurb: (entry.blurbOverride as string) ?? dish.description,
    priceLabel: (entry.priceLabelOverride as string) ?? `${(entry.sellPriceOverride as number) ?? 180}G`,
    dish,
  };
}

async function install(page: Page, state: State) {
  await installStardewRoutes(page);
  await page.route("/session/bootstrap", (route) => route.fulfill({ status: 204, headers: { "X-PTS-CSRF": CSRF } }));
  await page.route("/session/status", (route) =>
    route.fulfill({ status: 200, headers: { "X-PTS-CSRF": CSRF }, body: "" }),
  );
  await page.route("/api/v1/health", (route) => json(route, { status: "ok", app: "PelicanTownSpecials", apiVersion: "v1" }));
  await installMenuTemplates(page);
  await page.route("/api/v1/assets/*", (route) => route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG }));
  await page.route("/api/v1/cookbook", (route) =>
    json(route, {
      items: [
        {
          dishId: dish.dishId,
          archivedAt: "2026-12-04T00:00:00Z",
          displayName: dish.displayName,
          categoryLabel: "饮品",
          description: dish.description,
          tags: [],
          originalImageAssetId: "asset-photo",
          previewAssetId: null,
          icon16AssetId: "asset-icon",
          origin: "LOCAL",
        },
      ],
      nextCursor: null,
      total: 1,
    }),
  );
  await page.route("/api/v1/menus", (route) => {
    if (route.request().method() === "POST") {
      state.menu = menuView([]);
      return json(route, state.menu, 201);
    }
    return json(route, {
      items: state.menu
        ? [
            {
              menuId: MENU_ID,
              menuSlug: state.menu.menuSlug,
              title: state.menu.title,
              subtitle: null,
              authorName: state.menu.authorName,
              effectiveAuthorName: state.menu.effectiveAuthorName,
              templateId: state.menu.templateId,
              layoutPreset: state.menu.layoutPreset,
              pageCount: state.menu.pageCount,
              itemCount: (state.menu.items as unknown[]).length,
              origin: "LOCAL",
              icon16AssetIds: [],
              updatedAt: "2026-12-04T00:00:00Z",
            },
          ]
        : [],
    });
  });
  await page.route(`/api/v1/menus/${MENU_ID}`, async (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const items = (body.items as Array<Record<string, unknown>>).map(itemView);
      state.menu = menuView(items, body);
    }
    return json(route, state.menu);
  });
  await page.route(`/api/v1/menus/${MENU_ID}/export-package`, (route) =>
    route.fulfill({ status: 200, contentType: "application/octet-stream", body: Buffer.from("PK-fake") }),
  );
  await page.route(`/api/v1/menus/${MENU_ID}/export-mod`, (route) => {
    state.exports += 1;
    return json(route, { exportId: "export-1", status: "SUCCEEDED" }, 201);
  });
  await page.route("/api/v1/exports/export-1", (route) =>
    json(route, {
      exportId: "export-1",
      spec: {
        dishIds: [dish.dishId],
        packDisplayName: "鹈鹕镇新菜单",
        packSlug: "SpringTea",
        version: "1.0.0",
        description: "鹈鹕镇新菜单",
        language: "zh-CN",
      },
      authorName: "D20261204",
      uniqueId: "D20261204.PelicanTownSpecials.SpringTea",
      status: "SUCCEEDED",
      dishContentHashes: {},
      compilerVersion: "v1",
      gameVersion: "1.6.15",
      contentPatcherFormat: "2.9.0",
      validation: { valid: true, issues: [], validatedAt: "2026-12-04T00:00:00Z", validatorVersion: "v1" },
      artifactAssetId: "zip-1",
      createdAt: "2026-12-04T00:00:00Z",
      finishedAt: "2026-12-04T00:00:01Z",
      error: null,
    }),
  );
}

test.describe("Menu Studio", () => {
  test("compose a menu, export the poster and package, and bring it into the game", async ({ page }) => {
    const state: State = { menu: null, exports: 0 };
    await install(page, state);
    await page.setViewportSize({ width: 1360, height: 860 });

    await page.goto("/menus");
    await expect(page.getByRole("link", { name: "菜单工坊" })).toBeVisible();
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByText(/还没有菜单/)).toBeVisible();
    await page.getByRole("button", { name: "新建菜单" }).click();
    await expect(page).toHaveURL(new RegExp(`/menus/${MENU_ID}$`));

    await expect(page.locator(".coachmark")).toBeVisible();
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator(".eyebrow, .page-subtitle")).toHaveCount(0);
    await expect(page.getByLabel("菜单代号")).toBeHidden();
    await page.getByRole("button", { name: "+ 从收集品添加菜品" }).click();
    const picker = page.getByRole("dialog", { name: "从收集品添加菜品" });
    await picker.getByRole("searchbox").fill("榛果");
    await picker.getByRole("button", { name: "把「榛果拿铁」加入第 1 页" }).click();
    await expect(picker.getByRole("button", { name: "「榛果拿铁」已在菜单里" })).toBeDisabled();
    await picker.getByRole("button", { name: "完成" }).click();
    await expect(page.locator(".coachmark")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("pts-coachmark-seen-menu-canvas"))).toBeTruthy();
    const canvas = page.getByRole("region", { name: "菜单画布 第 1 页" });
    await expect(canvas.getByText("榛果拿铁", { exact: true })).toBeVisible();
    await expect(canvas.getByText("180G")).toBeVisible();

    // Dishes join as pixel icons; one button switches the whole menu.
    const everyPicture = page.getByRole("group", { name: "全部菜品图片" });
    await expect(everyPicture.getByRole("button", { name: "像素图" })).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.locator(".menu-card__image.is-pixel_icon")).toHaveCount(1);
    await everyPicture.getByRole("button", { name: "实物图" }).click();
    await expect(canvas.locator(".menu-card__image.is-original")).toHaveCount(1);

    // A two-picture dish: no attribute preview to choose.
    await canvas.locator("[data-block-id]").first().click();
    const dishTitle = canvas.getByRole("button", { name: "榛果拿铁", exact: true });
    await dishTitle.press("Enter");
    await expect(dishTitle).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("属性预览图")).toBeDisabled();
    await page.getByLabel("推荐语", { exact: true }).fill("店长推荐的秋日热饮");
    await page.getByLabel("售价", { exact: true }).fill("888");
    await expect(canvas.getByText("888G")).toBeVisible();
    await page.getByRole("tab", { name: "菜单设置" }).click();
    await page.getByRole("button", { name: /苦茶竹简茶卷/ }).click();
    await expect(canvas.getByText("店长推荐的秋日热饮")).toBeVisible();
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByText("菜单已保存。")).toBeVisible();
    expect(state.menu?.templateId).toBe("kutea-scroll");
    const savedItems = state.menu?.items as Array<Record<string, unknown>>;
    expect(savedItems[0]).toMatchObject({ sellPriceOverride: 888, blurbOverride: "店长推荐的秋日热饮" });

    const posterDownload = page.waitForEvent("download");
    const dropdown = page.getByRole("button", { name: "导出", exact: true });
    await expect(page.getByRole("button", { name: "导出当前页 PNG" })).toHaveCount(0);
    await dropdown.click();
    await page.getByRole("button", { name: "导出当前页 PNG" }).click();
    expect((await posterDownload).suggestedFilename()).toBe("spring-tea.png");

    const packageDownload = page.waitForEvent("download");
    await dropdown.click();
    await page.getByRole("button", { name: "导出 .ptsmenu 分享包" }).click();
    expect((await packageDownload).suggestedFilename()).toBe("spring-tea.ptsmenu");

    await page.getByRole("button", { name: "带进游戏" }).click();
    await expect(page).toHaveURL(/\/bring-in-game\/export-1$/);
    expect(state.exports).toBe(1);
  });

  test("classic list on two side-by-side pages with a card moved across", async ({ page }) => {
    const state: State = { menu: null, exports: 0 };
    await install(page, state);
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto("/menus");
    await page.getByRole("button", { name: "新建菜单" }).click();
    await page.getByRole("button", { name: "+ 从收集品添加菜品" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "把「榛果拿铁」加入第 1 页" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "完成" }).click();

    await page.getByRole("button", { name: "经典纯文字" }).click();
    await page.getByRole("button", { name: "+ 增加一页" }).click();
    const first = page.getByRole("region", { name: "菜单画布 第 1 页" });
    const second = page.getByRole("region", { name: "菜单画布 第 2 页" });
    await expect(first).toBeVisible();
    await expect(second).toBeVisible();
    await expect(first.locator(".menu-card.is-classic")).toHaveCount(1);
    await expect(first.locator(".menu-card img")).toHaveCount(0);

    // The first-run hint leaves the page and moves the canvas up; measure after that.
    await expect(page.locator(".coachmark")).toHaveCount(0);
    // Drag the line from page 1 onto the empty second page.
    const row = first.locator("[data-block-id]").first();
    const from = await row.boundingBox();
    const to = await second.boundingBox();
    if (!from || !to) throw new Error("missing boxes");
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(second.locator("[data-block-id]")).toHaveCount(1);

    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByText("菜单已保存。")).toBeVisible();
    expect(state.menu?.pageCount).toBe(2);
    expect(state.menu?.layoutPreset).toBe("CLASSIC_LIST");
    expect((state.menu?.items as Array<Record<string, unknown>>)[0]).toMatchObject({ pageIndex: 1 });
  });

  test("signs the menu and turns it like an open book", async ({ page }) => {
    const state: State = { menu: null, exports: 0 };
    await install(page, state);
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto("/menus");
    await page.getByRole("button", { name: "新建菜单" }).click();

    const author = page.getByLabel("菜单作者（可选）");
    const first = page.getByRole("region", { name: "菜单画布 第 1 页" });
    await expect(author).toHaveAttribute("placeholder", `默认：${DEFAULT_AUTHOR}`);
    await expect(first.getByText(`— ${DEFAULT_AUTHOR} —`)).toBeVisible();
    await author.fill("小林的厨房");
    await expect(first.getByText("— 小林的厨房 —")).toBeVisible();

    // The third page opens a new spread: page 3 on the left, blank paper on the right.
    await page.getByRole("button", { name: "+ 增加一页" }).click();
    await expect(page.getByText("第 1–2 / 2 页")).toBeVisible();
    await page.getByRole("button", { name: "+ 增加一页" }).click();
    await expect(page.getByText("第 3 / 3 页")).toBeVisible();
    const third = page.getByRole("region", { name: "菜单画布 第 3 页" }).locator("xpath=..");
    const blank = page.getByRole("group", { name: "留白对页" });
    await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
    const [left, right] = [await third.boundingBox(), await blank.boundingBox()];
    if (!left || !right) throw new Error("missing pages");
    expect(Math.abs(left.width - right.width)).toBeLessThan(1);
    expect(Math.abs(left.height - right.height)).toBeLessThan(1);
    expect(Math.abs(left.x + left.width - right.x)).toBeLessThan(1);
    expect(Math.abs(left.y - right.y)).toBeLessThan(1);

    await blank.getByRole("button", { name: "＋ 增加第 4 页" }).click();
    await expect(page.getByText("第 3–4 / 4 页")).toBeVisible();
    await expect(blank).toHaveCount(0);
    await page.getByRole("button", { name: "上一页" }).click();
    await expect(page.getByText("第 1–2 / 4 页")).toBeVisible();

    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByText("菜单已保存。")).toBeVisible();
    expect(state.menu).toMatchObject({ authorName: "小林的厨房", pageCount: 4 });
    await page.getByRole("link", { name: "返回菜单工坊" }).click();
    await expect(page.getByText("作者：小林的厨房")).toBeVisible();
  });

  test("stacks the two pages on a narrow window", async ({ page }) => {
    const state: State = { menu: null, exports: 0 };
    await install(page, state);
    await page.setViewportSize({ width: 700, height: 900 });
    await page.goto("/menus");
    await page.getByRole("button", { name: "新建菜单" }).click();
    await page.getByRole("button", { name: "+ 增加一页" }).click();
    const boxes = await Promise.all(
      [1, 2].map((number) => page.getByRole("region", { name: `菜单画布 第 ${number} 页` }).boundingBox()),
    );
    expect(boxes[1]!.y).toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.height);
    expect(boxes[0]!.width).toBeGreaterThan(400);
  });

  test("adds a page when a smaller layout cannot hold the dishes", async ({ page }) => {
    const items = Array.from({ length: 6 }, (_, index) => itemView({ blockId: `block-${index}` }, index));
    const state: State = { menu: menuView(items, { layoutPreset: "SIX_COLUMNS" }), exports: 0 };
    await install(page, state);
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(`/menus/${MENU_ID}`);
    await page.getByRole("button", { name: "4 菜方格" }).click();

    const note = page.getByText("当前一页放不下，给你加了一页～");
    await expect(note).toBeVisible();
    const box = await note.boundingBox();
    expect(Math.abs(box!.x + box!.width / 2 - 680)).toBeLessThan(12);
    expect(Math.abs(box!.y + box!.height / 2 - 430)).toBeLessThan(30);
    await expect(page.getByRole("region", { name: "菜单画布 第 1 页" }).locator("[data-block-id]")).toHaveCount(4);
    await expect(page.getByRole("region", { name: "菜单画布 第 2 页" }).locator("[data-block-id]")).toHaveCount(2);
    await expect(note).toHaveCount(0);
  });
});
