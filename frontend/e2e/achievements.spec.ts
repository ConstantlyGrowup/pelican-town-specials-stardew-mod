import { installMenuTemplates } from "./support/menu-templates";
import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Tech Pack T7C fake-flow E2E: importing a friend's `.ptsmenu` opens the
 * unboxing, the "first menu import" toast slides in, and clicking it opens
 * the achievement wall. Every API call is intercepted.
 */

const CSRF = "e2e-csrf-token";
const MENU_ID = "22222222-2222-4222-8222-222222222222";
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJUlEQVR4nGM8UaHxn4ECwESJ5lEDIICJgULANGoAw2gYMFAeBgAB6gKHluAefQAAAABJRU5ErkJggg==",
  "base64",
);

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

const ACHIEVEMENTS: Array<[string, string, string | null, string | null]> = [
  ["first_import_menu", "第一次导入菜单", "ach-wax-seal", "远方来信火漆印"],
  ["first_gus_dish", "格斯的首肯", "ach-chef-hat", "迷你厨师帽"],
  ["first_blueprint_dish", "零额度像素厨神", "ach-heart-garnish", "暖心糖霜爱心"],
  ["first_menu_created", "鹈鹕镇掌柜", "ach-stardrop-gem", "紫星果小徽章"],
  ["first_mod_export", "搬进星露谷！", "ach-forest-leaf", "森林嫩叶芽"],
  ["first_fish_caught", "栈桥初甩竿", null, null],
  ["first_shop_badge", "威利的常客", null, null],
  ["five_dishes_collected", "小镇名厨", "ach-kitchen-spark", "秘制美味星芒"],
  ["pelican_town_thank_you", "鹈鹕镇的致谢", null, null],
];

function wall(unlocked: Set<string>) {
  const achievements = ACHIEVEMENTS.map(([id, titleZh, stickerId, stickerZh]) => ({
    id,
    titleZh,
    titleEn: id,
    hintZh: `${titleZh}：去探索吧`,
    hintEn: "explore",
    unlocked: unlocked.has(id),
    unlockedAt: unlocked.has(id) ? "2026-12-17T08:30:00Z" : null,
    rewardBonusTrialQuota: id === "pelican_town_thank_you" ? 1 : 0,
    rewardStickerId: stickerId,
    rewardStickerLabelZh: stickerZh,
    rewardStickerLabelEn: stickerZh,
    rewardStickerSpriteUrl: stickerId ? `/api/v1/pixel-studio/sprites/stickers/${stickerId}` : null,
  }));
  return { unlockedCount: unlocked.size, totalCount: achievements.length, achievements };
}

function manifest(unlocked: Set<string>) {
  const shop = ["reward-golden-star", "reward-pearl-glaze", "reward-legend-crown", "reward-iridium-sparkle"];
  const rewards = ACHIEVEMENTS.filter((row) => row[2]);
  return {
    schemaVersion: 1,
    canvasSize: 16,
    recommendedPalette: [],
    categories: [],
    unlockedStickers: [
      ...shop.map((id) => ({ id, labelZh: id, labelEn: id, unlocked: false, unlockHintZh: "威利的商店", unlockHintEn: "shop" })),
      ...rewards.map(([achievementId, , id, label]) => ({
        id: id as string,
        labelZh: label as string,
        labelEn: label as string,
        unlocked: unlocked.has(achievementId),
        unlockHintZh: `解锁成就获得`,
        unlockHintEn: "achievement",
      })),
    ].map((sticker) => ({ ...sticker, spriteUrl: `/api/v1/pixel-studio/sprites/stickers/${sticker.id}` })),
  };
}

function dish(dishId: string, displayName: string) {
  return {
    dishId,
    displayName,
    categoryLabel: "饮品",
    description: "好友的拿手好菜。",
    sellPrice: 150,
    isDrink: true,
    originalImageAssetId: null,
    previewAssetId: null,
    icon16AssetId: `icon-${dishId}`,
  };
}

const importedDishes = [
  dish("d1d1d1d1-0000-4000-8000-000000000001", "榛果拿铁"),
  dish("d1d1d1d1-0000-4000-8000-000000000002", "桃桃乌龙"),
  dish("d1d1d1d1-0000-4000-8000-000000000003", "枫糖可颂"),
];

const importedMenu = {
  importedDishCount: 3,
  reusedDishCount: 0,
  menuId: MENU_ID,
  menuSlug: "friend-menu",
  title: "好友的星九克菜单",
  subtitle: null,
  templateId: "tavern-oak",
  layoutPreset: "FOUR_GRID",
  pageCount: 1,
  origin: "IMPORTED",
  authorName: null,
  effectiveAuthorName: "D20261201",
  defaultAuthorName: "D20261218",
  importedFromAuthor: "D20261201",
  createdAt: "2026-12-17T00:00:00Z",
  updatedAt: "2026-12-17T00:00:00Z",
  items: importedDishes.map((entry, index) => ({
    blockId: `block-${index}`,
    dishId: entry.dishId,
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
    title: entry.displayName,
    blurb: entry.description,
    priceLabel: "150G",
    effectiveSellPrice: 150,
    dish: entry,
  })),
};

async function install(page: Page, unlocked: Set<string>, state: { imported: boolean }) {
  await page.route("/session/bootstrap", (route) => route.fulfill({ status: 204, headers: { "X-PTS-CSRF": CSRF } }));
  await page.route("/session/status", (route) =>
    route.fulfill({ status: 200, headers: { "X-PTS-CSRF": CSRF }, body: "" }),
  );
  await page.route("/api/v1/health", (route) => json(route, { status: "ok", app: "PelicanTownSpecials", apiVersion: "v1" }));
  await installMenuTemplates(page);
  await page.route("/api/v1/assets/*", (route) => route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG }));
  await page.route("/api/v1/pixel-studio/sprites/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG }),
  );
  await page.route("/api/v1/cookbook", (route) => json(route, { items: [], nextCursor: null, total: 0 }));
  await page.route("/api/v1/fishing/shop", (route) =>
    json(route, { goldBalance: 0, totalGoldEarned: 0, goldSpent: 0, totalFishCaught: 0, caughtSpeciesIds: [], speciesCatchCounts: {}, items: [] }),
  );
  await page.route("/api/v1/menus", (route) =>
    json(route, {
      items: state.imported
        ? [
            {
              menuId: MENU_ID,
              menuSlug: importedMenu.menuSlug,
              title: importedMenu.title,
              subtitle: null,
              authorName: null,
              effectiveAuthorName: importedMenu.effectiveAuthorName,
              templateId: importedMenu.templateId,
              layoutPreset: importedMenu.layoutPreset,
              pageCount: 1,
              itemCount: 3,
              origin: "IMPORTED",
              icon16AssetIds: importedDishes.map((entry) => entry.icon16AssetId),
              updatedAt: importedMenu.updatedAt,
            },
          ]
        : [],
    }),
  );
  await page.route("/api/v1/menus/import-package", (route) => {
    state.imported = true;
    unlocked.add("first_import_menu");
    return json(route, importedMenu, 201);
  });
  await page.route("/api/v1/achievements", (route) => json(route, wall(unlocked)));
  await page.route("/api/v1/pixel-studio/manifest", (route) => json(route, manifest(unlocked)));
}

test.describe("Achievements and menu unboxing (Tech Pack T7C)", () => {
  test("import a friend's menu, watch it unbox, and follow the toast to the achievement wall", async ({ page }) => {
    // Fished before: an old unlock must not pop up on start.
    const unlocked = new Set(["first_fish_caught"]);
    const state = { imported: false };
    await install(page, unlocked, state);
    await page.setViewportSize({ width: 1360, height: 860 });

    await page.goto("/menus");
    await expect(page.getByRole("heading", { name: "菜单工坊" })).toBeVisible();
    const toasts = page.getByRole("status", { name: "成就提示" });
    await expect(toasts).toBeEmpty();

    await page.locator('input[type="file"]').setInputFiles({
      name: "friend.ptsmenu",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("PK-fake"),
    });

    const dialog = page.getByRole("dialog", { name: "好友的星九克菜单" });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/\/menus$/);
    await expect(dialog.getByRole("img", { name: "鹈鹕镇大厨揭开菜单卷轴的像素插画" })).toBeVisible();
    await expect(dialog).toContainText("来自 D20261201 的菜单已拆封 · 收入 3 道料理进收集品");
    await expect(dialog.locator(".import-unboxing__dish")).toHaveCount(3);
    await expect(dialog.getByText("+3 道菜已收入收集品")).toBeVisible();
    // Opening the modal never pops the "close" hint on its own.
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await dialog.getByRole("button", { name: "关闭" }).hover();
    await expect(page.getByRole("tooltip")).toContainText("关闭");
    await dialog.getByRole("button", { name: "打开这张菜单 →" }).hover();
    await expect(page.getByRole("tooltip")).toHaveCount(0);

    const toast = toasts.getByRole("button", { name: "查看成就「第一次导入菜单」" });
    await expect(toast).toBeVisible();
    await expect(toast).toContainText("🏆 成就解锁");
    await expect(toast).toContainText("✨ 解锁蓝图贴纸：远方来信火漆印");
    await expect(toasts.getByRole("button", { name: /栈桥初甩竿/ })).toHaveCount(0);
    // The toast slides in with an overshoot; measure where it settles, not
    // a frame from the middle of the bounce.
    await toast.evaluate((element) =>
      Promise.all(
        (element.closest(".achievement-toast") ?? element)
          .getAnimations({ subtree: true })
          .map((animation) => animation.finished),
      ),
    );
    const box = await toast.boundingBox();
    expect(box && box.x + box.width).toBeGreaterThan(1360 - 60);
    expect(box && box.y + box.height).toBeGreaterThan(860 - 120);

    await dialog.getByRole("button", { name: "关闭" }).click();
    await expect(dialog).toBeHidden();
    await toast.click();

    await expect(page).toHaveURL(/\/cookbook\?tab=achievements$/);
    await expect(page.getByRole("tab", { name: "成就与贴纸 (2/9)" })).toHaveAttribute("aria-selected", "true");
    const wallPanel = page.getByRole("region", { name: "成就勋章墙" });
    await expect(wallPanel.getByRole("listitem")).toHaveCount(9);
    const finale = wallPanel.getByRole("listitem").last();
    await expect(finale).toContainText("鹈鹕镇的致谢");
    await expect(finale).toContainText("基础成就 2/8 · 威利徽章 0/4");
    await expect(finale).toContainText("+1 次公共试用额度");
    await expect(finale).toHaveCSS("grid-column-start", "1");
    await expect(finale).toHaveCSS("grid-column-end", "-1");
    await expect(wallPanel.locator(".achievement-card.is-unlocked")).toHaveCount(2);
    await expect(wallPanel.getByRole("listitem", { name: "第一次导入菜单 · 已达成" })).toContainText("远方来信火漆印");
    const cabinet = page.getByRole("region", { name: "贴纸陈列柜" });
    await expect(cabinet.getByRole("listitem")).toHaveCount(10);
    await expect(cabinet.locator(".is-owned")).toHaveCount(1);
    await expect(page.getByTestId("stickers-count")).toContainText("1 / 10");
  });

  test("with reduced motion the unboxing shows the full shelf at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await install(page, new Set(), { imported: false });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/menus");
    await expect(page.getByRole("heading", { name: "菜单工坊" })).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({
      name: "friend.ptsmenu",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("PK-fake"),
    });

    const dishes = page.getByRole("dialog").locator(".import-unboxing__dish");
    await expect(dishes).toHaveCount(3);
    for (const index of [0, 1, 2]) {
      const dish = dishes.nth(index);
      await expect(dish).toHaveCSS("animation-name", "none");
      await expect(dish).toHaveCSS("opacity", "1");
    }
    await expect(page.locator(".achievement-toast")).toHaveCSS("animation-name", "none");
    // The whole modal fits in a 1280×800 window, actions included.
    const footer = await page.getByRole("button", { name: "去收集品看看" }).boundingBox();
    expect(footer && footer.y + footer.height).toBeLessThan(800);
  });
});

