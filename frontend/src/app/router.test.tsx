import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { catalogs } from "../i18n/copy";
import { AppProviders } from "./providers";
import { AppRouter } from "./router";

const copy = catalogs["zh-CN"];

const server = setupServer(
  // Tech Pack T7C: the app shell's achievement watcher takes its baseline.
  http.get("/api/v1/achievements", () =>
    HttpResponse.json({ unlockedCount: 0, totalCount: 8, achievements: [] }),
  ),
  http.get("/api/v1/settings/provider", () =>
    HttpResponse.json({
      providerKind: "OPENAI_COMPATIBLE",
      chatBaseUrl: "https://yibuapi.com/v1",
      imageBaseUrl: "https://images.example.test/v1",
      visionModel: "",
      textModel: "",
      imageModel: "",
      chatTimeoutSeconds: 120,
      imageTimeoutSeconds: 300,
      maxAutomaticRetries: 2,
      chatApiKeyConfigured: false,
      chatApiKeySource: "NONE",
      imageApiKeyConfigured: false,
      imageApiKeySource: "NONE",
    }),
  ),
  http.get("/api/v1/fishing/shop", () => HttpResponse.json({
    goldBalance: 0, caughtSpeciesIds: [], speciesCatchCounts: {}, items: [],
  })),
  http.get("/api/v1/cookbook", () =>
    HttpResponse.json({ items: [], nextCursor: null, total: 0 }),
  ),
  http.get("/api/v1/drafts", () =>
    HttpResponse.json({
      items: [
        {
          draftId: "draft-1",
          mode: "BLUEPRINT",
          status: "DRAFT",
          revision: 1,
          createdAt: "2026-08-01T00:00:00Z",
          updatedAt: "2026-08-04T00:00:00Z",
          displayName: "南瓜汤",
          originalImageAssetId: "asset-1",
        },
        {
          draftId: "draft-2",
          mode: "ASK_GUS",
          status: "REVIEWABLE",
          revision: 3,
          createdAt: "2026-08-02T00:00:00Z",
          updatedAt: "2026-08-03T00:00:00Z",
          displayName: "",
          originalImageAssetId: "asset-2",
        },
      ],
      nextCursor: null,
      total: 2,
      page: 1,
      pageSize: 10,
      totalPages: 1,
      hasRunningGeneration: false,
    }),
  ),
  http.get("/api/v1/drafts/:draft_id", () =>
    HttpResponse.json({
      draftId: "draft-1",
      mode: "BLUEPRINT",
      baseTemplateVersion: "blueprint-v1",
      status: "DRAFT",
      revision: 1,
      source: { originalImageAssetId: "asset-1", contextText: null, language: "zh-CN" },
      analysis: null,
      presentation: null,
      gameplay: null,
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
      createdAt: "2026-08-04T00:00:00Z",
      updatedAt: "2026-08-04T00:00:00Z",
      archivedDishId: null,
    }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders>
        <AppRouter />
      </AppProviders>
    </MemoryRouter>,
  );
}

describe("router", () => {
  it("resolves the home page with frozen product copy and a draft list", async () => {
    renderAt("/");
    expect(screen.getByRole("link", { name: copy.home })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("heading", { level: 1, name: copy.productName })).toBeVisible();
    expect(screen.getByRole("link", { name: /拍照自动鉴定/ })).toHaveAttribute("href", "/create?mode=gus");
    expect(await screen.findByRole("heading", { name: "南瓜汤" })).toBeVisible();
    expect(screen.getByRole("link", { name: "南瓜汤" })).toHaveAttribute(
      "href",
      "/drafts/draft-1",
    );
    expect(screen.getByText(copy.unnamedDraft)).toBeVisible();
    expect(screen.getByText(copy.draftStatusLabels.REVIEWABLE)).toBeVisible();
  });

  it("resolves the home page empty state when there are no drafts", async () => {
    server.use(
      http.get("/api/v1/drafts", () =>
        HttpResponse.json({
          items: [],
          nextCursor: null,
          total: 0,
          page: 1,
          pageSize: 10,
          totalPages: 0,
          hasRunningGeneration: false,
        }),
      ),
    );
    renderAt("/");
    expect(screen.getByRole("heading", { level: 1, name: copy.productName })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("heading", { name: copy.myDrafts })).toBeNull());
    expect(screen.getByRole("link", { name: /0 Token 手绘/ })).toHaveAttribute("href", "/create?mode=blueprint");
  });

  it("resolves /settings", () => {
    renderAt("/settings");
    expect(screen.getByRole("heading", { name: copy.settingsTitle })).toBeVisible();
  });

  it("resolves /create", () => {
    renderAt("/create");
    expect(screen.getByRole("heading", { name: copy.createTitle })).toBeVisible();
  });

  it("resolves /drafts/:draftId", async () => {
    renderAt("/drafts/draft-1");
    expect(
      await screen.findByRole("heading", { name: copy.editingBlueprint }),
    ).toBeVisible();
  });

  it("resolves /cookbook", () => {
    renderAt("/cookbook");
    expect(screen.getByRole("heading", { name: copy.cookbookTitle })).toBeVisible();
  });

  it("renders an in-app 404 for unknown paths", () => {
    renderAt("/definitely-not-a-page");
    expect(screen.getByRole("heading", { name: copy.notFoundTitle })).toBeVisible();
  });
});
