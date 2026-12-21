import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Tech Pack T3B fake-flow E2E: the optional fishing corner while Ask Gus works.
 * Every API call is intercepted; generation completion is simulated by flipping
 * the polled progress snapshot, so no backend or model is involved.
 */

const CSRF = "e2e-csrf-token";
const stickersRoot = resolve(process.cwd(), "..", "resources", "pixel-studio", "stickers");

type Pond = {
  finished: boolean;
  /** Gus's round ends in an error instead of a dish. */
  failed?: boolean;
  catches: Array<Record<string, unknown>>;
};

function draft(finished: boolean, failed = false) {
  return {
    draftId: "ask-gus",
    mode: "ASK_GUS",
    baseTemplateVersion: null,
    status: failed ? "FAILED" : finished ? "REVIEWABLE" : "GENERATING",
    revision: finished ? 3 : 1,
    source: { originalImageAssetId: "asset-1", contextText: null, language: "zh-CN" },
    presentation: finished
      ? {
          displayName: "南瓜汤",
          internalName: "PumpkinSoup",
          categoryLabel: "汤类",
          description: "香甜的南瓜汤。",
          gusComment: null,
          tags: ["fall"],
        }
      : null,
    gameplay: null,
    visuals: null,
    provenance: {
      mode: "ASK_GUS",
      authorityByField: {},
      visionModel: "vision-model",
      textModel: null,
      imageModel: null,
      promptVersions: {},
      generationSource: "FRESH_GENERATION",
      canonicalDishSignature: null,
      cacheEligibility: true,
    },
    lastError: null,
    createdAt: "2026-08-04T00:00:00Z",
    updatedAt: "2026-08-04T00:00:00Z",
    archivedDishId: null,
  };
}

function progress(finished: boolean, failed = false) {
  const settled = finished || failed;
  return {
    draftId: "ask-gus",
    active: !settled,
    attempt: {
      attemptId: "a-1",
      draftId: "ask-gus",
      kind: "INITIAL",
      sourceRevision: 1,
      status: failed ? "FAILED" : finished ? "SUCCEEDED" : "RUNNING",
      currentStage: settled ? null : "DISH_ANALYSIS",
      totalStages: 8,
      stages: [
        {
          stage: "INPUT_VALIDATION",
          status: "SUCCEEDED",
          retryCount: 0,
          startedAt: "2026-08-04T00:00:00Z",
          finishedAt: "2026-08-04T00:00:01Z",
          error: null,
        },
      ],
      startedAt: "2026-08-04T00:00:00Z",
      finishedAt: settled ? "2026-08-04T00:00:09Z" : null,
      error: failed
        ? {
            code: "PTS_GEN_LOW_CONFIDENCE",
            message: "图片识别置信度过低，请换一张更清晰的照片。",
            retryable: false,
            requestId: "req-1",
          }
        : null,
    },
  };
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

async function installRoutes(page: Page, pond: Pond): Promise<void> {
  await page.route("/session/bootstrap", (route) =>
    route.fulfill({ status: 204, headers: { "X-PTS-CSRF": CSRF } }),
  );
  await page.route("/session/status", (route) =>
    route.fulfill({ status: 200, headers: { "X-PTS-CSRF": CSRF }, body: "" }),
  );
  await page.route("/api/v1/health", (route) =>
    json(route, { status: "ok", app: "PelicanTownSpecials", apiVersion: "v1" }),
  );
  await page.route("/api/v1/fishing/stats", (route) =>
    json(route, {
      schemaVersion: 1,
      totalFishCaught: 6 + pond.catches.length,
      totalGoldEarned: 410,
      bestCatchGold: 100,
      bestCatchSpeciesId: "largemouth-bass",
      caughtSpeciesIds: ["sunfish", "largemouth-bass"],
      unlockedStickerIds: [],
    }),
  );
  await page.route("/api/v1/fishing/catches", async (route) => {
    pond.catches.push(route.request().postDataJSON() as Record<string, unknown>);
    await json(route, {
      stats: {
        schemaVersion: 1,
        totalFishCaught: 6 + pond.catches.length,
        totalGoldEarned: 528,
        bestCatchGold: 118,
        bestCatchSpeciesId: "sunfish",
        caughtSpeciesIds: ["sunfish", "largemouth-bass"],
        unlockedStickerIds: [],
      },
      newlyUnlockedStickerIds: [],
    });
  });
  await page.route("/api/v1/drafts/ask-gus/generation", (route) => json(route, progress(pond.finished, pond.failed)));
  await page.route("/api/v1/drafts/ask-gus", (route) => json(route, draft(pond.finished, pond.failed)));
  await page.route("/api/v1/assets/**", (route) => route.fulfill({ status: 404 }));
}

/**
 * A scripted Math.random makes the cast deterministic (Tech Pack T4B tuning):
 * a Sunfish bites after 2.2 s and swims up to 0.80; holding the mouse parks
 * the green bar at the top over it, landing it after ~6 s for 30 G.
 */
async function pinRandom(page: Page) {
  // Installed right before the cast: other code draws from Math.random while
  // the page loads, which would shift the script.
  await page.evaluate(() => {
    const script = [0, 0, 0.5, 1];
    let index = 0;
    Math.random = () => (index < script.length ? script[index++] : 0.99);
  });
}

test.describe("Ask Gus fishing corner", () => {
  test("a dish served mid-reel waits for the cast, then Gus hands over with the haul", async ({ page }) => {
    const pond: Pond = { finished: false, catches: [] };
    const brokenImages: string[] = [];
    page.on("response", (response) => {
      // The dish photo comes from the (mocked) asset API; only the bundled
      // fishing sprites must never 404.
      const isApiAsset = new URL(response.url()).pathname.startsWith("/api/");
      if (response.request().resourceType() === "image" && response.status() >= 400 && !isApiAsset) {
        brokenImages.push(response.url());
      }
    });
    await installRoutes(page, pond);

    await page.goto("/drafts/ask-gus");
    const corner = page.getByRole("region", { name: "河边钓一竿" });
    await expect(corner).toBeVisible();
    // Only this round's haul is shown while waiting (T4C).
    await expect(corner.getByText("本轮钓获 0 条 · 本轮赚取 0G")).toBeVisible();
    await expect(corner.getByText(/累计 6 条/)).toHaveCount(0);
    const river = corner.locator("img.fishing-river");
    await expect(river).toBeVisible();
    expect(await river.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(320);

    await pinRandom(page);
    await corner.getByRole("button", { name: "🎣 甩竿钓鱼打发时间" }).click();
    const stage = corner.getByRole("button", { name: /像素钓鱼/ });
    await expect(stage).toHaveAttribute("data-phase", "BITE_WINDOW", { timeout: 8_000 });
    await expect(corner.getByText("咬钩了！快点一下或按空格！")).toBeVisible();
    // Hook on the bite and keep holding the button to lift the bar.
    await stage.hover();
    await page.mouse.down();
    await expect(stage).toHaveAttribute("data-phase", "REELING");

    // Gus finishes while the fish is still on the line.
    pond.finished = true;
    const hub = page.getByTestId("gus-waiting-hub");
    await expect(hub.getByRole("status")).toContainText("格斯已经鉴定好啦！");
    await expect(hub.getByRole("button", { name: "结束钓鱼，立刻查看" })).toBeVisible();
    await expect(stage).toHaveAttribute("data-phase", "REELING");
    await expect(page.getByRole("heading", { name: "南瓜汤" })).toBeVisible();

    const dialog = page.getByRole("dialog", { name: "🎉 格斯鉴定好啦" });
    await expect(dialog).toBeVisible({ timeout: 12_000 });
    await page.mouse.up();
    await expect(dialog).toContainText("格斯刚刚在你钓鱼的过程中已经鉴定好了，一起来看看吧~");
    await expect(dialog).toContainText("本次钓到 1 条鱼");
    await expect(dialog).toContainText("30G 已存入威利的钱包");
    await expect(dialog).toContainText("威利的商店");
    await expect(dialog).toContainText("最佳渔获：太阳鱼（30G）");
    expect(pond.catches).toEqual([{ speciesId: "sunfish", goldEarned: 30, perfect: false }]);

    await dialog.getByRole("button", { name: "一起来看看吧 →" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(corner).toHaveCount(0);
    expect(brokenImages).toEqual([]);
  });

  test("a failed round can be looked at mid-cast, with no popup on the way", async ({ page }) => {
    const pond: Pond = { finished: false, catches: [] };
    await installRoutes(page, pond);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/drafts/ask-gus");
    const hub = page.getByTestId("gus-waiting-hub");
    await hub.getByRole("button", { name: "🎣 甩竿钓鱼打发时间" }).click();
    await expect(hub.getByRole("button", { name: "结束钓鱼", exact: true })).toBeVisible();

    pond.failed = true;
    await expect(hub.getByRole("status")).toContainText("格斯鉴定遇到了一点问题", { timeout: 8_000 });
    await expect(hub.getByRole("button", { name: "结束钓鱼，查看详情" })).toBeVisible();
    await hub.getByRole("button", { name: "结束钓鱼并查看原因" }).click();

    await expect(hub).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("图片识别置信度过低，请换一张更清晰的照片。")).toBeInViewport();
    expect(pond.catches).toEqual([]);
  });

  test("the waiting hub fills its width beside Gus's progress and stacks on narrow windows", async ({ page }) => {
    const pond: Pond = { finished: false, catches: [] };
    await installRoutes(page, pond);
    for (const [width, columns] of [[1440, 2], [1280, 2], [901, 2], [900, 1], [390, 1], [320, 1]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/drafts/ask-gus");
      const progress = page.getByRole("region", { name: "生成进度" });
      await expect(progress).toHaveCount(1);
      const layout = await page.getByTestId("gus-waiting-hub").evaluate((hub) => {
        const box = (selector: string) => hub.querySelector(selector)!.getBoundingClientRect();
        return {
          columns: getComputedStyle(hub).gridTemplateColumns.split(" ").length,
          gap: box(".fishing-corner").width - box(".fishing-river").width,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(layout.columns, `${width}px columns`).toBe(columns);
      // The river spans its whole column: no dead space beside it.
      expect(Math.abs(layout.gap), `${width}px river`).toBeLessThan(1);
      expect(layout.overflow, `${width}px overflow`).toBeLessThanOrEqual(0);
    }
  });

  test("a dish scrolled into view stays clear of the sticky title bar", async ({ page }) => {
    await installRoutes(page, { finished: true, catches: [] });
    await page.goto("/drafts/ask-gus");
    await expect(page.getByRole("heading", { name: "南瓜汤" })).toBeVisible();
    // Room to scroll, as a tall photo gives a real dish.
    await page.addStyleTag({ content: ".app-shell { padding-bottom: 1200px !important; }" });

    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      const gap = await page.locator(".gus-layout").evaluate((layout) => {
        layout.scrollIntoView({ block: "start" });
        const bar = document.querySelector(".app-titlebar")!.getBoundingClientRect();
        return layout.getBoundingClientRect().top - bar.bottom;
      });
      expect(gap, `${width}px window`).toBeGreaterThanOrEqual(4);
      expect(gap, `${width}px window`).toBeLessThanOrEqual(24);
    }
  });

  test("players who never fished go straight to the dish with no popup", async ({ page }) => {
    const pond: Pond = { finished: false, catches: [] };
    await installRoutes(page, pond);

    await page.goto("/drafts/ask-gus");
    const corner = page.getByRole("region", { name: "河边钓一竿" });
    await expect(corner).toBeVisible();

    pond.finished = true;
    await expect(page.getByRole("heading", { name: "南瓜汤" })).toBeVisible({ timeout: 8_000 });
    await expect(corner).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("the cookbook codex lists the catch and Willy trades gold for a badge", async ({ page }) => {
    let balance = 520;
    const owned = new Set<string>();
    const badges = [
      ["reward-golden-star", "垂钓金星奖章", 150],
      ["reward-pearl-glaze", "珠光糖珠点缀", 350],
      ["reward-iridium-sparkle", "铱星紫晶星辉", 600],
      ["reward-legend-crown", "传说主厨金冠", 1200],
    ] as const;
    const shop = () => ({
      goldBalance: balance,
      totalGoldEarned: 520,
      goldSpent: 520 - balance,
      totalFishCaught: 4,
      caughtSpeciesIds: ["sunfish", "largemouth-bass"],
      speciesCatchCounts: { sunfish: 3, "largemouth-bass": 1 },
      items: badges.map(([stickerId, labelZh, priceGold]) => ({
        stickerId,
        labelZh,
        labelEn: stickerId,
        descriptionZh: `${labelZh}，装点你的料理。`,
        descriptionEn: "A dish badge.",
        spriteUrl: `/api/v1/pixel-studio/sprites/stickers/${stickerId}`,
        priceGold,
        owned: owned.has(stickerId),
        canAfford: !owned.has(stickerId) && balance >= priceGold,
      })),
    });
    await installRoutes(page, { finished: false, catches: [] });
    await page.route("/api/v1/cookbook", (route) => json(route, { items: [], nextCursor: null, total: 0 }));
    await page.route("/api/v1/fishing/shop", (route) => json(route, shop()));
    await page.route("/api/v1/fishing/shop/purchase", (route) => {
      const { stickerId } = route.request().postDataJSON() as { stickerId: string };
      const price = badges.find(([id]) => id === stickerId)?.[2] ?? 0;
      balance -= price;
      owned.add(stickerId);
      return json(route, { purchasedStickerId: stickerId, shop: shop(), stats: { schemaVersion: 2 } });
    });
    await page.route("/api/v1/pixel-studio/sprites/stickers/*", (route) =>
      route.fulfill({ status: 200, contentType: "image/png", body: readFileSync(resolve(stickersRoot, `${route.request().url().split("/").pop()}.png`)) }),
    );

    await page.goto("/cookbook?tab=fishing");
    await expect(page.getByRole("tab", { name: "鱼获图鉴 (2/8)" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("listitem", { name: "太阳鱼" })).toContainText("×3 · 30G");
    await expect(page.getByRole("listitem", { name: "未钓获的鱼" })).toHaveCount(6);

    const unknown = page.getByRole("listitem", { name: "未钓获的鱼" }).first();
    await expect(unknown).toHaveText("???");
    await unknown.locator("img").hover();
    await expect(page.getByRole("tooltip")).toContainText("钓鱼小憩");
    await page.getByRole("button", { name: "威利的商店 · 520G" }).click();
    const willy = page.getByRole("dialog", { name: "威利的商店" });
    await expect(willy.getByTestId("willy-balance")).toHaveText("520G");
    const portrait = willy.getByRole("img", { name: "渔具铺老板威利" });
    expect(await portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(64);
    await willy.getByRole("button", { name: "用 350G 兑换「珠光糖珠点缀」" }).click();
    await expect(willy.getByText("「珠光糖珠点缀」到手啦！现在就能在料理蓝图的贴纸栏里使用。")).toBeVisible();
    await expect(willy.getByTestId("willy-balance")).toHaveText("170G");
    await expect(willy.getByRole("button", { name: "用 600G 兑换「铱星紫晶星辉」" })).toBeDisabled();
    await expect(willy.getByText("还差 430G")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "我的料理徽章" })).toContainText("珠光糖珠点缀");
  });
});

test.describe("Fishing Break lounge (Tech Pack T6A2)", () => {
  async function installLounge(page: Page, pond: Pond) {
    await installRoutes(page, pond);
    await page.route("/api/v1/fishing/shop", (route) =>
      json(route, {
        goldBalance: 410 + pond.catches.length * 30,
        totalGoldEarned: 410,
        goldSpent: 0,
        totalFishCaught: 6 + pond.catches.length,
        caughtSpeciesIds: ["sunfish", "largemouth-bass"],
        speciesCatchCounts: { sunfish: 5, "largemouth-bass": 1 },
        items: [],
      }),
    );
  }

  for (const [width, height] of [
    [1360, 860],
    [1024, 680],
  ] as const) {
    test(`fits one ${width}x${height} window with no horizontal overflow`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height });
      await installLounge(page, { finished: false, catches: [] });
      await page.goto("/fishing");

      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText("钓鱼小憩");
      await expect(page.getByRole("link", { name: "钓鱼小憩" })).toHaveAttribute("aria-current", "page");
      const stage = page.getByRole("button", { name: /像素河面/ });
      await expect(stage).toHaveAttribute("data-phase", "IDLE");
      await expect(page.getByTestId("fishing-wallet")).toHaveText("410G");
      await expect(page.locator(".fishing-mini-codex__cell")).toHaveCount(8);

      const layout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        dockBottom: document.querySelector(".fishing-lounge__dock")?.getBoundingClientRect().bottom ?? 0,
        canvasWidth: document.querySelector(".fishing-stage--hero canvas")?.getBoundingClientRect().width ?? 0,
      }));
      expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
      // Whole-pixel scale of the 368px river.
      expect(layout.canvasWidth % 368).toBe(0);
      if (width === 1360) {
        expect(layout.canvasWidth).toBe(1104);
        expect(layout.dockBottom).toBeLessThanOrEqual(height);
      }
      await page.screenshot({ path: testInfo.outputPath(`fishing-break-${width}.png`) });
    });
  }

  test("a catch on the jetty fills the basket and the shared ledger", async ({ page }, testInfo) => {
    const pond: Pond = { finished: false, catches: [] };
    await installLounge(page, pond);
    await page.goto("/fishing");
    const stage = page.getByRole("button", { name: /像素河面/ });
    await expect(stage).toHaveAttribute("data-phase", "IDLE");

    await pinRandom(page);
    await page.getByRole("button", { name: "🎣 甩竿" }).click();
    await expect(stage).toHaveAttribute("data-phase", "BITE_WINDOW", { timeout: 8_000 });
    await stage.hover();
    await page.mouse.down();
    await expect(stage).toHaveAttribute("data-phase", "CAUGHT", { timeout: 12_000 });
    await page.mouse.up();

    await expect(page.getByTestId("fishing-result")).toContainText("太阳鱼");
    await expect(page.getByTestId("fishing-basket")).toContainText("+30G");
    await expect(page.getByTestId("fishing-basket-stat")).toHaveText("本轮 1 条 · +30G");
    await expect(page.getByTestId("fishing-wallet")).toHaveText("440G");
    expect(pond.catches).toEqual([{ speciesId: "sunfish", goldEarned: 30, perfect: false }]);
    await expect(page.getByRole("button", { name: "🎣 再甩一竿" })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("fishing-break-caught.png") });
  });
});
