import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Tech Pack T5B fake-flow E2E: a 0-Token sample dish opens a reviewable
 * Ask Gus draft without uploading a photo. All API calls are intercepted;
 * the sample photo is the real Art Pack A4 file.
 */

const CSRF = "e2e-csrf-token";
const samplesRoot = resolve(process.cwd(), "..", "resources", "onboarding", "precached-dishes");

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

const draft = {
  draftId: "sample-draft",
  mode: "ASK_GUS",
  baseTemplateVersion: null,
  status: "REVIEWABLE",
  revision: 1,
  source: { originalImageAssetId: "asset-photo", contextText: null, language: "zh-CN" },
  analysis: null,
  presentation: {
    displayName: "蓝色夏威夷鸡尾酒",
    internalName: "BlueHawaiiCocktail",
    categoryLabel: "饮品",
    description: "清爽的蓝色鸡尾酒。",
    gusComment: "夏天就该来一杯。",
    tags: ["summer"],
  },
  gameplay: {
    ingredients: [
      { itemId: "24", displayName: "Parsnip", quantity: 1, mappingReason: "sample", catalogVersion: "stardew-1.6.15-v1" },
    ],
    recovery: { edibility: 20, energyRestore: 50, healthRestore: 22, calculationVersion: "stardew-1.6" },
    sellPrice: 245,
    isDrink: true,
    recipeUnlock: "DEFAULT",
    buff: null,
  },
  visuals: {
    visualBrief: "sample",
    generatedArtAssetId: null,
    previewAssetId: null,
    iconSourceAssetId: "asset-icon",
    icon16AssetId: "asset-icon",
    sourceRevision: 1,
    promptVersion: "onboarding-sample-v1",
  },
  provenance: {
    mode: "ASK_GUS",
    authorityByField: {},
    visionModel: null,
    textModel: null,
    imageModel: null,
    promptVersions: {},
    generationSource: "CACHE_REUSED",
    canonicalDishSignature: null,
    cacheEligibility: false,
  },
  lastError: null,
  createdAt: "2026-12-04T00:00:00Z",
  updatedAt: "2026-12-04T00:00:00Z",
  archivedDishId: null,
};

async function install(page: Page, calls: Array<Record<string, unknown>>) {
  await page.route("/session/bootstrap", (route) => route.fulfill({ status: 204, headers: { "X-PTS-CSRF": CSRF } }));
  await page.route("/session/status", (route) =>
    route.fulfill({ status: 200, headers: { "X-PTS-CSRF": CSRF }, body: "" }),
  );
  await page.route("/api/v1/health", (route) => json(route, { status: "ok", app: "PelicanTownSpecials", apiVersion: "v1" }));
  await page.route("/api/v1/onboarding/precached-samples?*", (route) =>
    json(route, {
      items: ["sample_blueberry_tiramisu", "sample_blue_hawaii", "sample_burrata_salad"].map((sampleId) => ({
        sampleId,
        displayName: sampleId === "sample_blue_hawaii" ? "蓝色夏威夷鸡尾酒" : sampleId,
        categoryLabel: "示范",
        description: "sample",
        hasPreview: true,
        photoUrl: `/api/v1/onboarding/precached-samples/${sampleId}/photo`,
      })),
    }),
  );
  await page.route("/api/v1/onboarding/precached-samples/*/photo", (route) => {
    const sampleId = new URL(route.request().url()).pathname.split("/").at(-2) ?? "";
    return route.fulfill({
      status: 200,
      contentType: "image/png",
      body: readFileSync(resolve(samplesRoot, sampleId, "photo.png")),
    });
  });
  await page.route("/api/v1/onboarding/precached-samples/*/create-draft", (route) => {
    calls.push(route.request().postDataJSON() as Record<string, unknown>);
    return json(route, draft, 201);
  });
  await page.route("/api/v1/drafts/sample-draft", (route) => json(route, draft));
  await page.route("/api/v1/drafts/sample-draft/generation", (route) =>
    json(route, { draftId: "sample-draft", active: false, attempt: null }),
  );
  await page.route("/api/v1/assets/*", (route) => route.fulfill({ status: 404 }));
}

test("a free sample dish opens Gus's review without a photo upload or trial use", async ({ page }) => {
  const calls: Array<Record<string, unknown>> = [];
  await install(page, calls);

  await page.goto("/create");
  const strip = page.getByRole("region", { name: /试尝今日例菜/ });
  await expect(strip).toBeVisible();
  await expect(strip.getByText("0 Token", { exact: true })).toBeVisible();
  await expect(strip.getByText(/不用上传照片/)).toHaveCount(0);
  const sampleButton = strip.getByRole("button", { name: "体验 Gus 鉴定「蓝色夏威夷鸡尾酒」" });
  await expect(sampleButton.locator("img")).toHaveJSProperty("complete", true);

  await sampleButton.click();
  await expect(page.getByText("⚡ 命中官方体验样菜（0 Token）")).toBeVisible();
  await expect(page).toHaveURL(/\/drafts\/sample-draft$/);
  await expect(page.getByRole("heading", { name: "蓝色夏威夷鸡尾酒" })).toBeVisible();
  await expect(page.getByText("⚡ 官方体验样菜 · 0 Token，不占试用次数")).toBeVisible();
  await expect(page.getByRole("button", { name: "接受并加入收集品" })).toBeVisible();
  expect(calls).toEqual([{ language: "zh-CN", generatePreview: false }]);
});
