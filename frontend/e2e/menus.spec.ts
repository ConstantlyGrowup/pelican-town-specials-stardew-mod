import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Tech Pack T4 fake-flow E2E: Menu Studio with every API call intercepted.
 * The paper templates are the real Art Pack A3 files from resources/.
 */

const CSRF = "e2e-csrf-token";
const MENU_ID = "11111111-1111-4111-8111-111111111111";
const templatesRoot = resolve(process.cwd(), "..", "resources", "menu-templates");
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJUlEQVR4nGM8UaHxn4ECwESJ5lEDIICJgULANGoAw2gYMFAeBgAB6gKHluAefQAAAABJRU5ErkJggg==",
  "base64",
);

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

const ids = ["tavern-oak", "star9ucks-chalk", "kutea-scroll", "pelican-picnic"];
const templates = {
  canvasWidth: 1200,
  canvasHeight: 1600,
  defaultTemplateId: "tavern-oak",
  templates: ids.map((templateId) => ({
    templateId,
    labelZh: templateId === "kutea-scroll" ? "苦茶竹简茶卷" : templateId,
    labelEn: templateId,
    primaryTextColor: "#2E1D12",
    secondaryTextColor: "#563826",
    cardBackgroundColor: "#FFFDF7",
    headerSafeRect: { x: 256, y: 56, width: 688, height: 76 },
    bodySafeRect: { x: 80, y: 200, width: 1040, height: 1300 },
    paperUrl: `/api/v1/menu-templates/${templateId}/paper`,
    thumbUrl: `/api/v1/menu-templates/${templateId}/thumb`,
  })),
};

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
    origin: "LOCAL",
    importedFromAuthor: null,
    createdAt: "2026-12-04T00:00:00Z",
    updatedAt: "2026-12-04T00:00:00Z",
    ...body,
    items,
  };
}

function itemView(entry: Record<string, unknown>, index: number) {
  return {
    blockId: entry.blockId ?? `block-${index}`,
    dishId: dish.dishId,
    displayMode: "ORIGINAL",
    titleOverride: entry.titleOverride ?? null,
    blurbOverride: entry.blurbOverride ?? null,
    priceLabelOverride: entry.priceLabelOverride ?? null,
    orderIndex: index,
    x: entry.x ?? null,
    y: entry.y ?? null,
    w: entry.w ?? null,
    h: entry.h ?? null,
    title: (entry.titleOverride as string) ?? dish.displayName,
    blurb: (entry.blurbOverride as string) ?? dish.description,
    priceLabel: (entry.priceLabelOverride as string) ?? "180G",
    dish,
  };
}

async function install(page: Page, state: State) {
  await page.route("/session/bootstrap", (route) => route.fulfill({ status: 204, headers: { "X-PTS-CSRF": CSRF } }));
  await page.route("/session/status", (route) =>
    route.fulfill({ status: 200, headers: { "X-PTS-CSRF": CSRF }, body: "" }),
  );
  await page.route("/api/v1/health", (route) => json(route, { status: "ok", app: "PelicanTownSpecials", apiVersion: "v1" }));
  await page.route("/api/v1/menu-templates", (route) => json(route, templates));
  await page.route("/api/v1/menu-templates/*/*", (route) => {
    const [templateId, kind] = new URL(route.request().url()).pathname.split("/").slice(-2);
    return route.fulfill({
      status: 200,
      contentType: "image/png",
      body: readFileSync(resolve(templatesRoot, templateId, `${kind}.png`)),
    });
  });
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
              templateId: state.menu.templateId,
              layoutPreset: state.menu.layoutPreset,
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
    await expect(page.getByText(/还没有菜单/)).toBeVisible();
    await page.getByRole("button", { name: "新建空白菜单" }).click();
    await expect(page).toHaveURL(new RegExp(`/menus/${MENU_ID}$`));

    await page.getByRole("button", { name: "把「榛果拿铁」加入菜单" }).click();
    const canvas = page.getByRole("region", { name: "菜单画布" });
    await expect(canvas.getByText("榛果拿铁", { exact: true })).toBeVisible();
    await expect(canvas.getByText("180G")).toBeVisible();

    // A two-picture dish: no attribute preview to choose.
    await page.getByRole("button", { name: "榛果拿铁" }).first().click();
    await expect(page.getByLabel("属性预览图")).toBeDisabled();
    await page.getByLabel("推荐语").fill("店长推荐的秋日热饮");
    await page.getByRole("button", { name: /苦茶竹简茶卷/ }).click();
    await expect(canvas.getByText("店长推荐的秋日热饮")).toBeVisible();
    await page.getByRole("button", { name: "保存菜单" }).click();
    await expect(page.getByText("菜单已保存。")).toBeVisible();
    expect(state.menu?.templateId).toBe("kutea-scroll");

    const posterDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "导出高清海报 PNG" }).click();
    expect((await posterDownload).suggestedFilename()).toBe("spring-tea.png");

    const packageDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "导出 .ptsmenu 分享包" }).click();
    expect((await packageDownload).suggestedFilename()).toBe("spring-tea.ptsmenu");

    await page.getByRole("button", { name: "一键打包带进游戏" }).click();
    await expect(page).toHaveURL(/\/bring-in-game\/export-1$/);
    expect(state.exports).toBe(1);
  });
});
