import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Fragment, StrictMode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogs } from "../../i18n/copy";
import {
  applyTerminalSnapshot,
  resetGenerationStore,
} from "../generation/generationStore";
import { AskGusReviewPage } from "./AskGusReviewPage";

// Canvas drawing is browser-only; the waiting corner's state machine is not.
vi.mock("../fishing/fishingRenderer", () => ({
  CANVAS_WIDTH: 368,
  CANVAS_HEIGHT: 96,
  createFishingRenderer: () => ({ draw: () => undefined }),
}));

const copy = catalogs["zh-CN"];

const server = setupServer();

const successfulProgress = (attemptOverrides: Record<string, unknown> = {}) => ({
  draftId: "draft-1",
  active: false,
  attempt: {
    attemptId: "a-1",
    draftId: "draft-1",
    kind: "INITIAL",
    sourceRevision: 3,
    status: "SUCCEEDED",
    currentStage: null,
    stages: [],
    totalStages: 9,
    startedAt: "2026-08-25T00:00:00.000Z",
    finishedAt: "2026-08-25T00:00:09.500Z",
    error: null,
    ...attemptOverrides,
  },
});

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  resetGenerationStore();
  server.use(
    http.get("/api/v1/drafts/:draft_id/generation", () =>
      HttpResponse.json({ draftId: "draft-1", active: false, attempt: null }),
    ),
    // T3B: the optional fishing corner reads the lifetime tally while Gus works.
    http.get("/api/v1/fishing/stats", () =>
      HttpResponse.json({
        schemaVersion: 1,
        totalFishCaught: 0,
        totalGoldEarned: 0,
        bestCatchGold: 0,
        bestCatchSpeciesId: null,
        caughtSpeciesIds: [],
        unlockedStickerIds: [],
      }),
    ),
  );
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const provenance = {
  mode: "ASK_GUS",
  authorityByField: {},
  visionModel: "vision-model",
  textModel: null,
  imageModel: null,
  promptVersions: {},
  generationSource: "FRESH_GENERATION",
  canonicalDishSignature: null,
  cacheEligibility: true,
};

const source = { originalImageAssetId: "asset-1", contextText: null, language: "zh-CN" };

function askGusDraft(overrides: Record<string, unknown> = {}) {
  return {
    draftId: "draft-1",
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
    provenance,
    lastError: null,
    createdAt: "2026-08-04T00:00:00Z",
    updatedAt: "2026-08-04T00:00:00Z",
    archivedDishId: null,
    ...overrides,
  };
}

function renderPage(
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/drafts/draft-1"]}>
        <Routes>
          <Route path="/drafts/:draftId" element={<AskGusReviewPage />} />
          <Route path="/cookbook/:dishId" element={<div>cookbook page</div>} />
          <Route path="/settings" element={<div>settings page</div>} />
          <Route path="/" element={<div>home page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ask gus review", () => {
  it("renders preview and icon assets through the asset endpoint", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({
            visuals: {
              previewAssetId: "preview-1",
              icon16AssetId: "icon-1",
            },
          }),
        ),
      ),
    );
    renderPage();

    expect(await screen.findByRole("img", { name: "南瓜汤预览" })).toHaveAttribute(
      "src",
      "/api/v1/assets/preview-1",
    );
    fireEvent.click(screen.getByRole("button", { name: copy.galleryIcon }));
    expect((await screen.findByRole("img", { name: "南瓜汤像素图标" }))).toHaveAttribute(
      "src",
      "/api/v1/assets/icon-1",
    );
  });

  it("shows the latest persisted trial usage fact on a successful result", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json(successfulProgress({ trialUsed: true, trialRemaining: 1 })),
      ),
    );
    renderPage();

    expect(
      await screen.findByRole("status", {
        name: "本次使用了试用额度 · 还剩 1 次",
      }),
    ).toBeVisible();
  });

  it.each([
    { trialUsed: false, trialRemaining: 1 },
    { trialUsed: true, trialRemaining: null },
    { trialUsed: true, trialRemaining: -1 },
    { trialUsed: true, trialRemaining: 1.5 },
  ])("does not show an incomplete or non-trial result fact: %o", async (snapshot) => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json(successfulProgress(snapshot)),
      ),
    );
    renderPage();

    await screen.findByRole("button", { name: copy.fullRegenerate });
    expect(screen.queryByText(/本次使用了试用额度/)).toBeNull();
  });

  it("clears the old trial fact as soon as a replacement attempt starts", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json(successfulProgress({ trialUsed: true, trialRemaining: 1 })),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response(
          '{"type":"attempt.started","attemptId":"new-attempt"}\n' +
            '{"type":"stage.started","stage":"DISH_ANALYSIS","ordinal":2,"total":9}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        ),
      ),
    );
    renderPage();

    await screen.findByRole("status", {
      name: "本次使用了试用额度 · 还剩 1 次",
    });
    fireEvent.click(screen.getByRole("button", { name: copy.fullRegenerate }));

    await screen.findByText(copy.preparingNewResult);
    expect(screen.queryByText(/本次使用了试用额度/)).toBeNull();
  });

  it("restores neutral timing on a REVIEWABLE mount without starting generation", async () => {
    const generateSpy = vi.fn();
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json(successfulProgress()),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", generateSpy),
    );
    renderPage();

    expect(
      await screen.findByRole("status", { name: "本次生成用时 9.5 秒" }),
    ).toBeVisible();
    expect(screen.queryByText("Gus 的灵感")).toBeNull();
    expect(generateSpy).not.toHaveBeenCalled();
  });

  it("uses the special Gus story only for a canonical-reused result", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({
            provenance: { ...provenance, generationSource: "CANONICAL_REUSED" },
          }),
        ),
      ),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json(successfulProgress()),
      ),
    );
    renderPage();

    expect(
      await screen.findByText(
        "嗯，这道菜声名远扬，我好像在哪吃过它。于是我灵感涌现，加快了我的鉴定速度。",
      ),
    ).toBeVisible();
    expect(screen.getByText("Gus 的灵感")).toBeVisible();
    expect(screen.getByRole("status")).toHaveAccessibleName(
      "Gus 的灵感，本次生成用时 9.5 秒",
    );
  });

  it("does not pair full-regeneration timing with stale canonical provenance", async () => {
    let draftCallCount = 0;
    let releaseDraftRefresh!: () => void;
    const draftRefresh = new Promise<void>((resolve) => {
      releaseDraftRefresh = resolve;
    });
    let progressCallCount = 0;
    server.use(
      http.get("/api/v1/drafts/:draft_id", async () => {
        draftCallCount += 1;
        if (draftCallCount === 1) {
          return HttpResponse.json(
            askGusDraft({
              provenance: { ...provenance, generationSource: "CANONICAL_REUSED" },
            }),
          );
        }
        await draftRefresh;
        return HttpResponse.json(
          askGusDraft({
            revision: 4,
            provenance: { ...provenance, generationSource: "FRESH_GENERATION" },
          }),
        );
      }),
      http.get("/api/v1/drafts/:draft_id/generation", () => {
        progressCallCount += 1;
        return HttpResponse.json(
          progressCallCount === 1
            ? { draftId: "draft-1", active: false, attempt: null }
            : successfulProgress({
                attemptId: "full-1",
                kind: "FULL_REGENERATE",
                sourceRevision: 3,
              }),
        );
      }),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response(
          '{"type":"attempt.started","attemptId":"full-1"}\n' +
            '{"type":"attempt.succeeded","attemptId":"full-1","draftRevision":4,"draft":{}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        ),
      ),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.fullRegenerate }));
    await waitFor(() => expect(draftCallCount).toBe(2));
    expect(screen.queryByText("嗯，这道菜声名远扬，我好像在哪吃过它。于是我灵感涌现，加快了我的鉴定速度。")).toBeNull();

    releaseDraftRefresh();
    expect(
      await screen.findByRole("status", { name: "本次生成用时 9.5 秒" }),
    ).toBeVisible();
    expect(screen.queryByText("Gus 的灵感")).toBeNull();
  });

  it("waits for a cached canonical DraftView to refresh before mount timing", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(
      ["draft", "draft-1"],
      askGusDraft({
        provenance: { ...provenance, generationSource: "CANONICAL_REUSED" },
      }),
    );
    applyTerminalSnapshot("draft-1", {
      attemptId: "canonical-old",
      draftId: "draft-1",
      kind: "INITIAL",
      sourceRevision: 2,
      status: "SUCCEEDED",
      currentStage: null,
      stages: [],
      totalStages: 9,
      startedAt: "2026-08-25T00:00:00.000Z",
      finishedAt: "2026-08-25T00:00:08.000Z",
      error: null,
    });
    let releaseDraftRefresh!: () => void;
    const draftRefreshGate = new Promise<void>((resolve) => {
      releaseDraftRefresh = resolve;
    });
    const progressHandler = vi.fn(() =>
      HttpResponse.json(
        successfulProgress({
          attemptId: "fresh-after-cache",
          kind: "FULL_REGENERATE",
          sourceRevision: 3,
        }),
      ),
    );
    server.use(
      http.get("/api/v1/drafts/:draft_id", async () => {
        await draftRefreshGate;
        return HttpResponse.json(
          askGusDraft({
            revision: 4,
            provenance: { ...provenance, generationSource: "FRESH_GENERATION" },
          }),
        );
      }),
      http.get("/api/v1/drafts/:draft_id/generation", progressHandler),
    );
    renderPage(queryClient);

    await waitFor(() => expect(progressHandler).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText("Gus 的灵感")).toBeNull());
    expect(
      screen.queryByRole("status", { name: "本次生成用时 9.5 秒" }),
    ).toBeNull();

    releaseDraftRefresh();
    expect(
      await screen.findByRole("status", { name: "本次生成用时 9.5 秒" }),
    ).toBeVisible();
    expect(screen.queryByText("Gus 的灵感")).toBeNull();
  });

  it("does not show timing for a failed terminal attempt", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json(
          successfulProgress({
            status: "FAILED",
            error: {
              code: "PTS_GEN_VALIDATION_FAILED",
              message: "生成结果未通过校验。",
              retryable: false,
              requestId: "req-1",
            },
          }),
        ),
      ),
    );
    renderPage();

    await screen.findByRole("button", { name: copy.fullRegenerate });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("offers full regeneration but no partial visual actions", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
    );
    renderPage();

    expect(
      await screen.findByRole("button", { name: copy.fullRegenerate }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /重新生成图标|重新生成预览/ }),
    ).toBeNull();
    // F19-3-001: the convert-to-blueprint entry was removed from this page.
    expect(screen.queryByRole("button", { name: "进入料理蓝图" })).toBeNull();
    expect(screen.getByRole("button", { name: copy.archiveDish })).toBeVisible();
    expect(screen.getByRole("button", { name: copy.rejectDraft })).toBeVisible();
  });

  it("keeps the old result visible while full regeneration streams", async () => {
    const generateUrls: string[] = [];
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/generate", ({ request }) => {
        generateUrls.push(request.url);
        return new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n{"type":"stage.started","stage":"DISH_ANALYSIS","ordinal":2,"total":9}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    renderPage();

    await screen.findByRole("button", { name: copy.fullRegenerate });
    expect(screen.getByText("南瓜汤")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: copy.fullRegenerate }));

    expect(await screen.findByText(copy.preparingNewResult)).toBeVisible();
    expect(screen.getByText("南瓜汤")).toBeVisible();
    expect(generateUrls).toHaveLength(1);
    expect(new URL(generateUrls[0]).searchParams.get("restart")).toBe("true");
  });

  it("restores the old result when full regeneration fails", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response(
          JSON.stringify({
            type: "attempt.failed",
            attemptId: "a-1",
            error: {
              code: "PTS_GEN_VALIDATION_FAILED",
              message: "生成结果未通过校验。",
              retryable: false,
              requestId: "req-1",
              recommendedAction: "",
            },
          }) + "\n",
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        ),
      ),
    );
    renderPage();

    await screen.findByRole("button", { name: copy.fullRegenerate });
    fireEvent.click(screen.getByRole("button", { name: copy.fullRegenerate }));

    expect(await screen.findByText("生成结果未通过校验。")).toBeVisible();
    expect(screen.getByText("南瓜汤")).toBeVisible();
    expect(screen.getByRole("button", { name: copy.retryGeneration })).toBeVisible();
    // T7A: the old dish keeps the panel; a slim banner sits above the layout.
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("generation-error--banner", "status-banner");
    expect(alert.closest(".gus-result-panel")).toBeNull();
    const panel = document.querySelector(".gus-result-panel") as HTMLElement;
    expect(panel).not.toHaveClass("has-error");
    expect(within(panel).getByRole("heading", { name: "南瓜汤" })).toBeVisible();
  });

  it("archives the draft with an Idempotency-Key header", async () => {
    const archiveSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(
        {
          dishId: "dish-1",
          displayName: "南瓜汤",
          status: "ARCHIVED",
          mode: "ASK_GUS",
          archivedAt: "2026-08-04T00:00:00Z",
          originalImageAssetId: "asset-1",
        },
        { status: 201 },
      );
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/archive", archiveSpy),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.archiveDish }));

    await waitFor(() => expect(archiveSpy).toHaveBeenCalledTimes(1));
    const request = archiveSpy.mock.calls[0]?.[0]?.request as Request;
    expect(request.headers.get("Idempotency-Key")).toBeTruthy();
    expect(await screen.findByText("cookbook page")).toBeVisible();
  });

  it("rejects the draft after confirmation and navigates home", async () => {
    const discardSpy = vi.fn(() => new Response(null, { status: 204 }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/discard", discardSpy),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.rejectDraft }));

    const dialog = screen.getByRole("dialog", { name: "拒绝这份草稿？" });
    fireEvent.click(within(dialog).getByRole("button", { name: copy.rejectDraft }));
    await waitFor(() => expect(discardSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("home page")).toBeVisible();
  });

  it("does not reject when confirmation is cancelled", async () => {
    const discardSpy = vi.fn(() => new Response(null, { status: 204 }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/discard", discardSpy),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.rejectDraft }));

    const dialog = screen.getByRole("dialog", { name: "拒绝这份草稿？" });
    fireEvent.click(within(dialog).getByRole("button", { name: copy.cancelDelete }));
    expect(discardSpy).not.toHaveBeenCalled();
    expect(screen.queryByText("home page")).toBeNull();
  });

  it("opens the existing discard confirmation from a trial service error", async () => {
    const discardSpy = vi.fn(() => new Response(null, { status: 204 }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({ status: "DRAFT", revision: 1, presentation: null, gameplay: null }),
        ),
      ),
      http.post(
        "/api/v1/drafts/:draft_id/generate",
        () =>
          new Response(
            JSON.stringify({
              type: "attempt.failed",
              attemptId: "a-1",
              error: {
                code: "PTS_TRIAL_SERVICE_UNAVAILABLE",
                message: "公共试用失败",
                retryable: true,
                requestId: "req-1",
                recommendedAction: "CHECK_LOCAL_CONFIGURATION",
                details: { personalProviderConfigured: false },
              },
            }) + "\n",
            { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
          ),
      ),
      http.post("/api/v1/drafts/:draft_id/discard", discardSpy),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.startGeneration }));
    expect(await screen.findByText(copy.trialServiceUnavailable)).toBeVisible();

    fireEvent.click(
      screen.getByRole("button", { name: copy.discardDraftAndReturnHome }),
    );
    const dialog = screen.getByRole("dialog", { name: copy.rejectDraftTitle });
    expect(discardSpy).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: copy.cancelDelete }));
    expect(discardSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("home page")).toBeNull();
  });

  it("discards once from the trial service error after confirmation and returns home", async () => {
    const discardSpy = vi.fn((info: { request: Request }) => {
      expect(info.request.method).toBe("POST");
      expect(info.request.credentials).toBe("same-origin");
      return new Response(null, { status: 204 });
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({ status: "DRAFT", revision: 1, presentation: null, gameplay: null }),
        ),
      ),
      http.post(
        "/api/v1/drafts/:draft_id/generate",
        () =>
          new Response(
            JSON.stringify({
              type: "attempt.failed",
              attemptId: "a-1",
              error: {
                code: "PTS_TRIAL_SERVICE_UNAVAILABLE",
                message: "公共试用失败",
                retryable: true,
                requestId: "req-1",
                recommendedAction: "CHECK_LOCAL_CONFIGURATION",
              },
            }) + "\n",
            { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
          ),
      ),
      http.post("/api/v1/drafts/:draft_id/discard", discardSpy),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.startGeneration }));
    fireEvent.click(
      await screen.findByRole("button", { name: copy.discardDraftAndReturnHome }),
    );
    const dialog = screen.getByRole("dialog", { name: copy.rejectDraftTitle });
    fireEvent.click(within(dialog).getByRole("button", { name: copy.rejectDraft }));

    await waitFor(() => expect(discardSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("home page")).toBeVisible();
  });

  it("keeps the page and shows the existing error when trial-error discard fails", async () => {
    const discardSpy = vi.fn(() =>
      HttpResponse.json({ error: { code: "PTS_DISCARD_FAILED" } }, { status: 503 }),
    );
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({ status: "DRAFT", revision: 1, presentation: null, gameplay: null }),
        ),
      ),
      http.post(
        "/api/v1/drafts/:draft_id/generate",
        () =>
          new Response(
            JSON.stringify({
              type: "attempt.failed",
              attemptId: "a-1",
              error: {
                code: "PTS_TRIAL_SERVICE_UNAVAILABLE",
                message: "公共试用失败",
                retryable: true,
                requestId: "req-1",
                recommendedAction: "CHECK_LOCAL_CONFIGURATION",
              },
            }) + "\n",
            { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
          ),
      ),
      http.post("/api/v1/drafts/:draft_id/discard", discardSpy),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.startGeneration }));
    fireEvent.click(
      await screen.findByRole("button", { name: copy.discardDraftAndReturnHome }),
    );
    const dialog = screen.getByRole("dialog", { name: copy.rejectDraftTitle });
    fireEvent.click(within(dialog).getByRole("button", { name: copy.rejectDraft }));

    await waitFor(() => expect(discardSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(copy.discardFailed)).toBeVisible();
    expect(screen.getByText(copy.trialServiceUnavailable)).toBeVisible();
    expect(screen.getByRole("heading", { name: copy.askGusReviewTitle })).toBeVisible();
    expect(screen.queryByText("home page")).toBeNull();
  });

  it("starts an initial generation for a fresh DRAFT", async () => {
    const generateUrls: string[] = [];
    const getSpy = vi
      .fn()
      .mockReturnValueOnce(
        HttpResponse.json(askGusDraft({ status: "DRAFT", revision: 1, presentation: null, gameplay: null })),
      )
      .mockReturnValueOnce(HttpResponse.json(askGusDraft({ status: "REVIEWABLE", revision: 3 })));
    server.use(
      http.get("/api/v1/drafts/:draft_id", getSpy),
      http.post("/api/v1/drafts/:draft_id/generate", ({ request }) => {
        generateUrls.push(request.url);
        return new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n{"type":"attempt.succeeded","attemptId":"a-1","draftRevision":3,"draft":{}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.startGeneration }));

    expect(
      await screen.findByRole("button", { name: copy.fullRegenerate }),
    ).toBeVisible();
    expect(getSpy).toHaveBeenCalledTimes(2);
    expect(generateUrls).toHaveLength(1);
    expect(new URL(generateUrls[0]).search).toBe("");
  });

  it("offers a retry entry for a FAILED draft", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({
            status: "FAILED",
            lastError: {
              code: "PTS_GEN_VALIDATION_FAILED",
              message: "生成结果未通过校验。",
              retryable: false,
              requestId: "req-1",
              occurredAt: "2026-08-04T00:00:00Z",
            },
          }),
        ),
      ),
    );
    renderPage();

    await screen.findByRole("button", { name: copy.retryGeneration });
    expect(screen.queryByRole("button", { name: copy.startGeneration })).toBeNull();
  });

  it("retries a FAILED draft to a successful reviewable result", async () => {
    const getSpy = vi
      .fn()
      .mockReturnValueOnce(
        HttpResponse.json(
          askGusDraft({
            status: "FAILED",
            lastError: {
              code: "PTS_GEN_VALIDATION_FAILED",
              message: "生成结果未通过校验。",
              retryable: false,
              requestId: "req-1",
              occurredAt: "2026-08-04T00:00:00Z",
            },
          }),
        ),
      )
      .mockReturnValueOnce(HttpResponse.json(askGusDraft({ status: "REVIEWABLE", revision: 3 })));
    server.use(
      http.get("/api/v1/drafts/:draft_id", getSpy),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n{"type":"attempt.succeeded","attemptId":"a-1","draftRevision":3,"draft":{}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        ),
      ),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.retryGeneration }));

    expect(
      await screen.findByRole("button", { name: copy.fullRegenerate }),
    ).toBeVisible();
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it("shows the error with a retry entry when initial generation fails", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({ status: "DRAFT", revision: 1, presentation: null, gameplay: null }),
        ),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response(
          JSON.stringify({
            type: "attempt.failed",
            attemptId: "a-1",
            error: {
              code: "PTS_GEN_VALIDATION_FAILED",
              message: "生成结果未通过校验。",
              retryable: false,
              requestId: "req-1",
              recommendedAction: "",
            },
          }) + "\n",
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        ),
      ),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.startGeneration }));

    expect(await screen.findByText("生成结果未通过校验。")).toBeVisible();
    expect(screen.getByRole("button", { name: copy.retryGeneration })).toBeVisible();
    // T7A: with no earlier dish, the failure is Gus's kitchen notice inside the
    // result panel — no stray banner on top and no empty panel below.
    const panel = document.querySelector(".gus-result-panel") as HTMLElement;
    expect(panel).toHaveClass("has-error");
    const notice = within(panel).getByRole("alert");
    expect(notice).toHaveClass("generation-error--card");
    expect(within(notice).getByRole("heading", { name: copy.gusKitchenNoticeTitle })).toBeVisible();
    expect(within(notice).getByRole("img", { name: copy.gusPortraitAlt })).toBeVisible();
    expect(within(notice).getByRole("button", { name: copy.retryGeneration })).toHaveClass("btn-primary");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(document.querySelector(".gus-page > div > .generation-error")).toBeNull();
  });

  it("settles a failed round even when the cached draft still says GENERATING", async () => {
    let serverStatus = "DRAFT";
    const encoder = new TextEncoder();
    let push: (line: string) => void = () => undefined;
    let close: () => void = () => undefined;
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({ status: serverStatus, revision: 1, presentation: null, gameplay: null }),
        ),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", () => {
        serverStatus = "GENERATING";
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            push = (line) => controller.enqueue(encoder.encode(line + "\n"));
            close = () => controller.close();
          },
        });
        return new Response(body, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderPage(queryClient);

    fireEvent.click(await screen.findByRole("button", { name: copy.startGeneration }));
    await waitFor(() => expect(serverStatus).toBe("GENERATING"));
    push(JSON.stringify({ type: "attempt.started", attemptId: "a-1" }));
    // Something (a window refocus) refetches the draft mid-round.
    await queryClient.invalidateQueries({ queryKey: ["draft", "draft-1"] });
    expect(await screen.findByText(copy.draftStatusLabels.GENERATING)).toBeVisible();

    serverStatus = "FAILED";
    push(
      JSON.stringify({
        type: "attempt.failed",
        attemptId: "a-1",
        error: {
          code: "PTS_GEN_LOW_CONFIDENCE",
          message: "图片识别置信度过低，请换一张更清晰的照片。",
          retryable: false,
          requestId: "req-1",
          recommendedAction: "",
        },
      }),
    );
    close();

    expect(await screen.findByText("图片识别置信度过低，请换一张更清晰的照片。")).toBeVisible();
    // The draft is refetched, so nothing keeps claiming Gus is still at work.
    expect(await screen.findByText(copy.draftStatusLabels.FAILED)).toBeVisible();
    expect(screen.queryByText(copy.generationInProgress)).toBeNull();
    expect(screen.queryByText(copy.gusWaitingTitle)).toBeNull();
    expect(screen.queryByRole("region", { name: copy.fishingTitle })).toBeNull();
    expect(screen.getByRole("button", { name: "原图重试" })).toBeVisible();
  });

  it("hydrates a saved-progress error after reload with a continue action", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({
            status: "FAILED",
            presentation: null,
            gameplay: null,
            visuals: null,
          }),
        ),
      ),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json(
          successfulProgress({
            status: "FAILED",
            error: {
              code: "PTS_PROVIDER_UNAVAILABLE",
              message: "服务暂时不可用。",
              retryable: true,
              requestId: "req-1",
            },
            progressSaved: true,
          }),
        ),
      ),
    );
    renderPage();

    expect(
      await screen.findByText(copy.generationProgressSaved),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: copy.continueGeneration }),
    ).toBeVisible();
  });

  it("persists personal takeover before continuing the failed instructed round", async () => {
    const requestOrder: string[] = [];
    const generateUrls: string[] = [];
    const generateBodies: unknown[] = [];
    let generateCalls = 0;
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.put("/api/v1/settings/provider/trial/preference", async ({ request }) => {
        const body = (await request.json()) as { mode?: string };
        requestOrder.push(`preference:${body.mode ?? ""}`);
        return HttpResponse.json({
          available: true,
          enabled: false,
          claimedAttempts: 0,
          limit: 2,
          remaining: 2,
          providerPreference: "PERSONAL",
        });
      }),
      http.post("/api/v1/drafts/:draft_id/generate", async ({ request }) => {
        generateCalls += 1;
        requestOrder.push("generate");
        generateUrls.push(request.url);
        try {
          generateBodies.push(await request.json());
        } catch {
          generateBodies.push({});
        }
        const body =
          generateCalls === 1
            ? JSON.stringify({
                type: "attempt.failed",
                attemptId: "a-1",
                error: {
                  code: "PTS_TRIAL_SERVICE_UNAVAILABLE",
                  message: "试用服务失败：provider=https://hidden.example key=sk-secret",
                  retryable: true,
                  requestId: "req-1",
                  recommendedAction: "CHECK_LOCAL_CONFIGURATION",
                  details: { personalProviderConfigured: true },
                },
              }) + "\n"
            : '{"type":"attempt.started","attemptId":"a-2"}\n{"type":"attempt.succeeded","attemptId":"a-2","draftRevision":2,"draft":{}}\n';
        return new Response(body, {
          status: 200,
          headers: { "Content-Type": "application/x-ndjson" },
        });
      }),
    );
    renderPage();

    const input = await screen.findByLabelText(copy.regenerationInstructionsLabel);
    fireEvent.click(screen.getByText(copy.regenerationInstructionsLabel));
    fireEvent.change(input, { target: { value: "鱼片切厚一点" } });
    fireEvent.click(await screen.findByRole("button", { name: copy.fullRegenerate }));
    expect(await screen.findByRole("button", { name: copy.usePersonalProvider })).toBeVisible();
    expect(generateCalls).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: copy.usePersonalProvider }));

    await waitFor(() => expect(generateCalls).toBe(2));
    expect(requestOrder).toEqual([
      "generate",
      "preference:PERSONAL",
      "generate",
    ]);
    expect(new URL(generateUrls[0]).searchParams.get("restart")).toBe("true");
    expect(new URL(generateUrls[1]).searchParams.get("restart")).toBeNull();
    expect(generateBodies).toEqual([
      { regenerationInstructions: "鱼片切厚一点", generatePreview: false },
      { regenerationInstructions: "鱼片切厚一点", generatePreview: false },
    ]);
  });

  it("does not start generation when personal takeover preference PUT fails", async () => {
    let generateCalls = 0;
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({ status: "DRAFT", revision: 1, presentation: null, gameplay: null }),
        ),
      ),
      http.put(
        "/api/v1/settings/provider/trial/preference",
        () => HttpResponse.json({ error: { code: "PTS_SETTINGS_FAILED" } }, { status: 503 }),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", () => {
        generateCalls += 1;
        return new Response(
          JSON.stringify({
            type: "attempt.failed",
            attemptId: "a-1",
            error: {
              code: "PTS_TRIAL_SERVICE_UNAVAILABLE",
              message: "公共试用失败",
              retryable: true,
              requestId: "req-1",
              recommendedAction: "CHECK_LOCAL_CONFIGURATION",
              details: { personalProviderConfigured: true },
            },
          }) + "\n",
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.startGeneration }));
    fireEvent.click(await screen.findByRole("button", { name: copy.usePersonalProvider }));

    expect(await screen.findByText(copy.providerPreferenceFailed)).toBeVisible();
    expect(generateCalls).toBe(1);
  });

  it("persists personal preference before navigating to settings when configuration is needed", async () => {
    const requestOrder: string[] = [];
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({ status: "DRAFT", revision: 1, presentation: null, gameplay: null }),
        ),
      ),
      http.put("/api/v1/settings/provider/trial/preference", async ({ request }) => {
        const body = (await request.json()) as { mode?: string };
        requestOrder.push(`preference:${body.mode ?? ""}`);
        return HttpResponse.json({
          available: true,
          enabled: false,
          claimedAttempts: 0,
          limit: 2,
          remaining: 2,
          providerPreference: "PERSONAL",
        });
      }),
      http.post("/api/v1/drafts/:draft_id/generate", () => {
        requestOrder.push("generate");
        return new Response(
          JSON.stringify({
            type: "attempt.failed",
            attemptId: "a-1",
            error: {
              code: "PTS_TRIAL_SERVICE_UNAVAILABLE",
              message: "公共试用失败",
              retryable: true,
              requestId: "req-1",
              recommendedAction: "CHECK_LOCAL_CONFIGURATION",
              details: { personalProviderConfigured: false },
            },
          }) + "\n",
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.startGeneration }));
    fireEvent.click(
      await screen.findByRole("button", { name: copy.configurePersonalProvider }),
    );

    expect(await screen.findByText("settings page")).toBeVisible();
    expect(requestOrder).toEqual(["generate", "preference:PERSONAL"]);
  });

  it("shows a clear start card, not a fake wait, on an idle never-started draft", async () => {
    const bodies: unknown[] = [];
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          askGusDraft({ status: "DRAFT", revision: 1, presentation: null, gameplay: null }),
        ),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", async ({ request }) => {
        bodies.push(await request.json());
        return new Response('{"type":"attempt.started","attemptId":"a-1"}\n', {
          status: 200,
          headers: { "Content-Type": "application/x-ndjson" },
        });
      }),
    );
    renderPage();

    const card = await screen.findByRole("region", { name: "准备交给 Gus 鉴定" });
    const start = within(card).getByRole("button", { name: "开始 Gus 鉴定" });
    // F19-4-001: the no-gameplay-yet hint was removed.
    expect(screen.queryByText("尚未填写玩法字段。")).toBeNull();
    // T4D: nothing claims Gus is already looking, and the old meta line is gone.
    expect(screen.queryByText(copy.gusWaitingTitle)).toBeNull();
    expect(screen.queryByText(copy.gusWaitingMessage)).toBeNull();
    expect(screen.queryByText(/模式：问问 Gus；状态/)).toBeNull();
    expect(screen.getAllByRole("button", { name: copy.startGeneration })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: copy.fishingTitle })).toBeNull();

    fireEvent.click(within(card).getByRole("checkbox"));
    fireEvent.click(start);

    await waitFor(() => expect(bodies).toEqual([{ generatePreview: true }]));
    expect(await screen.findByRole("region", { name: copy.fishingTitle })).toBeVisible();
    expect(screen.queryByRole("region", { name: "准备交给 Gus 鉴定" })).toBeNull();
  });

  it.each([false, true])("starts Gus right away when the create page hands over, exactly once (StrictMode %s)", async (strict) => {
    const bodies: unknown[] = [];
    let generated = false;
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          generated
            ? askGusDraft({ status: "REVIEWABLE", revision: 3 })
            : askGusDraft({ status: "DRAFT", revision: 1, presentation: null, gameplay: null }),
        ),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", async ({ request }) => {
        bodies.push(await request.json());
        generated = true;
        return new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n{"type":"attempt.succeeded","attemptId":"a-1","draftRevision":3,"draft":{}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    function LocationState() {
      const location = useLocation();
      return <output data-testid="location-state">{`${location.pathname} ${JSON.stringify(location.state)}`}</output>;
    }
    const Wrapper = strict ? StrictMode : Fragment;
    render(
      <Wrapper>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter
            initialEntries={[{ pathname: "/drafts/draft-1", state: { generatePreview: true, autoStart: true } }]}
          >
            <Routes>
              <Route
                path="/drafts/:draftId"
                element={
                  <>
                    <AskGusReviewPage />
                    <LocationState />
                  </>
                }
              />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </Wrapper>,
    );

    expect(await screen.findByRole("button", { name: copy.fullRegenerate })).toBeVisible();
    if (!strict) {
      // The hand-over flag is consumed, so a refresh never starts a second round.
      // (Checked without StrictMode only; the app itself does not render in StrictMode.)
      // Router replacement can commit after the mocked generation finishes.
      await waitFor(() => {
        expect(screen.getByTestId("location-state")).toHaveTextContent('/drafts/draft-1 {"generatePreview":true}');
      });
    }
    // StrictMode's doubled effects still start exactly one round.
    expect(bodies).toEqual([{ generatePreview: true }]);
    expect(screen.queryByRole("region", { name: "准备交给 Gus 鉴定" })).toBeNull();
  });

  it("does not auto-start a draft that is already past DRAFT", async () => {
    const generateSpy = vi.fn(() => new Response(null, { status: 500 }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(askGusDraft({ status: "REVIEWABLE", revision: 3 })),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", generateSpy),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[{ pathname: "/drafts/draft-1", state: { autoStart: true } }]}>
          <Routes>
            <Route path="/drafts/:draftId" element={<AskGusReviewPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("button", { name: copy.fullRegenerate })).toBeVisible();
    expect(generateSpy).not.toHaveBeenCalled();
  });

  it("offers a cancel entry in the running banner for a GENERATING draft", async () => {
    const cancelSpy = vi.fn(() => new Response(null, { status: 202 }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(askGusDraft({ status: "GENERATING", revision: 3 })),
      ),
      http.post("/api/v1/drafts/:draft_id/cancel", cancelSpy),
    );
    renderPage();

    await screen.findByText(copy.generationInProgress);
    fireEvent.click(screen.getByRole("button", { name: copy.cancelGeneration }));

    await waitFor(() => expect(cancelSpy).toHaveBeenCalledTimes(1));
  });
});

describe("Tech Pack T9B waiting hub", () => {
  /** A first round whose stream the test drives line by line. */
  async function startStreamedRound() {
    let current: Record<string, unknown> = { status: "DRAFT", revision: 1, presentation: null, gameplay: null };
    const encoder = new TextEncoder();
    let push: (event: unknown) => void = () => undefined;
    let close: () => void = () => undefined;
    let opened = false;
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft(current))),
      http.post("/api/v1/drafts/:draft_id/generate", () => {
        current = { ...current, status: "GENERATING" };
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            push = (event) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
            close = () => controller.close();
            opened = true;
          },
        });
        return new Response(body, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
      }),
    );
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: copy.startGeneration }));
    await waitFor(() => expect(opened).toBe(true));
    push({ type: "attempt.started", attemptId: "a-1" });
    push({ type: "stage.started", stage: "INPUT_VALIDATION", ordinal: 1, total: 8 });
    push({ type: "stage.succeeded", stage: "INPUT_VALIDATION", ordinal: 1, total: 8 });
    push({ type: "stage.started", stage: "DISH_ANALYSIS", ordinal: 2, total: 8 });
    const finish = (outcome: "success" | "error") => {
      if (outcome === "success") {
        current = { status: "REVIEWABLE", revision: 3 };
        push({ type: "attempt.succeeded", attemptId: "a-1", draftRevision: 3, draft: {} });
      } else {
        current = { ...current, status: "FAILED" };
        push({
          type: "attempt.failed",
          attemptId: "a-1",
          error: {
            code: "PTS_GEN_LOW_CONFIDENCE",
            message: "图片识别置信度过低，请换一张更清晰的照片。",
            retryable: false,
            requestId: "req-1",
            recommendedAction: "",
          },
        });
      }
      close();
    };
    return { finish };
  }

  const scrolled: Element[] = [];
  const originalScroll = Element.prototype.scrollIntoView;
  beforeEach(() => {
    scrolled.length = 0;
    Element.prototype.scrollIntoView = function record(this: Element) {
      scrolled.push(this);
    };
  });
  afterEach(() => {
    Element.prototype.scrollIntoView = originalScroll;
  });

  it("shows one progress card, beside the river, while Gus works", async () => {
    await startStreamedRound();

    const hub = await screen.findByTestId("gus-waiting-hub");
    const progress = await within(hub).findByRole("region", { name: copy.generationProgressHeading });
    expect(progress).toHaveClass("generation-card--panel");
    await waitFor(() => expect(within(progress).getByText("13%")).toBeVisible());
    expect(within(hub).getByRole("region", { name: copy.fishingTitle })).toBeVisible();
    // Never a second, full-width progress banner.
    expect(screen.getAllByRole("region", { name: copy.generationProgressHeading })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: copy.cancelGeneration })).toHaveLength(1);
    expect(screen.queryByText(copy.generationInProgress)).toBeNull();
  });

  it("keeps the reattached status and its actions in the side column", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(askGusDraft({ status: "GENERATING", revision: 3 })),
      ),
    );
    renderPage();

    const hub = await screen.findByTestId("gus-waiting-hub");
    const side = hub.querySelector(".gus-waiting-hub__side") as HTMLElement;
    expect(within(side).getByText(copy.generationInProgress)).toBeVisible();
    expect(within(side).getByRole("button", { name: copy.refreshDraft })).toBeVisible();
    expect(screen.getAllByText(copy.generationInProgress)).toHaveLength(1);
  });

  it.each([
    ["success", "格斯已经鉴定好啦！", "结束钓鱼并查看结果", ".gus-layout"],
    ["error", "格斯鉴定遇到了一点问题", "结束钓鱼并查看原因", ".gus-result-panel > div"],
  ] as const)(
    "settles the side card on %s without cutting the cast, then goes straight there on request",
    async (outcome, title, action, target) => {
      const { finish } = await startStreamedRound();
      const hub = await screen.findByTestId("gus-waiting-hub");
      fireEvent.click(within(hub).getByRole("button", { name: copy.fishingCastButton }));
      const stage = within(hub).getByRole("button", { name: copy.fishingStageLabel });

      finish(outcome);

      expect(await within(hub).findByRole("status")).toHaveTextContent(title);
      expect(stage).toBeInTheDocument();
      expect(stage).toHaveAttribute("data-phase", "WAITING_BITE");
      expect(screen.queryByRole("region", { name: copy.generationProgressHeading })).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();

      fireEvent.click(within(hub).getByRole("button", { name: action }));

      expect(screen.queryByTestId("gus-waiting-hub")).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(scrolled).toEqual([document.querySelector(target)]);
      if (outcome === "success") {
        expect(await screen.findByRole("heading", { name: "南瓜汤" })).toBeVisible();
      } else {
        expect(screen.getByText("图片识别置信度过低，请换一张更清晰的照片。")).toBeVisible();
      }
    },
  );
});

describe("M13 Task 59 regeneration instructions", () => {
  it("shows the optional instruction box beside the full regenerate action", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
    );
    renderPage();

    const label = await screen.findByLabelText(
      copy.regenerationInstructionsLabel,
    );
    expect(label).not.toBeVisible();
    fireEvent.click(screen.getByText(copy.regenerationInstructionsLabel));
    expect(label).toBeVisible();
    expect(label).toHaveAttribute("placeholder", copy.regenerationInstructionsPlaceholder);
    expect(label).toHaveAttribute("maxlength", "500");
    expect(
      screen.getByRole("button", { name: copy.fullRegenerate }),
    ).toBeVisible();
    expect(screen.queryByText(/说明只作用于下一次完整重新生成/)).toBeNull();
  });

  it("submits the instruction as the generate body on full regeneration", async () => {
    const bodies: unknown[] = [];
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/generate", async ({ request }) => {
        try {
          bodies.push(await request.json());
        } catch {
          bodies.push({});
        }
        return new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n' +
            '{"type":"attempt.failed","attemptId":"a-1","error":{"code":"PTS_PROVIDER_UNAVAILABLE","message":"offline","retryable":true,"requestId":"r","recommendedAction":""}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    renderPage();

    const input = await screen.findByLabelText(
      copy.regenerationInstructionsLabel,
    );
    fireEvent.click(screen.getByText(copy.regenerationInstructionsLabel));
    fireEvent.change(input, {
      target: { value: "  鱼片切厚一点，摆成扇形。  " },
    });
    fireEvent.click(screen.getByRole("button", { name: copy.fullRegenerate }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      regenerationInstructions: "鱼片切厚一点，摆成扇形。",
      generatePreview: false,
    });
    // The instruction stays in the box after the failed round.
    expect(input).toHaveValue("  鱼片切厚一点，摆成扇形。  ");
  });

  it("clears a successful instruction before the next full regeneration", async () => {
    const bodies: unknown[] = [];
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/generate", async ({ request }) => {
        try {
          bodies.push(await request.json());
        } catch {
          bodies.push({});
        }
        return new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n' +
            '{"type":"attempt.succeeded","attemptId":"a-1","draftRevision":4,"draft":{}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    renderPage();

    const input = await screen.findByLabelText(copy.regenerationInstructionsLabel);
    fireEvent.click(screen.getByText(copy.regenerationInstructionsLabel));
    fireEvent.change(input, { target: { value: "鱼片切厚一点" } });
    fireEvent.click(screen.getByRole("button", { name: copy.fullRegenerate }));

    await waitFor(() => expect(input).toHaveValue(""));
    fireEvent.click(screen.getByRole("button", { name: copy.fullRegenerate }));

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies).toEqual([
      { regenerationInstructions: "鱼片切厚一点", generatePreview: false },
      { generatePreview: false },
    ]);
  });

  it("keeps new input when historical successful progress arrives later", async () => {
    let releaseProgress!: () => void;
    const delayedProgress = new Promise<void>((resolve) => {
      releaseProgress = resolve;
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.get("/api/v1/drafts/:draft_id/generation", async () => {
        await delayedProgress;
        return HttpResponse.json(
          successfulProgress({
            status: "SUCCEEDED",
            regenerationInstructions: "历史说明",
          }),
        );
      }),
    );
    renderPage();

    const input = await screen.findByLabelText(copy.regenerationInstructionsLabel);
    fireEvent.click(screen.getByText(copy.regenerationInstructionsLabel));
    fireEvent.change(input, { target: { value: "我刚输入的新要求" } });
    releaseProgress();

    await waitFor(() => expect(input).toHaveValue("我刚输入的新要求"));
  });

  it("keeps an empty input on the historical no-instruction restart", async () => {
    const bodies: unknown[] = [];
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/generate", async ({ request }) => {
        try {
          bodies.push(await request.json());
        } catch {
          bodies.push({});
        }
        return new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n' +
            '{"type":"attempt.succeeded","attemptId":"a-1","draftRevision":4,"draft":{}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    renderPage();

    fireEvent.click(
      await screen.findByRole("button", { name: copy.fullRegenerate }),
    );

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({ generatePreview: false });
  });

  it("continues a failed instructed round without restart and resends its body", async () => {
    const urls: string[] = [];
    const bodies: unknown[] = [];
    let calls = 0;
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/generate", async ({ request }) => {
        calls += 1;
        urls.push(request.url);
        try {
          bodies.push(await request.json());
        } catch {
          bodies.push({});
        }
        if (calls === 1) {
          return new Response(
            '{"type":"attempt.failed","attemptId":"a-1","error":{"code":"PTS_PROVIDER_UNAVAILABLE","message":"offline","retryable":true,"requestId":"r","recommendedAction":"RETRY_STAGE","details":{"progressSaved":true}}}\n',
            { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
          );
        }
        return new Response(
          '{"type":"attempt.started","attemptId":"a-2"}\n{"type":"stage.started","attemptId":"a-2","stage":"ICON_GENERATION_AND_NORMALIZATION","ordinal":7,"total":9}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    renderPage();

    const input = await screen.findByLabelText(copy.regenerationInstructionsLabel);
    fireEvent.click(screen.getByText(copy.regenerationInstructionsLabel));
    fireEvent.change(input, { target: { value: "鱼片切厚一点" } });
    fireEvent.click(screen.getByRole("button", { name: copy.fullRegenerate }));
    await screen.findByText(copy.generationProgressSaved);

    fireEvent.click(
      screen.getByRole("button", { name: copy.continueGeneration }),
    );
    await screen.findByText(copy.preparingNewResult);

    expect(calls).toBe(2);
    expect(new URL(urls[0]).searchParams.get("restart")).toBe("true");
    expect(new URL(urls[1]).searchParams.get("restart")).toBeNull();
    expect(bodies).toEqual([
      { regenerationInstructions: "鱼片切厚一点", generatePreview: false },
      { regenerationInstructions: "鱼片切厚一点", generatePreview: false },
    ]);
    expect(input).toHaveValue("鱼片切厚一点");
  });

  it("ignores a second full-regeneration click after the round starts", async () => {
    let calls = 0;
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
      http.post("/api/v1/drafts/:draft_id/generate", () => {
        calls += 1;
        return new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n{"type":"stage.started","attemptId":"a-1","stage":"DISH_ANALYSIS","ordinal":2,"total":9}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        );
      }),
    );
    renderPage();

    const button = await screen.findByRole("button", { name: copy.fullRegenerate });
    fireEvent.click(button);
    fireEvent.click(button);

    await screen.findByText(copy.preparingNewResult);
    expect(calls).toBe(1);
  });
});


it("uploads, replaces the failed draft in place and restarts with its preview flag", async () => {
  const calls: unknown[] = [];
  const failed = askGusDraft({ status: "FAILED", presentation: null, gameplay: null, visuals: null });
  server.use(
    http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(failed)),
    http.get("/api/v1/drafts/:draft_id/generation", () => HttpResponse.json(successfulProgress({
      status: "FAILED", generatePreview: true,
      error: { code: "PTS_GEN_LOW_CONFIDENCE", message: "retry", retryable: false, requestId: "r" },
    }))),
    http.post("/api/v1/assets/images", () => {
      calls.push("upload");
      return HttpResponse.json({ assetId: "new-photo" });
    }),
    http.post("/api/v1/drafts/draft-1/replace-photo", async ({ request }) => {
      calls.push(await request.json());
      return HttpResponse.json({ ...failed, status: "DRAFT", revision: 4,
        source: { ...source, originalImageAssetId: "new-photo" } });
    }),
    http.post("/api/v1/drafts/draft-1/generate", async ({ request }) => {
      calls.push([new URL(request.url).searchParams.get("restart"), await request.json()]);
      return new Response(new ReadableStream(), { headers: { "Content-Type": "application/x-ndjson" } });
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderPage(client);
  const choose = await screen.findByRole("button", { name: "更换照片重新鉴定" });
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  expect(input.accept).toBe("image/jpeg,image/png,image/webp");
  const click = vi.spyOn(input, "click");
  fireEvent.click(choose);
  expect(click).toHaveBeenCalledOnce();
  fireEvent.change(input, { target: { files: [new File(["x"], "plate.png", { type: "image/png" })] } });
  await waitFor(() => expect(calls).toEqual([
    "upload", { originalImageAssetId: "new-photo" }, ["true", { generatePreview: true }],
  ]));
  expect(client.getQueryData(["draft", "draft-1"])).toMatchObject({ revision: 4, status: "DRAFT" });
});

it("allows a replacement after reload without an attempt", async () => {
  server.use(http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(
    askGusDraft({ status: "FAILED", presentation: null, gameplay: null, visuals: null }),
  )));
  renderPage();
  expect(await screen.findByRole("button", { name: "更换照片" })).toBeVisible();
});

it("keeps the previous dish and error banner when replacement fails", async () => {
  server.use(
    http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
    http.get("/api/v1/drafts/:draft_id/generation", () => HttpResponse.json(successfulProgress({
      status: "FAILED", kind: "FULL_REGENERATE",
      error: { code: "PTS_PROVIDER_UNAVAILABLE", message: "offline", retryable: true, requestId: "r" },
    }))),
    http.post("/api/v1/assets/images", () => HttpResponse.json({ assetId: "new-photo" })),
    http.post("/api/v1/drafts/draft-1/replace-photo", () => HttpResponse.json({}, { status: 409 })),
  );
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: "更换照片" }));
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [new File(["x"], "plate.png", { type: "image/png" })] },
  });
  expect(await screen.findByText(copy.uploadFailed)).toBeVisible();
  expect(screen.getByText("offline").closest('[role="alert"]')).toBeVisible();
  expect(screen.getByText("南瓜汤")).toBeVisible();
});


it("shows the current quota on a result badge after the bonus arrives", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  server.use(
    http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(askGusDraft())),
    http.get("/api/v1/drafts/:draft_id/generation", () =>
      HttpResponse.json(successfulProgress({ trialUsed: true, trialRemaining: 0 })),
    ),
    http.get("/api/v1/settings/provider/trial", () => HttpResponse.json({ remaining: 1, limit: 3 })),
  );
  renderPage(client);
  expect(await screen.findByText(copy.trialUsageBadge.replace("{remaining}", "0"))).toBeVisible();
  client.setQueryData(["achievements"], {
    achievements: [{ id: "pelican_town_thank_you", unlocked: true, rewardBonusTrialQuota: 1 }],
  });
  expect(await screen.findByText(copy.trialUsageBadge.replace("{remaining}", "1"))).toBeVisible();
});
