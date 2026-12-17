import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { GenerationErrorEnvelope, GenerationStage } from "../../api/ndjson";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { resetGenerationStore } from "../generation/generationStore";
import type { GenerationPhase } from "../generation/useGeneration";
import { BlueprintEditorPage } from "./BlueprintEditorPage";

type UseGenerationOverride = {
  phase: GenerationPhase;
  currentStage: GenerationStage | null;
  succeededStages: GenerationStage[];
  totalStages: number | null;
  timing: { startedAt: string; finishedAt: string } | null;
  trialUsage: { remaining: number } | null;
  error: GenerationErrorEnvelope | null;
  begin: () => void;
  cancel: () => void;
};

const useGenerationOverride = vi.hoisted(() => ({
  current: null as UseGenerationOverride | null,
}));

vi.mock("../generation/useGeneration", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../generation/useGeneration")>();
  return {
    ...actual,
    useGeneration: (options: Parameters<typeof actual.useGeneration>[0]) => {
      const override = useGenerationOverride.current;
      if (override) {
        return override;
      }
      return actual.useGeneration(options);
    },
  };
});

const copy = catalogs["zh-CN"];

const server = setupServer();

const successfulProgress = {
  draftId: "draft-1",
  active: false,
  attempt: {
    attemptId: "a-1",
    draftId: "draft-1",
    kind: "BLUEPRINT_PREVIEW",
    sourceRevision: 1,
    status: "SUCCEEDED",
    currentStage: null,
    stages: [],
    totalStages: 6,
    startedAt: "2026-08-25T00:00:00.000Z",
    finishedAt: "2026-08-25T00:00:09.500Z",
    error: null,
  },
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  resetGenerationStore();
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  server.use(
    http.get("/api/v1/drafts/:draft_id/generation", () =>
      HttpResponse.json({ draftId: "draft-1", active: false, attempt: null }),
    ),
    http.get("/api/v1/pixel-studio/manifest", () =>
      HttpResponse.json({
        schemaVersion: 1,
        canvasSize: 16,
        recommendedPalette: ["#3B2313"],
        categories: [],
        unlockedStickers: [],
      }),
    ),
  );
});
afterEach(() => {
  useGenerationOverride.current = null;
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const provenance = {
  mode: "BLUEPRINT",
  authorityByField: {},
  visionModel: null,
  textModel: null,
  imageModel: null,
  promptVersions: {},
  generationSource: "USER_AUTHORED",
  canonicalDishSignature: null,
  cacheEligibility: false,
};

const source = { originalImageAssetId: "asset-1", contextText: null, language: "zh-CN" };

function blueprintDraft(overrides: Record<string, unknown> = {}) {
  return {
    draftId: "draft-1",
    mode: "BLUEPRINT",
    baseTemplateVersion: "blueprint-v1",
    status: "DRAFT",
    revision: 1,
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

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/drafts/draft-1"]}>
          <Routes>
            <Route path="/drafts/:draftId" element={<BlueprintEditorPage />} />
            <Route path="/cookbook/:dishId" element={<div>cookbook page</div>} />
            <Route path="/settings" element={<div>settings page</div>} />
            <Route path="/" element={<div>home page</div>} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

/** Tech Pack T5A: the dish form lives on step 2 of the blueprint wizard. */
async function openStep2({ advanced = false }: { advanced?: boolean } = {}) {
  // Works in either UI language: the second step tab, then the drawer summary.
  const stepTab = await waitFor(() => {
    const tab = document.querySelectorAll<HTMLButtonElement>(".blueprint-step-tab")[1];
    if (!tab) throw new Error("wizard not rendered yet");
    return tab;
  });
  fireEvent.click(stepTab);
  if (advanced) {
    // Internal name, tags, edibility, drink and buff sit in the collapsed drawer.
    const summary = await waitFor(() => {
      const element = document.querySelector<HTMLElement>(".blueprint-advanced > summary");
      if (!element) throw new Error("drawer not rendered yet");
      return element;
    });
    fireEvent.click(summary);
  }
}

describe("blueprint editor", () => {
  it("renders preview and icon assets through the asset endpoint", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          blueprintDraft({
            status: "REVIEWABLE",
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

  it("shows the persisted trial usage fact for a successful blueprint preview", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "REVIEWABLE" })),
      ),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json({
          ...successfulProgress,
          attempt: { ...successfulProgress.attempt, trialUsed: true, trialRemaining: 1 },
        }),
      ),
    );
    renderPage();
    await openStep2();

    expect(
      await screen.findByRole("status", {
        name: "本次使用了试用额度 · 还剩 1 次",
      }),
    ).toBeVisible();
  });

  it("clears the old trial fact when a blueprint preview update starts", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "STALE_PREVIEW" })),
      ),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json({
          ...successfulProgress,
          attempt: { ...successfulProgress.attempt, trialUsed: true, trialRemaining: 1 },
        }),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response(
          '{"type":"attempt.started","attemptId":"new-preview"}\n' +
            '{"type":"stage.started","stage":"INPUT_VALIDATION","ordinal":1,"total":6}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        ),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByRole("status", {
      name: "本次使用了试用额度 · 还剩 1 次",
    });
    fireEvent.click(screen.getByRole("button", { name: copy.updatePreview }));

    await screen.findByRole("button", { name: copy.updatingPreview });
    expect(screen.queryByText(/本次使用了试用额度/)).toBeNull();
  });

  it("shows only neutral persisted timing and never a Gus memory story", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "REVIEWABLE" })),
      ),
      http.get("/api/v1/drafts/:draft_id/generation", () =>
        HttpResponse.json(successfulProgress),
      ),
    );
    renderPage();
    await openStep2();

    expect(
      await screen.findByRole("status", { name: "本次生成用时 9.5 秒" }),
    ).toBeVisible();
    expect(screen.queryByText("Gus 的灵感")).toBeNull();
    expect(
      screen.queryByText(
        "嗯，这道菜声名远扬，我好像在哪吃过它。于是我灵感涌现，加快了我的鉴定速度。",
      ),
    ).toBeNull();
  });

  it("loads a blueprint draft into an editable form and saves with expectedRevision", async () => {
    const patchSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(blueprintDraft({ revision: 2 }));
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    const nameInput = screen.getByLabelText(copy.displayNameLabel);
    fireEvent.change(nameInput, { target: { value: "南瓜浓汤" } });
    fireEvent.click(screen.getByRole("button", { name: copy.saveDraft }));

    await waitFor(() => expect(patchSpy).toHaveBeenCalled());
    const request = patchSpy.mock.calls[0]?.[0]?.request as Request;
    const body = (await request.clone().json()) as {
      expectedRevision: number;
      presentation: { displayName: string };
    };
    expect(body.expectedRevision).toBe(1);
    expect(body.presentation.displayName).toBe("南瓜浓汤");
  });

  it("preserves an existing buff in the PATCH body", async () => {
    const patchSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(blueprintDraft({ revision: 2 }));
    });
    const withBuff = blueprintDraft({
      gameplay: {
        ...blueprintDraft().gameplay,
        buff: {
          id: "spicy",
          durationMinutes: 120,
          isDebuff: false,
          attributes: { speed: 1 },
        },
      },
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(withBuff)),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.click(screen.getByRole("button", { name: copy.saveDraft }));

    await waitFor(() => expect(patchSpy).toHaveBeenCalled());
    const request = patchSpy.mock.calls[0]?.[0]?.request as Request;
    const body = (await request.clone().json()) as {
      gameplay: { buff: { id: string } };
    };
    expect(body.gameplay.buff.id).toBe("spicy");
  });

  it("shows internal name and description validation without PATCH", async () => {
    const patchSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(blueprintDraft({ revision: 2 }));
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.change(screen.getByLabelText(copy.internalNameLabel), {
      target: { value: "bad-name" },
    });
    fireEvent.change(screen.getByLabelText(copy.descriptionLabel), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: copy.saveDraft }));

    expect(await screen.findByText(copy.internalNameFormatError)).toBeVisible();
    expect(screen.getByText(copy.descriptionRequiredError)).toBeVisible();
    expect(patchSpy).not.toHaveBeenCalled();
  });

  it("shows a stale preview banner when PATCH returns STALE_PREVIEW", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "REVIEWABLE" })),
      ),
      http.patch("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "STALE_PREVIEW", revision: 2 })),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.click(screen.getByRole("button", { name: copy.saveDraft }));

    expect(await screen.findByText(copy.stalePreviewTitle)).toBeVisible();
  });

  it("shows a conflict banner on 409 and refreshes the draft", async () => {
    const getSpy = vi
      .fn()
      .mockReturnValueOnce(HttpResponse.json(blueprintDraft({ revision: 1 })))
      .mockReturnValueOnce(HttpResponse.json(blueprintDraft({ revision: 2 })));
    server.use(
      http.get("/api/v1/drafts/:draft_id", getSpy),
      http.patch("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json({ error: { code: "PTS_STATE_REVISION_CONFLICT" } }, { status: 409 }),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.click(screen.getByRole("button", { name: copy.saveDraft }));

    expect(await screen.findByText(copy.revisionConflictTitle)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: copy.refreshDraft }));

    expect(await screen.findByText(/版本 2/)).toBeVisible();
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it("keeps a single close control and hides navigation for exactly one page of tags", async () => {
    const items = Array.from({ length: 20 }, (_, index) => ({ value: "标签" + index }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())),
      http.get("/api/v1/meta/tags", () => HttpResponse.json({ items, total: items.length })),
    );
    renderPage();
    await openStep2({ advanced: true });
    const tags = screen.getByRole("button", { name: copy.pickTags });
    expect(tags.parentElement).toHaveClass("blueprint-picker-row");
    expect(screen.getByRole("button", { name: copy.pickCategory }).parentElement).toHaveClass("blueprint-picker-row");
    fireEvent.click(tags);
    const dialog = screen.getByRole("dialog", { name: copy.pickTags });
    await within(dialog).findByRole("button", { name: "标签19" });
    expect(within(dialog).getByRole("button", { name: copy.pickClose })).toHaveTextContent("×");
    expect(dialog.querySelector(".pixel-modal__footer, .pager")).toBeNull();
    fireEvent.click(within(dialog).getByLabelText(copy.pickSearch));
    expect(dialog).toBeVisible();
    fireEvent.click(dialog.parentElement!);
    expect(dialog).not.toBeInTheDocument();
    fireEvent.click(tags);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps paging for longer lists and hides it when search narrows the list", async () => {
    const items = Array.from({ length: 21 }, (_, index) => ({ value: "分类" + index }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())),
      http.get("/api/v1/meta/categories", () => HttpResponse.json({ items, total: items.length })),
    );
    renderPage();
    await openStep2();
    fireEvent.click(screen.getByRole("button", { name: copy.pickCategory }));
    const dialog = screen.getByRole("dialog");
    const options = within(dialog);
    fireEvent.click(await options.findByRole("button", { name: copy.pickNext }));
    expect(options.getByRole("button", { name: "分类20" })).toBeVisible();
    expect(options.getByRole("button", { name: copy.pickPrev })).toBeEnabled();
    fireEvent.change(options.getByLabelText(copy.pickSearch), { target: { value: "分类12" } });
    expect(options.getByRole("button", { name: "分类12" })).toBeVisible();
    expect(dialog.querySelector(".pager")).toBeNull();
    fireEvent.click(options.getByRole("button", { name: copy.pickClose }));
    expect(dialog).not.toBeInTheDocument();
  });

  it("explains live recovery in a wooden sign on hover and keyboard focus", async () => {
    server.use(http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())));
    renderPage();
    await openStep2({ advanced: true });
    const help = screen.getByRole("button", { name: /饱腹度换算/ });
    expect(help).toHaveClass("pixel-help-sign");
    expect(help.closest(".field-label-row")).toHaveTextContent(copy.edibilityLabel);
    expect(document.querySelector(".stardew-signpost")).toBeNull();
    fireEvent.pointerEnter(help);
    const sign = screen.getByRole("tooltip");
    expect(sign).toHaveClass("stardew-signpost");
    expect(help).toHaveAttribute("aria-describedby", sign.id);
    expect(sign).toHaveTextContent("饱腹度换算");
    expect(sign).toHaveTextContent("能量 = ⌈饱腹度 × 2.5⌉");
    expect(sign).toHaveTextContent("生命 = ⌊能量 × 0.45⌋");
    expect(sign).toHaveTextContent("填 0 表示不可食用");
    expect(sign.querySelector(".game-ui-icon--energy")).toHaveStyle({ backgroundPosition: "0px -411px" });
    expect(sign.querySelector(".specific-icon--health")).toHaveStyle({ backgroundPosition: "-228px -684px" });
    for (const [input, energy, health] of [[30, 75, 33], [3, 8, 3], [0, 0, 0]]) {
      fireEvent.change(screen.getByLabelText(copy.edibilityLabel), { target: { value: String(input) } });
      expect(Array.from(sign.querySelectorAll("b"), (el) => el.textContent)).toEqual(["+" + energy, "+" + health]);
    }
    fireEvent.change(screen.getByLabelText(copy.edibilityLabel), { target: { value: "" } });
    expect(sign).not.toHaveTextContent("NaN");
    fireEvent.pointerLeave(help);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.focus(help);
    expect(screen.getByRole("tooltip")).toHaveTextContent("饱腹度换算");
    fireEvent.keyDown(help, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("selects ingredients from the ingredient picker modal", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ gameplay: null })),
      ),
      http.get("/api/v1/catalog/ingredients", () =>
        HttpResponse.json({
          catalogVersion: "stardew-1.6.15-v1",
          items: [{ itemId: "256", displayNameEn: "Tomato", displayNameZh: "西红柿" }],
          total: 1,
        }),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    fireEvent.click(screen.getByRole("button", { name: copy.pickIngredient }));
    const option = await screen.findByRole("button", { name: /西红柿/ });
    const picker = screen.getByRole("dialog", { name: copy.pickIngredient });
    expect(picker.querySelector(".pager, .pixel-modal__footer")).toBeNull();
    fireEvent.click(option);

    expect(await screen.findByText("西红柿")).toBeVisible();
    expect(screen.getByRole("img", { name: "西红柿" })).toHaveClass("game-object-icon");
  });

  it("picks a category and tags from their picker modals", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())),
      http.get("/api/v1/meta/categories", () =>
        HttpResponse.json({
          items: [{ value: "主菜" }, { value: "汤类" }],
          nextCursor: null,
          total: 2,
        }),
      ),
      http.get("/api/v1/meta/tags", () =>
        HttpResponse.json({
          items: [{ value: "家常" }, { value: "清淡" }],
          nextCursor: null,
          total: 2,
        }),
      ),
    );
    renderPage();
    await openStep2({ advanced: true });

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.click(screen.getByRole("button", { name: copy.pickCategory }));
    fireEvent.click(await screen.findByRole("button", { name: "主菜" }));
    expect(screen.getAllByText("主菜")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: copy.pickTags }));
    fireEvent.click(await screen.findByRole("button", { name: "家常" }));
    expect(
      await screen.findByRole("button", { name: "移除标签：家常" }),
    ).toBeVisible();
  });

  it("removes the selected category and allows choosing it again", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft()),
      ),
      http.get("/api/v1/meta/categories", () =>
        HttpResponse.json({
          items: [{ value: "主菜" }, { value: "汤类" }],
          nextCursor: null,
          total: 2,
        }),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.click(screen.getByRole("button", { name: "移除分类：汤类" }));

    expect(screen.getByText("—")).toBeVisible();
    expect(screen.queryByText("汤类")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: copy.pickCategory }));
    fireEvent.click(await screen.findByRole("button", { name: "主菜" }));

    expect(screen.getAllByText("主菜")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "移除分类：主菜" }),
    ).toBeVisible();
  });

  it("gives category and tag removal buttons clear English names", async () => {
    const english = catalogs["en-US"];
    window.localStorage.setItem(LOCALE_STORAGE_KEY, "en-US");
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft()),
      ),
    );
    renderPage();
    await openStep2({ advanced: true });

    await screen.findByDisplayValue("南瓜汤");
    expect(
      screen.getByRole("button", {
        name: english.removeCategoryAriaLabel.replace("{category}", "Soup"),
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", {
        name: english.removeTagAriaLabel.replace("{tag}", "fall"),
      }),
    ).toBeVisible();
    expect(screen.getAllByText("Soup")).toHaveLength(2);
  });

  it("lists English category/tag options and stores the canonical values", async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, "en-US");
    const patchSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(blueprintDraft({ revision: 2 }));
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          blueprintDraft({
            presentation: {
              ...blueprintDraft().presentation,
              categoryLabel: "",
              tags: [],
            },
          }),
        ),
      ),
      http.get("/api/v1/meta/categories", () =>
        HttpResponse.json({
          items: [{ value: "主菜" }, { value: "汤类" }],
          nextCursor: null,
          total: 2,
        }),
      ),
      http.get("/api/v1/meta/tags", () =>
        HttpResponse.json({
          items: [{ value: "家常" }, { value: "香辣" }],
          nextCursor: null,
          total: 2,
        }),
      ),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
    );
    renderPage();
    await openStep2({ advanced: true });

    await screen.findByDisplayValue("南瓜汤");
    expect(screen.queryByText("Soup")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Choose category" }));
    fireEvent.click(await screen.findByRole("button", { name: "Soup" }));
    expect(screen.getAllByText("Soup")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Choose tags" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Home-style" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Spicy" }));

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(patchSpy).toHaveBeenCalled());
    const request = patchSpy.mock.calls[0]?.[0]?.request as Request;
    const body = (await request.clone().json()) as {
      presentation: { categoryLabel: string; tags: string[] };
    };
    expect(body.presentation.categoryLabel).toBe("汤类");
    expect(body.presentation.tags).toEqual(["家常", "香辣"]);
  });

  it("filters meta options by English search text", async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, "en-US");
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft()),
      ),
      http.get("/api/v1/meta/tags", () =>
        HttpResponse.json({
          items: [
            { value: "家常" },
            { value: "香辣" },
            { value: "酸甜" },
          ],
          nextCursor: null,
          total: 3,
        }),
      ),
    );
    renderPage();
    await openStep2({ advanced: true });

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.click(screen.getByRole("button", { name: "Choose tags" }));
    expect(await screen.findByRole("button", { name: "Home-style" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Spicy" })).toBeVisible();

    const searchBox = screen.getByRole("textbox", { name: "Search…" });
    fireEvent.change(searchBox, { target: { value: "spicy" } });

    expect(screen.queryByRole("button", { name: "Home-style" })).toBeNull();
    expect(screen.getByRole("button", { name: "Spicy" })).toBeVisible();
  });

  it("keeps the remaining tags in order when one tag is removed", async () => {
    const patchSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(
        blueprintDraft({
          revision: 2,
          presentation: {
            ...blueprintDraft().presentation,
            tags: ["first", "third"],
          },
        }),
      );
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          blueprintDraft({
            presentation: {
              ...blueprintDraft().presentation,
              tags: ["first", "second", "third"],
            },
          }),
        ),
      ),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
    );
    renderPage();
    await openStep2({ advanced: true });

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.click(screen.getByRole("button", { name: "移除标签：second" }));

    expect(screen.getByText("first")).toBeVisible();
    expect(screen.queryByText("second")).toBeNull();
    expect(screen.getByText("third")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: copy.saveDraft }));
    await waitFor(() => expect(patchSpy).toHaveBeenCalled());
    const request = patchSpy.mock.calls[0]?.[0]?.request as Request;
    const body = (await request.clone().json()) as {
      presentation: { tags: string[] };
    };
    expect(body.presentation.tags).toEqual(["first", "third"]);
  });

  it("keeps category required after removing the selected category", async () => {
    const patchSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(blueprintDraft({ revision: 2 }));
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft()),
      ),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.click(screen.getByRole("button", { name: "移除分类：汤类" }));
    fireEvent.click(screen.getByRole("button", { name: copy.saveDraft }));

    expect(await screen.findByText(copy.requiredField)).toBeVisible();
    expect(patchSpy).not.toHaveBeenCalled();
  });

  it("shows an update preview action when STALE_PREVIEW and blocks accept", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "STALE_PREVIEW", revision: 2 })),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    expect(screen.getByRole("button", { name: copy.updatePreview })).toBeVisible();
    expect(screen.queryByRole("button", { name: copy.archiveDish })).toBeNull();
  });

  it("shows a generate preview action for DRAFT and completes first generation", async () => {
    const getSpy = vi
      .fn()
      .mockReturnValueOnce(
        HttpResponse.json(blueprintDraft({ status: "DRAFT", revision: 1 })),
      )
      .mockReturnValueOnce(
        HttpResponse.json(blueprintDraft({ status: "REVIEWABLE", revision: 2 })),
      );
    server.use(
      http.get("/api/v1/drafts/:draft_id", getSpy),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n{"type":"stage.started","stage":"INPUT_VALIDATION","ordinal":1,"total":6}\n{"type":"attempt.succeeded","attemptId":"a-1","draftRevision":2,"draft":{}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        ),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    expect(screen.getByRole("button", { name: copy.generatePreview })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: copy.generatePreview }));

    expect(await screen.findByRole("button", { name: copy.archiveDish })).toBeVisible();
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it("shows a generate preview action for READY drafts", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "READY", revision: 1 })),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    expect(screen.getByRole("button", { name: copy.generatePreview })).toBeVisible();
  });

  it("updates preview from STALE_PREVIEW and returns to REVIEWABLE", async () => {
    const getSpy = vi
      .fn()
      .mockReturnValueOnce(
        HttpResponse.json(blueprintDraft({ status: "STALE_PREVIEW", revision: 2 })),
      )
      .mockReturnValueOnce(
        HttpResponse.json(blueprintDraft({ status: "REVIEWABLE", revision: 3 })),
      );
    server.use(
      http.get("/api/v1/drafts/:draft_id", getSpy),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n{"type":"stage.started","stage":"INPUT_VALIDATION","ordinal":1,"total":6}\n{"type":"attempt.succeeded","attemptId":"a-1","draftRevision":3,"draft":{}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        ),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    fireEvent.click(screen.getByRole("button", { name: copy.updatePreview }));

    expect(await screen.findByRole("button", { name: copy.archiveDish })).toBeVisible();
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it("keeps STALE_PREVIEW when update preview fails", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "STALE_PREVIEW", revision: 2 })),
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
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    fireEvent.click(screen.getByRole("button", { name: copy.updatePreview }));

    expect(await screen.findByText("生成结果未通过校验。")).toBeVisible();
    expect(screen.getByRole("button", { name: copy.updatePreview })).toBeVisible();
    expect(screen.queryByRole("button", { name: copy.archiveDish })).toBeNull();
  });

  it("persists personal takeover before starting a replacement preview", async () => {
    const requestOrder: string[] = [];
    let generateCalls = 0;
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "STALE_PREVIEW", revision: 2 })),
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
        generateCalls += 1;
        requestOrder.push("generate");
        const body =
          generateCalls === 1
            ? JSON.stringify({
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
              }) + "\n"
            : '{"type":"attempt.started","attemptId":"a-2"}\n';
        return new Response(body, {
          status: 200,
          headers: { "Content-Type": "application/x-ndjson" },
        });
      }),
    );
    renderPage();
    await openStep2();

    fireEvent.click(await screen.findByRole("button", { name: copy.updatePreview }));
    fireEvent.click(
      await screen.findByRole("button", { name: copy.usePersonalProvider }),
    );

    await waitFor(() => expect(generateCalls).toBe(2));
    expect(requestOrder).toEqual([
      "generate",
      "preference:PERSONAL",
      "generate",
    ]);
  });

  it("cancels an update preview and stays recoverable", async () => {
    const cancelSpy = vi.fn(() => new Response(null, { status: 202 }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "STALE_PREVIEW", revision: 2 })),
      ),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response('{"type":"attempt.started","attemptId":"a-1"}\n', {
          status: 200,
          headers: { "Content-Type": "application/x-ndjson" },
        }),
      ),
      http.post("/api/v1/drafts/:draft_id/cancel", cancelSpy),
    );
    renderPage();
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    fireEvent.click(screen.getByRole("button", { name: copy.updatePreview }));

    fireEvent.click(screen.getByRole("button", { name: copy.cancelGeneration }));

    expect(await screen.findByText(copy.generationCancelled)).toBeVisible();
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: copy.updatePreview })).toBeVisible();
  });

  it("offers a retry generation entry for a FAILED draft", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "FAILED", revision: 1 })),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    expect(screen.getByRole("button", { name: copy.retryGeneration })).toBeVisible();
  });

  it("retries a FAILED draft back to REVIEWABLE", async () => {
    const getSpy = vi
      .fn()
      .mockReturnValueOnce(
        HttpResponse.json(blueprintDraft({ status: "FAILED", revision: 1 })),
      )
      .mockReturnValueOnce(
        HttpResponse.json(blueprintDraft({ status: "REVIEWABLE", revision: 2 })),
      );
    server.use(
      http.get("/api/v1/drafts/:draft_id", getSpy),
      http.post("/api/v1/drafts/:draft_id/generate", () =>
        new Response(
          '{"type":"attempt.started","attemptId":"a-1"}\n{"type":"stage.started","stage":"INPUT_VALIDATION","ordinal":1,"total":6}\n{"type":"attempt.succeeded","attemptId":"a-1","draftRevision":2,"draft":{}}\n',
          { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
        ),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    fireEvent.click(screen.getByRole("button", { name: copy.retryGeneration }));

    expect(await screen.findByRole("button", { name: copy.archiveDish })).toBeVisible();
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it("discards the draft after confirmation and navigates home", async () => {
    const discardSpy = vi.fn(() => new Response(null, { status: 204 }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "DRAFT", revision: 1 })),
      ),
      http.post("/api/v1/drafts/:draft_id/discard", discardSpy),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.discardDraft }));

    const dialog = screen.getByRole("dialog", { name: "放弃这张料理蓝图？" });
    fireEvent.click(within(dialog).getByRole("button", { name: copy.discardDraft }));
    await waitFor(() => expect(discardSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("home page")).toBeVisible();
  });

  it("does not discard when confirmation is cancelled", async () => {
    const discardSpy = vi.fn(() => new Response(null, { status: 204 }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "DRAFT", revision: 1 })),
      ),
      http.post("/api/v1/drafts/:draft_id/discard", discardSpy),
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: copy.discardDraft }));

    const dialog = screen.getByRole("dialog", { name: "放弃这张料理蓝图？" });
    fireEvent.click(within(dialog).getByRole("button", { name: copy.cancelDelete }));
    expect(discardSpy).not.toHaveBeenCalled();
    expect(screen.queryByText("home page")).toBeNull();
  });

  it("opens the existing discard confirmation from a trial service error", async () => {
    const discardSpy = vi.fn(() => new Response(null, { status: 204 }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "DRAFT", revision: 1 })),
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
    await openStep2();

    fireEvent.click(await screen.findByRole("button", { name: copy.generatePreview }));
    expect(await screen.findByText(copy.trialServiceUnavailable)).toBeVisible();

    fireEvent.click(
      screen.getByRole("button", { name: copy.discardDraftAndReturnHome }),
    );
    const dialog = screen.getByRole("dialog", { name: copy.discardBlueprintTitle });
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
        HttpResponse.json(blueprintDraft({ status: "DRAFT", revision: 1 })),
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
    await openStep2();

    fireEvent.click(await screen.findByRole("button", { name: copy.generatePreview }));
    fireEvent.click(
      await screen.findByRole("button", { name: copy.discardDraftAndReturnHome }),
    );
    const dialog = screen.getByRole("dialog", { name: copy.discardBlueprintTitle });
    fireEvent.click(within(dialog).getByRole("button", { name: copy.discardDraft }));

    await waitFor(() => expect(discardSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("home page")).toBeVisible();
  });

  it("keeps the page and shows the existing error when trial-error discard fails", async () => {
    const discardSpy = vi.fn(() =>
      HttpResponse.json({ error: { code: "PTS_DISCARD_FAILED" } }, { status: 503 }),
    );
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "DRAFT", revision: 1 })),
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
    await openStep2();

    fireEvent.click(await screen.findByRole("button", { name: copy.generatePreview }));
    fireEvent.click(
      await screen.findByRole("button", { name: copy.discardDraftAndReturnHome }),
    );
    const dialog = screen.getByRole("dialog", { name: copy.discardBlueprintTitle });
    fireEvent.click(within(dialog).getByRole("button", { name: copy.discardDraft }));

    await waitFor(() => expect(discardSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(copy.discardDraftFailed)).toBeVisible();
    expect(screen.getByText(copy.trialServiceUnavailable)).toBeVisible();
    expect(screen.getByRole("heading", { name: copy.editingBlueprint })).toBeVisible();
    expect(screen.queryByText("home page")).toBeNull();
  });

  it("does not expose a retry entry for a REVIEWABLE blueprint on generation error", async () => {
    // The backend has no generation action for a REVIEWABLE blueprint (it must
    // first be edited into STALE_PREVIEW), so a GenerationError must not offer
    // a retry button that would 409.
    useGenerationOverride.current = {
      phase: "error",
      currentStage: null,
      succeededStages: [],
      totalStages: null,
      timing: null,
      trialUsage: null,
      error: {
        code: "PTS_GEN_VALIDATION_FAILED",
        message: "生成结果未通过校验。",
        retryable: false,
        requestId: "req-1",
        recommendedAction: "",
      },
      begin: vi.fn(),
      cancel: vi.fn(),
    };
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "REVIEWABLE", revision: 2 })),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByText(copy.editingBlueprint);
    expect(screen.getByText("生成结果未通过校验。")).toBeVisible();
    expect(screen.queryByRole("button", { name: copy.retryGeneration })).toBeNull();
  });

  // --- Tech Pack T3: Pelican Blueprint Studio -------------------------------

  function paintCell(x: number, y: number) {
    fireEvent.click(screen.getByRole("button", { name: copy.blueprintStep1 }));
    const cell = document.querySelector<HTMLElement>(`.pixel-cell[data-x="${x}"][data-y="${y}"]`);
    if (!cell) {
      throw new Error("pixel cell missing");
    }
    expect(cell).toBeVisible();
    fireEvent.pointerDown(cell);
    fireEvent.pointerUp(window);
    fireEvent.click(screen.getByRole("button", { name: copy.blueprintNextStep }));
  }

  it("uses the Pelican Blueprint Studio header without Joja branding", async () => {
    server.use(http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())));
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "鹈鹕镇料理制图台" })).toBeVisible();
    expect(document.querySelector(".eyebrow")).toBeNull();
    expect(document.body.textContent ?? "").not.toMatch(/joja/i);
    // A draft with saved fields opens on step 2; step 1 holds the canvas.
    fireEvent.click(screen.getByRole("button", { name: copy.blueprintStep1 }));
    expect(screen.getByRole("group", { name: copy.pixelCanvasLabel })).toBeVisible();
  });

  it("saves, then applies the pixel icon as a 0-token local preview", async () => {
    const patchSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(blueprintDraft({ revision: 2 }));
    });
    const localSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(
        blueprintDraft({
          status: "REVIEWABLE",
          revision: 3,
          visuals: {
            visualBrief: "local",
            previewAssetId: "preview-local",
            iconSourceAssetId: "icon-local",
            icon16AssetId: "icon-local",
            sourceRevision: 3,
            promptVersion: "local-pixel-studio-v1",
          },
        }),
      );
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
      http.post("/api/v1/drafts/:draft_id/blueprint/local-visuals", localSpy),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    const apply = screen.getByRole("button", { name: copy.applyLocalVisuals });
    expect(apply).toBeDisabled();
    fireEvent.pointerEnter(apply);
    expect(screen.getByRole("tooltip")).toHaveTextContent(copy.localVisualsNeedIcon);
    fireEvent.pointerLeave(apply);

    paintCell(4, 4);
    const saveIcon = screen.getByRole("button", { name: copy.applyLocalVisuals });
    expect(saveIcon).toBeEnabled();
    fireEvent.click(saveIcon);

    await waitFor(() => expect(localSpy).toHaveBeenCalled());
    expect(patchSpy).toHaveBeenCalledTimes(1);
    const request = localSpy.mock.calls[0]?.[0]?.request as Request;
    const body = (await request.clone().json()) as {
      expectedRevision: number;
      icon16PngBase64: string;
      language: string;
    };
    expect(body.expectedRevision).toBe(2);
    expect(body.language).toBe("zh-CN");
    expect(atob(body.icon16PngBase64).slice(1, 4)).toBe("PNG");
    expect(await screen.findByRole("button", { name: copy.archiveDish })).toBeEnabled();
    expect(screen.getByRole("img", { name: "南瓜汤预览" })).toHaveAttribute(
      "src",
      "/api/v1/assets/preview-local",
    );
  });

  it("applies local visuals to a FAILED draft without patching it", async () => {
    const patchSpy = vi.fn(() => HttpResponse.json(blueprintDraft({ revision: 2 })));
    const localSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(blueprintDraft({ status: "REVIEWABLE", revision: 5 }));
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(blueprintDraft({ status: "FAILED", revision: 4 })),
      ),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
      http.post("/api/v1/drafts/:draft_id/blueprint/local-visuals", localSpy),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    paintCell(0, 0);
    fireEvent.click(screen.getByRole("button", { name: copy.applyLocalVisuals }));

    await waitFor(() => expect(localSpy).toHaveBeenCalled());
    expect(patchSpy).not.toHaveBeenCalled();
    const request = localSpy.mock.calls[0]?.[0]?.request as Request;
    expect(((await request.clone().json()) as { expectedRevision: number }).expectedRevision).toBe(4);
  });

  it("shows hard gameplay errors inline and blocks local preview and accept", async () => {
    const localSpy = vi.fn(() => HttpResponse.json(blueprintDraft()));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          blueprintDraft({
            status: "REVIEWABLE",
            visuals: { previewAssetId: "preview-1", icon16AssetId: "icon-1" },
            gameplay: {
              ...blueprintDraft().gameplay,
              sellPrice: 0,
              buff: {
                id: "too_fast",
                durationMinutes: 125,
                isDebuff: false,
                attributes: { speed: 11 },
              },
            },
          }),
        ),
      ),
      http.post("/api/v1/drafts/:draft_id/blueprint/local-visuals", localSpy),
    );
    renderPage();

    expect(await screen.findByText(copy.sellPriceOutOfBounds)).toBeVisible();
    expect(screen.getByText(copy.hardValidationBlocking)).toBeVisible();
    expect(screen.getByText(copy.buffDurationInvalid)).toBeVisible();
    expect(screen.getByText("速度需在 0–10 之间。")).toBeVisible();
    expect(screen.getByLabelText(copy.sellPriceLabel)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: copy.archiveDish })).toBeDisabled();
    paintCell(1, 1);
    expect(screen.getByRole("button", { name: copy.applyLocalVisuals })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(copy.sellPriceLabel), { target: { value: "120" } });
    fireEvent.change(screen.getByLabelText(copy.buffDurationLabel), { target: { value: "120" } });
    fireEvent.change(screen.getByLabelText(copy.buffAttributeLabels.speed), {
      target: { value: "2" },
    });
    await waitFor(() =>
      expect(screen.queryByText(copy.hardValidationBlocking)).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: copy.applyLocalVisuals })).toBeEnabled();
    expect(localSpy).not.toHaveBeenCalled();
  });

  it("adds and removes a buff in the PATCH body", async () => {
    const patchSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(blueprintDraft({ revision: 2 }));
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    fireEvent.click(screen.getByRole("button", { name: copy.addBuff }));
    fireEvent.change(screen.getByLabelText(copy.buffAttributeLabels.maxStamina), {
      target: { value: "200" },
    });
    fireEvent.click(screen.getByRole("button", { name: copy.saveDraft }));

    await waitFor(() => expect(patchSpy).toHaveBeenCalled());
    const request = patchSpy.mock.calls[0]?.[0]?.request as Request;
    const body = (await request.clone().json()) as {
      gameplay: { buff: { durationMinutes: number; attributes: Record<string, number> } };
    };
    expect(body.gameplay.buff.durationMinutes).toBe(120);
    expect(body.gameplay.buff.attributes.maxStamina).toBe(200);
    expect(body.gameplay.buff.attributes.speed).toBe(1);
  });

  it("caps blueprint ingredients at five kinds", async () => {
    const five = ["24", "188", "190", "192", "248"].map((itemId) => ({
      itemId,
      displayName: `Item ${itemId}`,
      quantity: 1,
      mappingReason: "catalog selection",
      catalogVersion: "stardew-1.6.15-v1",
    }));
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          blueprintDraft({ gameplay: { ...blueprintDraft().gameplay, ingredients: five } }),
        ),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    expect(screen.getByRole("button", { name: copy.pickIngredient })).toBeDisabled();
    expect(screen.getByText(copy.ingredientLimitReached)).toBeVisible();
  });

  it("explains a backend gameplay rejection next to the local preview button", async () => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft())),
      http.patch("/api/v1/drafts/:draft_id", () => HttpResponse.json(blueprintDraft({ revision: 2 }))),
      http.post("/api/v1/drafts/:draft_id/blueprint/local-visuals", () =>
        HttpResponse.json(
          {
            error: {
              code: "PTS_BLUEPRINT_GAMEPLAY_INVALID",
              message: "invalid",
              details: { issueCodes: "PTS_VALIDATION_INGREDIENT_NOT_USABLE" },
              retryable: false,
            },
          },
          { status: 422 },
        ),
      ),
    );
    renderPage();
    await openStep2();

    await screen.findByDisplayValue("南瓜汤");
    paintCell(3, 3);
    fireEvent.click(screen.getByRole("button", { name: copy.applyLocalVisuals }));

    expect(await screen.findByText(copy.localVisualsGameplayInvalid)).toBeVisible();
  });

  it.each([
    ["DRAFT", null],
    ["REVIEWABLE", { previewAssetId: null, icon16AssetId: "icon-1", iconSourceAssetId: "icon-1" }],
  ] as const)("offers no AI preview for a pixel-only blueprint (%s)", async (status, visuals) => {
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          blueprintDraft({
            status,
            source: { ...source, originalImageAssetId: null },
            // A fresh DRAFT has no saved fields yet; the REVIEWABLE one is a saved dish.
            ...(visuals ? {} : { presentation: null, gameplay: null }),
            visuals,
          }),
        ),
      ),
    );
    renderPage();
    // T5A: a draft without an icon opens on step 1; one with an icon on step 2.
    if (!visuals) {
      expect(await screen.findByRole("button", { name: copy.blueprintNextStep })).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: copy.blueprintNextStep }));
    }

    expect(await screen.findByRole("region", { name: copy.dishStats })).toBeVisible();
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.queryByRole("button", { name: copy.generatePreview })).toBeNull();
    expect(screen.queryByRole("button", { name: copy.generateBlueprintAttributePreview })).toBeNull();
    expect(screen.queryByText(/修改字段后，保存像素图标/)).toBeNull();
    expect(screen.getByRole("button", { name: copy.applyLocalVisuals })).toBeInTheDocument();
    if (visuals) {
      expect(screen.getByRole("img", { name: copy.blueprintIconPreviewTitle })).toHaveAttribute(
        "src",
        "/api/v1/assets/icon-1",
      );
    } else {
      expect(screen.queryByRole("img", { name: copy.blueprintIconPreviewTitle })).toBeNull();
      expect(screen.queryByRole("region", { name: /南瓜汤/ })).toBeNull();
    }
  });

  it("walks through the two-step wizard with valid defaults for a fresh blueprint", async () => {
    const bodies: Array<Record<string, Record<string, unknown>>> = [];
    const patchSpy = vi.fn(async ({ request }: { request: Request }) => {
      const body = (await request.json()) as Record<string, Record<string, unknown>>;
      bodies.push(body);
      return HttpResponse.json(
        blueprintDraft({
          status: "READY",
          revision: 2,
          presentation: { ...(body.presentation as object), gusComment: null },
        }),
      );
    });
    server.use(
      http.get("/api/v1/drafts/:draft_id", () =>
        HttpResponse.json(
          blueprintDraft({
            status: "DRAFT",
            source: { ...source, originalImageAssetId: null },
            presentation: null,
            gameplay: null,
            visuals: null,
          }),
        ),
      ),
      http.patch("/api/v1/drafts/:draft_id", patchSpy),
    );
    const { container } = renderPage();

    // Step 1 · draw: the canvas and its icon tools, no form yet.
    expect(await screen.findByRole("button", { name: copy.blueprintNextStep })).toBeVisible();
    expect(screen.getByRole("button", { name: copy.pixelToolBrush })).toBeVisible();
    expect(screen.getByRole("button", { name: copy.blueprintStep1 })).toHaveAttribute("aria-current", "step");
    expect(screen.queryByLabelText(copy.displayNameLabel)).toBeNull();
    expect(screen.queryByText("导入本地小图")).toBeNull();
    fireEvent.pointerDown(container.querySelector('.pixel-cell[data-x="5"][data-y="6"]') as Element);
    fireEvent.click(screen.getByRole("button", { name: copy.blueprintNextStep }));

    // Step 2 · confirm: the live icon, prefilled valid values, advanced fields tucked away.
    expect(await screen.findByRole("button", { name: copy.blueprintBackToIcon })).toBeVisible();
    expect(screen.getByRole("img", { name: copy.blueprintIconPreviewTitle }).getAttribute("src")).toMatch(
      /^data:image\/png;base64,/,
    );
    expect(screen.getByLabelText(copy.displayNameLabel)).toHaveValue("我的新料理");
    expect(screen.getAllByText("家常")).toHaveLength(2);
    expect(screen.getByLabelText(copy.descriptionLabel)).not.toHaveValue("");
    expect(screen.getByText(/大麦粉/)).toBeVisible();
    expect(screen.getByText(/牛奶/)).toBeVisible();
    expect(screen.getByLabelText(copy.sellPriceLabel)).toHaveValue(180);
    expect(screen.queryByText(copy.hardValidationBlocking)).toBeNull();
    const drawer = container.querySelector("details.blueprint-advanced") as HTMLDetailsElement;
    expect(drawer.open).toBe(false);
    expect(screen.getByLabelText(copy.edibilityLabel)).not.toBeVisible();

    // The internal name follows the dish name until it is edited by hand.
    fireEvent.change(screen.getByLabelText(copy.displayNameLabel), { target: { value: "Maple Pancakes" } });
    expect(screen.getByLabelText(copy.internalNameLabel)).toHaveValue("MaplePancakes");

    fireEvent.click(screen.getByRole("button", { name: copy.saveDraft }));
    await waitFor(() => expect(patchSpy).toHaveBeenCalledTimes(1));
    const [saved] = bodies;
    expect(saved.presentation).toMatchObject({
      displayName: "Maple Pancakes",
      internalName: "MaplePancakes",
      categoryLabel: "家常",
    });
    expect(saved.gameplay).toMatchObject({ sellPrice: 180, recovery: { edibility: 45 } });
    expect((saved.gameplay.ingredients as Array<{ itemId: string }>).map((item) => item.itemId)).toEqual([
      "246",
      "184",
    ]);

    // ← back to the icon keeps the drawing.
    fireEvent.click(screen.getByRole("button", { name: copy.blueprintBackToIcon }));
    expect(container.querySelector('.pixel-cell[data-x="5"][data-y="6"]')).toHaveAttribute("data-color", "#3B2313");
  });
});
