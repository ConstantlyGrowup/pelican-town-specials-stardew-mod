import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Tech Pack T3B fake-flow E2E: the optional fishing corner while Ask Gus works.
 * Every API call is intercepted; generation completion is simulated by flipping
 * the polled progress snapshot, so no backend or model is involved.
 */

const CSRF = "e2e-csrf-token";

type Pond = {
  finished: boolean;
  catches: Array<Record<string, unknown>>;
};

function draft(finished: boolean) {
  return {
    draftId: "ask-gus",
    mode: "ASK_GUS",
    baseTemplateVersion: null,
    status: finished ? "REVIEWABLE" : "GENERATING",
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

function progress(finished: boolean) {
  return {
    draftId: "ask-gus",
    active: !finished,
    attempt: {
      attemptId: "a-1",
      draftId: "ask-gus",
      kind: "INITIAL",
      sourceRevision: 1,
      status: finished ? "SUCCEEDED" : "RUNNING",
      currentStage: finished ? null : "DISH_ANALYSIS",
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
      finishedAt: finished ? "2026-08-04T00:00:09Z" : null,
      error: null,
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
  await page.route("/api/v1/drafts/ask-gus/generation", (route) => json(route, progress(pond.finished)));
  await page.route("/api/v1/drafts/ask-gus", (route) => json(route, draft(pond.finished)));
  await page.route("/api/v1/assets/**", (route) => route.fulfill({ status: 404 }));
}

/**
 * A scripted Math.random makes the cast deterministic (Tech Pack T4B tuning):
 * a Sunfish bites after 2.2 s and swims up to 0.80; holding the mouse parks
 * the green bar at the top over it, landing it after ~6.3 s for 30 G.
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
  test("a dish served mid-reel waits for the cast, then celebrates the haul", async ({ page }) => {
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
    await expect(corner.getByText("累计 6 条 · 410G")).toBeVisible();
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
    await expect(corner.getByRole("status")).toContainText("Gus 的新菜出锅啦");
    await expect(stage).toHaveAttribute("data-phase", "REELING");
    await expect(page.getByRole("heading", { name: "南瓜汤" })).toBeVisible();

    const dialog = page.getByRole("dialog", { name: "🎉 新菜出锅 & 垂钓大丰收！" });
    await expect(dialog).toBeVisible({ timeout: 12_000 });
    await page.mouse.up();
    await expect(dialog).toContainText("本次钓到 1 条鱼");
    await expect(dialog).toContainText("共赚 30G");
    await expect(dialog).toContainText("最佳渔获：太阳鱼（30G）");
    expect(pond.catches).toEqual([{ speciesId: "sunfish", goldEarned: 30, perfect: false }]);

    await dialog.getByRole("button", { name: "去看新菜" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(corner).toHaveCount(0);
    expect(brokenImages).toEqual([]);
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
});
