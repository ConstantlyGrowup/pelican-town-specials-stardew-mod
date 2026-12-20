import { installStardewRoutes } from "./support/stardew";
import { installMenuTemplates } from "./support/menu-templates";
import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Fake-flow full-journey E2E (Task 19 Step 6).
 *
 * Covers: 设置 → 上传 → Ask Gus → 完整重生成 → 接受 → Cookbook → 第二个
 * Blueprint → 接受 → 多选 → Menu Studio → 下载 ZIP → Bring It In-Game.
 *
 * Every API call is intercepted with page.route; no backend process and no
 * model call is involved. Asserts:
 *   - Ask Gus offers only full regeneration (no partial redo controls).
 *   - Cookbook never reveals a dish's source mode (ASK_GUS / BLUEPRINT).
 */

const CSRF = "e2e-csrf-token";
const PACK_SLUG = "FamilyMenu";
const ZIP_FILENAME = `[CP] Pelican Town Specials - ${PACK_SLUG}.zip`;
const PACK_ROOT = `[CP] Pelican Town Specials - ${PACK_SLUG}`;

type Draft = Record<string, unknown>;
type Dish = Record<string, unknown>;
type ExportRecord = Record<string, unknown>;

const source = { originalImageAssetId: "asset-1", contextText: null, language: "zh-CN" };

const PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

function askGusDraft(overrides: Record<string, unknown> = {}): Draft {
  return {
    draftId: "ask-gus",
    mode: "ASK_GUS",
    baseTemplateVersion: null,
    status: "REVIEWABLE",
    revision: 3,
    source,
    presentation: {
      displayName: "南瓜汤",
      internalName: "PumpkinSoup",
      categoryLabel: "汤类",
      description: "香甜的南瓜汤。",
      gusComment: null,
      tags: ["fall"],
    },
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
      recovery: {
        edibility: 20,
        energyRestore: 50,
        healthRestore: 22,
        calculationVersion: "stardew-1.6",
      },
      sellPrice: 35,
      isDrink: false,
      recipeUnlock: "DEFAULT",
      buff: null,
    },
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
    createdAt: "2026-08-06T00:00:00Z",
    updatedAt: "2026-08-06T00:00:00Z",
    archivedDishId: null,
    ...overrides,
  };
}

function blueprintDraft(overrides: Record<string, unknown> = {}): Draft {
  return {
    draftId: "blueprint",
    mode: "BLUEPRINT",
    baseTemplateVersion: "blueprint-v1",
    status: "STALE_PREVIEW",
    revision: 2,
    source,
    presentation: {
      displayName: "南瓜浓汤",
      internalName: "PumpkinSoup2",
      categoryLabel: "汤类",
      description: "更浓郁的南瓜汤。",
      gusComment: null,
      tags: ["fall"],
    },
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
      recovery: {
        edibility: 25,
        energyRestore: 60,
        healthRestore: 27,
        calculationVersion: "stardew-1.6",
      },
      sellPrice: 40,
      isDrink: false,
      recipeUnlock: "DEFAULT",
      buff: null,
    },
    visuals: null,
    provenance: {
      mode: "BLUEPRINT",
      authorityByField: {},
      visionModel: null,
      textModel: null,
      imageModel: null,
      promptVersions: {},
      generationSource: "USER_AUTHORED",
      canonicalDishSignature: null,
      cacheEligibility: false,
    },
    lastError: null,
    createdAt: "2026-08-06T00:00:00Z",
    updatedAt: "2026-08-06T00:00:00Z",
    archivedDishId: null,
    ...overrides,
  };
}

function dishView(overrides: Record<string, unknown> = {}): Dish {
  return {
    dishId: "dish-1",
    displayName: "南瓜汤",
    internalName: "PumpkinSoup",
    categoryLabel: "汤类",
    description: "香甜的南瓜汤。",
    tags: ["fall"],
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
      recovery: {
        edibility: 20,
        energyRestore: 50,
        healthRestore: 22,
        calculationVersion: "stardew-1.6",
      },
      sellPrice: 35,
      isDrink: false,
      recipeUnlock: "DEFAULT",
    },
    visuals: {
      generatedArtAssetId: null,
      previewAssetId: null,
      iconSourceAssetId: null,
      icon16AssetId: null,
      sourceRevision: 1,
      promptVersion: "visual-v1",
    },
    ...overrides,
  };
}

const exportRecord: ExportRecord = {
  exportId: "export-1",
  spec: {
    dishIds: ["dish-1", "dish-2"],
    packDisplayName: "家庭菜单",
    packSlug: PACK_SLUG,
    version: "1.0.0",
    description: "一份装满鹈鹕镇风味的菜单。",
    language: "zh-CN",
  },
  authorName: "D20260806",
  uniqueId: `D20260806.PelicanTownSpecials.${PACK_SLUG}`,
  status: "SUCCEEDED",
  dishContentHashes: { "dish-1": "a".repeat(64), "dish-2": "b".repeat(64) },
  compilerVersion: "task16-export-compiler-v1",
  gameVersion: "1.6.15",
  contentPatcherFormat: "2.9.0",
  validation: {
    valid: true,
    issues: [],
    validatedAt: "2026-08-06T00:00:00Z",
    validatorVersion: "task16-export-validator-v1",
  },
  artifactAssetId: "00000000-0000-4000-8000-000000000004",
  createdAt: "2026-08-06T00:00:00Z",
  finishedAt: "2026-08-06T00:00:01Z",
  error: null,
};

const settingsView = {
  providerKind: "OPENAI_COMPATIBLE",
  chatBaseUrl: "https://yibuapi.com/v1",
  imageBaseUrl: "https://images.example.test/v1",
  visionModel: "vision-model",
  textModel: "text-model",
  imageModel: "image-model",
  chatTimeoutSeconds: 120,
  imageTimeoutSeconds: 300,
  maxAutomaticRetries: 2,
  chatApiKeyConfigured: false,
  chatApiKeySource: "NONE",
  imageApiKeyConfigured: false,
  imageApiKeySource: "NONE",
};

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries: Record<string, Buffer>): Buffer {
  const chunks: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const names = Object.keys(entries).sort();

  for (const name of names) {
    const data = entries[name];
    const nameBuf = Buffer.from(name, "utf-8");
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, data);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0, 8);
    cen.writeUInt16LE(0, 10);
    cen.writeUInt16LE(0, 12);
    cen.writeUInt16LE(0, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt16LE(0, 30);
    cen.writeUInt16LE(0, 32);
    cen.writeUInt16LE(0, 34);
    cen.writeUInt16LE(0, 36);
    cen.writeUInt32LE(0, 38);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);

    offset += 30 + nameBuf.length + data.length;
  }

  const centralSize = central.reduce((acc, buffer) => acc + buffer.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...chunks, ...central, eocd]);
}

type JourneyState = {
  drafts: Record<string, Draft>;
  dishes: Record<string, Dish>;
  generateCount: Record<string, number>;
  assetSeq: number;
  generationProgress?: Record<string, unknown>;
  localVisualsCount?: number;
  menuDishIds?: string[];
  createdSources?: Array<Record<string, unknown> | undefined>;
};

function nextAskGusDraft(current: Draft | undefined, count: number, generatePreview: boolean): Draft {
  const revision = (current?.revision as number | undefined) ?? 1;
  const nextRevision = count <= 1 ? Math.max(2, revision) : revision + 1;
  return askGusDraft({
    status: "REVIEWABLE",
    revision: nextRevision,
    source: current?.source ?? source,
    presentation: {
      ...(askGusDraft().presentation as Record<string, unknown>),
      displayName: count <= 1 ? "南瓜汤" : "南瓜奶油汤",
    },
    visuals: {
      previewAssetId: generatePreview ? "gus-preview" : null,
      icon16AssetId: "gus-icon",
      sourceRevision: nextRevision,
    },
  });
}

function nextBlueprintDraft(current: Draft | undefined, generatePreview = false): Draft {
  const revision = (current?.revision as number | undefined) ?? 2;
  return blueprintDraft({
    status: "REVIEWABLE",
    revision: Math.max(3, revision),
    source: current?.source ?? source,
    visuals: {
      previewAssetId: generatePreview ? "blueprint-preview" : null,
      icon16AssetId: "blueprint-icon",
      sourceRevision: Math.max(3, revision),
    },
  });
}

async function installApiRoutes(page: Page, state: JourneyState): Promise<void> {
  await installStardewRoutes(page);
  await page.route("/session/bootstrap", (route: Route) => {
    void route.fulfill({ status: 204, headers: { "X-PTS-CSRF": CSRF } });
  });
  await page.route("/session/status", (route: Route) => {
    void route.fulfill({ status: 200, headers: { "X-PTS-CSRF": CSRF }, body: "" });
  });
  await page.route("/app/heartbeat", (route: Route) => {
    void route.fulfill({ status: 204 });
  });
  await page.route("/api/v1/health", (route: Route) => {
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ status: "ok", app: "PelicanTownSpecials", apiVersion: "v1" }),
    });
  });

  await page.route("/api/v1/settings/provider", (route: Route) => {
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(settingsView),
    });
  });
  await page.route("/api/v1/settings/provider/keys/*", (route: Route) => {
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ apiKeyConfigured: true, apiKeySource: "ENVIRONMENT" }),
    });
  });
  await page.route("/api/v1/settings/provider/trial", (route: Route) => {
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        available: true,
        enabled: false,
        claimedAttempts: 0,
        limit: 2,
        remaining: 2,
      }),
    });
  });

  await page.route("/api/v1/onboarding/precached-samples*", (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await page.route("/api/v1/assets/images", (route: Route) => {
    state.assetSeq += 1;
    void route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        assetId: `asset-${state.assetSeq}`,
        kind: "ORIGINAL_IMAGE",
        mediaType: "image/png",
        sha256: "a".repeat(64),
        byteSize: 1234,
        createdAt: "2026-08-06T00:00:00Z",
        width: 8,
        height: 8,
        sourceRevision: 1,
        attemptId: null,
      }),
    });
  });

  await page.route("/api/v1/drafts", (route: Route) => {
    if (route.request().method() !== "POST") {
      void route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], nextCursor: null, total: 0 }) });
      return;
    }
    const body = route.request().postDataJSON() as {
      mode?: string;
      source?: { originalImageAssetId?: string | null };
    };
    state.createdSources = [...(state.createdSources ?? []), body.source];
    const isBlueprint = body.mode === "BLUEPRINT";
    const draftId = isBlueprint ? "blueprint" : "ask-gus";
    // T4D: a blueprint may be created without a photo (explicit null).
    const assetId =
      isBlueprint && body.source?.originalImageAssetId === null
        ? null
        : (body.source?.originalImageAssetId ?? "asset-1");
    const draft = isBlueprint
      ? blueprintDraft({ source: { ...source, originalImageAssetId: assetId } })
      : askGusDraft({
          status: "DRAFT",
          revision: 1,
          presentation: null,
          gameplay: null,
          source: { ...source, originalImageAssetId: assetId },
        });
    state.drafts[draftId] = draft;
    void route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(draft),
    });
  });

  await page.route("/api/v1/assets/*", (route: Route) => {
    if (route.request().method() === "GET") {
      void route.fulfill({ status: 200, contentType: "image/png", body: PNG_BYTES });
    } else {
      void route.fallback();
    }
  });

  await page.route("/api/v1/drafts/**", (route: Route) => {
    const url = new URL(route.request().url());
    const segments = url.pathname.split("/");
    const draftId = segments[4];
    const action = segments[5];
    const method = route.request().method();

    if (method === "GET") {
      if (action === "generation") {
        // Task 19.5: read-only progress snapshot; idle unless overridden.
        const progress = state.generationProgress?.[draftId] ?? {
          draftId,
          active: false,
          attempt: null,
        };
        void route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(progress) });
        return;
      }
      const draft = state.drafts[draftId];
      if (!draft) {
        void route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "PTS_DRAFT_NOT_FOUND", message: "草稿不存在" } }) });
        return;
      }
      void route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(draft) });
      return;
    }

    if (method === "PATCH") {
      const draft = state.drafts[draftId];
      void route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(draft) });
      return;
    }

    if (method === "POST") {
      if (action === "blueprint" && segments[6] === "local-visuals") {
        // Saving a pixel icon uses neither a generation slot nor a stream.
        state.localVisualsCount = (state.localVisualsCount ?? 0) + 1;
        const updated = nextBlueprintDraft(state.drafts[draftId]);
        state.drafts[draftId] = updated;
        void route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(updated) });
        return;
      }
      if (action === "generate") {
        const request = route.request().postDataJSON() as { generatePreview?: boolean } | null;
        const count = (state.generateCount[draftId] ?? 0) + 1;
        state.generateCount[draftId] = count;
        const current = state.drafts[draftId];
        const updated =
          draftId === "ask-gus"
            ? nextAskGusDraft(current, count, request?.generatePreview === true)
            : nextBlueprintDraft(current, true);
        state.drafts[draftId] = updated;
        const revision = updated.revision as number;
        void route.fulfill({
          status: 200,
          contentType: "application/x-ndjson",
          body:
            '{"type":"attempt.started","attemptId":"a-1"}\n' +
            '{"type":"stage.started","stage":"DISH_ANALYSIS","ordinal":2,"total":9}\n' +
            `{"type":"attempt.succeeded","attemptId":"a-1","draftRevision":${revision},"draft":{}}\n`,
        });
        return;
      }
      if (action === "cancel") {
        void route.fulfill({ status: 202 });
        return;
      }
      if (action === "archive") {
        const dishId = draftId === "ask-gus" ? "dish-1" : "dish-2";
        const current = state.drafts[draftId];
        const visuals = current.visuals as { previewAssetId: string | null; icon16AssetId: string };
        const dish = dishView({
          dishId,
          displayName: draftId === "ask-gus" ? "南瓜汤" : "南瓜浓汤",
          internalName: draftId === "ask-gus" ? "PumpkinSoup" : "PumpkinSoup2",
          originalImageAssetId: (current.source as typeof source).originalImageAssetId,
          previewAssetId: visuals.previewAssetId,
          icon16AssetId: visuals.icon16AssetId,
          visuals,
        });
        state.dishes[dishId] = dish;
        void route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify(dish),
        });
        return;
      }
      if (action === "convert-to-blueprint") {
        const blueprint = blueprintDraft();
        state.drafts["blueprint"] = blueprint;
        void route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify(blueprint),
        });
        return;
      }
      if (action === "discard") {
        void route.fulfill({ status: 204 });
        return;
      }
    }
    void route.fulfill({ status: 404 });
  });

  await page.route("/api/v1/pixel-studio/manifest", (route: Route) => {
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        schemaVersion: 1,
        canvasSize: 16,
        recommendedPalette: ["#3B2313", "#56883B"],
        categories: [],
        unlockedStickers: [],
      }),
    });
  });

  await page.route("/api/v1/fishing/shop", (route) =>
    route.fulfill({ json: { goldBalance: 0, caughtSpeciesIds: [], speciesCatchCounts: {}, items: [] } }),
  );
  await page.route("/api/v1/cookbook", (route: Route) => {
    const items = Object.values(state.dishes);
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items, nextCursor: null, total: items.length }),
    });
  });

  await page.route("/api/v1/cookbook/*", (route: Route) => {
    const dishId = route.request().url().split("/").pop() ?? "";
    const dish = state.dishes[dishId];
    if (!dish) {
      void route.fulfill({ status: 404 });
      return;
    }
    void route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(dish) });
  });

  await installMenuTemplates(page);
  await page.route("/api/v1/menus", (route) => {
    state.menuDishIds = route.request().postDataJSON().dishIds;
    return route.fulfill({ status: 201, json: { menuId: "family" } });
  });
  await page.route("/api/v1/menus/family", (route) => route.fulfill({
    json: {
      menuId: "family", title: "家庭菜单", menuSlug: "family-menu", subtitle: null, origin: "LOCAL",
      authorName: null, effectiveAuthorName: "D20260806", defaultAuthorName: "D20260806", importedFromAuthor: null,
      templateId: "tavern-oak", layoutPreset: "TWO_HERO", pageCount: 1,
      items: state.menuDishIds?.map((dishId, index) => ({
        blockId: "block-" + index, dishId, pageIndex: 0, orderIndex: index,
        displayMode: state.dishes[dishId].previewAssetId ? "PREVIEW" : "ORIGINAL",
        dish: { ...state.dishes[dishId], sellPrice: 120 },
      })),
    },
  }));
  await page.route("/api/v1/menus/family/export-mod", (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers()["idempotency-key"]).toBeTruthy();
    return route.fulfill({ status: 201, json: exportRecord });
  });

  await page.route("/api/v1/exports/export-1", (route: Route) => {
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(exportRecord),
    });
  });

  await page.route("**/api/v1/exports/export-1/download", (route: Route) => {
    const zip = buildZip({
      [`${PACK_ROOT}/manifest.json`]: Buffer.from(
        JSON.stringify({ Name: `Pelican Town Specials - ${PACK_SLUG}`, UniqueID: `D20260806.PelicanTownSpecials.${PACK_SLUG}` }),
      ),
      [`${PACK_ROOT}/content.json`]: Buffer.from(
        JSON.stringify({ Format: "2.9.0", Changes: [] }),
      ),
      [`${PACK_ROOT}/README.txt`]: Buffer.from("Pelican Town Specials - Content Pack\n"),
    });
    void route.fulfill({
      status: 200,
      contentType: "application/zip",
      headers: { "Content-Disposition": `attachment; filename="${ZIP_FILENAME}"` },
      body: zip,
    });
  });

  await page.route("/api/v1/exports/export-1/open-folder", (route: Route) => {
    void route.fulfill({ status: 204 });
  });
}

test.describe("full journey", () => {
  test("a pixel-only blueprint starts without a photo and never offers the AI preview", async ({ page }) => {
    const state: JourneyState = { drafts: {}, dishes: {}, generateCount: {}, assetSeq: 0 };
    await installApiRoutes(page, state);

    await page.goto("/create");
    await expect(page.getByRole("button", { name: "交给 Gus 鉴定" })).toBeDisabled();
    await page.getByRole("button", { name: "料理蓝图" }).click();
    await expect(page).toHaveURL(/\/create\?mode=blueprint$/);
    await expect(page.getByText("附实物参考图（可选）")).toBeVisible();
    await page.getByRole("button", { name: "直接画像素图标" }).click();
    await expect(page).toHaveURL(/\/drafts\/blueprint/);
    expect(state.createdSources).toEqual([{ originalImageAssetId: null }]);

    await expect(page.getByRole("region", { name: "料理属性" })).toBeVisible();
    await expect(page.getByRole("button", { name: /AI 辅助更新预览/ })).toHaveCount(0);
    // T5A wizard: ① draw the icon, then ② confirm the dish.
    await page.getByRole("button", { name: "① 绘制像素图标" }).click();
    await expect(page.locator(".coachmark")).toBeVisible();
    await page.locator('.pixel-cell[data-x="5"][data-y="6"]').click();
    await expect(page.locator(".coachmark")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("pts-coachmark-seen-blueprint-canvas"))).toBeTruthy();
    await page.getByRole("button", { name: "下一步：确认菜品属性 →" }).click();
    await expect(page.getByRole("img", { name: "你的 16×16 像素图标" })).toBeVisible();
    await page.getByRole("button", { name: /保存像素图标并就绪/ }).click();
    await expect(page.getByRole("button", { name: "接受并加入收集品" })).toBeVisible();
    await expect(page.getByRole("button", { name: /AI 生成星露谷属性预览图/ })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "料理属性" }).getByRole("img", { name: "你的 16×16 像素图标" })).toBeVisible();
    expect(state.localVisualsCount).toBe(1);
    expect(state.generateCount["blueprint"] ?? 0).toBe(0);
  });

  test("settings, two dishes, pack the menu and download the ZIP", async ({ page }) => {
    const state: JourneyState = {
      drafts: {},
      dishes: {},
      generateCount: {},
      assetSeq: 0,
    };
    await installApiRoutes(page, state);

    // 1. Settings: save each channel key.
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "AI 服务与偏好" })).toBeVisible();
    const chatKey = page.getByLabel("对话密钥");
    const imageKey = page.getByLabel("生图密钥");
    await expect(chatKey).toHaveAccessibleDescription("未配置");
    await chatKey.fill("fixture-chat-key");
    await page.getByRole("button", { name: "保存对话密钥" }).click();
    await expect(chatKey).toHaveAccessibleDescription("已配置");
    await imageKey.fill("fixture-image-key");
    await page.getByRole("button", { name: "保存生图密钥" }).click();
    await expect(imageKey).toHaveAccessibleDescription("已配置");

    // 2. Upload a photo and create an Ask Gus draft.
    await page.goto("/create");
    await expect(page.getByRole("heading", { name: "开始创作" })).toBeVisible();
    const previewOption = page.getByRole("checkbox", { name: "附带星露谷属性预览图" });
    await expect(previewOption).not.toBeChecked();
    const previewHelp = page.getByRole("button", { name: "了解属性预览图" });
    await previewHelp.focus();
    await expect(page.getByRole("tooltip")).toBeVisible();
    await expect(page.getByRole("tooltip")).toContainText("16×16");
    await previewHelp.press("Escape");
    await expect(page.getByRole("tooltip")).toBeHidden();
    await previewHelp.hover();
    await expect(page.getByRole("tooltip")).toBeVisible();
    await previewOption.check();
    await page.locator('input[type="file"]').setInputFiles( {
      name: "photo.png",
      mimeType: "image/png",
      buffer: PNG_BYTES,
    });
    await expect(page.getByRole("img", { name: "已上传的菜品照片" })).toBeVisible();
    await page.getByRole("button", { name: "交给 Gus 鉴定" }).click();
    await expect(page).toHaveURL(/\/drafts\/ask-gus/);

    // 3. Initial Ask Gus generation starts by itself (T4D: no second click).
    await expect(page.getByRole("heading", { name: "南瓜汤" })).toBeVisible();
    await expect(page.getByRole("img", { name: "南瓜汤预览" })).toBeVisible();
    // T4B gallery: the photo is one click away below the preview.
    await page.getByRole("button", { name: "实物原图", exact: true }).click();
    await expect(page.getByRole("img", { name: "南瓜汤的实物原图" })).toBeVisible();
    await page.getByRole("button", { name: "属性预览图", exact: true }).click();
    await expect(page.getByRole("button", { name: "接受并加入收集品" })).toBeVisible();

    // Ask Gus must offer only full regeneration: no partial redo controls.
    await expect(page.getByRole("button", { name: "完整重新生成" })).toBeVisible();
    await expect(page.getByRole("button", { name: "保存修改" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "更新预览" })).toHaveCount(0);

    // 4. Full regeneration starts with an unchecked preview option.
    await expect(previewOption).not.toBeChecked();
    await previewOption.check();
    await page.getByRole("button", { name: "完整重新生成" }).click();
    await expect(page.getByRole("heading", { name: "南瓜奶油汤" })).toBeVisible();

    // 5. Accept into the cookbook.
    await page.getByRole("button", { name: "接受并加入收集品" }).click();
    await expect(page).toHaveURL(/\/cookbook\/dish-1/);
    await expect(page.getByRole("heading", { name: "南瓜汤" })).toBeVisible();

    // 6. Cookbook must never expose the dish's source mode.
    await expect(page.getByText("问问 Gus")).toHaveCount(0);
    await expect(page.getByText("料理蓝图")).toHaveCount(0);

    // 7. Second dish through the Blueprint editor.
    await page.goto("/create");
    await page.getByRole("button", { name: "料理蓝图" }).click();
    await page.locator('input[type="file"]').setInputFiles( {
      name: "photo2.png",
      mimeType: "image/png",
      buffer: PNG_BYTES,
    });
    await expect(page.getByRole("img", { name: "已上传的菜品照片" })).toBeVisible();
    await page.getByRole("button", { name: "直接画像素图标" }).click();
    await expect(page).toHaveURL(/\/drafts\/blueprint/);
    await expect(page.getByRole("heading", { name: "鹈鹕镇料理制图台" })).toBeVisible();
    await expect(page.getByRole("button", { name: /AI 辅助更新预览/ })).toBeVisible();
    // 0-token path: draw and save only the pixel icon (T5A: step 1, then step 2).
    await page.getByRole("button", { name: "① 绘制像素图标" }).click();
    await page.locator('.pixel-cell[data-x="5"][data-y="6"]').click();
    await page.getByRole("button", { name: "下一步：确认菜品属性 →" }).click();
    await page.getByRole("button", { name: /保存像素图标并就绪/ }).click();
    await expect(page.getByRole("button", { name: "接受并加入收集品" })).toBeVisible();
    await expect(page.getByRole("button", { name: /AI 生成星露谷属性预览图/ })).toBeVisible();
    expect(state.localVisualsCount).toBe(1);
    expect(state.generateCount["blueprint"] ?? 0).toBe(0);
    await page.getByRole("button", { name: "接受并加入收集品" }).click();
    await expect(page).toHaveURL(/\/cookbook\/dish-2/);
    await expect(page.getByRole("img", { name: "南瓜浓汤的实物原图" })).toBeVisible();
    await expect(page.getByRole("img", { name: "南瓜浓汤预览" })).toHaveCount(0);

    // 8. Multi-select both dishes and pack the menu.
    await page.goto("/cookbook");
    await expect(page.getByRole("heading", { name: "收集品" })).toBeVisible();
    await page.getByRole("button", { name: /南瓜浓汤/ }).click();
    await expect(page.getByRole("img", { name: "南瓜浓汤的实物原图" })).toBeVisible();
    await expect(page.getByRole("img", { name: "南瓜浓汤预览" })).toHaveCount(0);
    const checkboxes = page.getByRole("checkbox");
    await expect(checkboxes).toHaveCount(2);
    const bar = page.locator(".selection-bar");
    await expect(bar).toHaveCount(0);
    await checkboxes.nth(0).check();
    await expect(bar).toContainText("已选 1 道");
    await checkboxes.nth(1).check();
    await expect(bar).toContainText("已选 2 道");
    await bar.getByRole("button", { name: "组建菜单" }).click();
    await expect(page).toHaveURL(/\/menus\/family$/);
    expect(state.menuDishIds).toEqual(["dish-1", "dish-2"]);

    // 9. Both dishes travel through the menu editor to the Mod ZIP.
    await expect(page.locator(".menu-card")).toHaveCount(2);
    await page.getByRole("button", { name: "带进游戏" }).click();
    await expect(page).toHaveURL(/\/bring-in-game\/export-1/);

    // 10. Bring It In-Game and download the ZIP.
    await expect(page.getByRole("heading", { name: "带进游戏" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "家庭菜单" })).toBeVisible();
    await expect(page.getByRole("button", { name: /一键装进星露谷 Mods/ })).toBeDisabled();
    await expect(page.getByRole("button", { name: /查看像素图文安装手册/ })).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "下载 Mod ZIP" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(ZIP_FILENAME);

    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(chunk as Buffer);
    }
    const zipBytes = Buffer.concat(chunks);
    expect(zipBytes.subarray(0, 4).toString("latin1")).toBe("PK");
    const latin = zipBytes.toString("latin1");
    expect(latin).toContain(`${PACK_ROOT}/manifest.json`);
    expect(latin).toContain(`${PACK_ROOT}/content.json`);
  });
});
