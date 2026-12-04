import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { CreateDishPage } from "./CreateDishPage";

const copy = catalogs["zh-CN"];

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
const samples = [
  {
    sampleId: "sample_blue_hawaii",
    displayName: "蓝色夏威夷鸡尾酒",
    categoryLabel: "饮品",
    description: "清爽。",
    hasPreview: true,
    photoUrl: "/api/v1/onboarding/precached-samples/sample_blue_hawaii/photo",
  },
];
beforeEach(() => {
  server.use(
    http.get("/api/v1/onboarding/precached-samples", () => HttpResponse.json({ items: samples })),
  );
});
afterEach(() => {
  server.resetHandlers();
  window.localStorage.clear();
});
afterAll(() => server.close());

const assetView = {
  assetId: "asset-1",
  kind: "ORIGINAL_IMAGE",
  mediaType: "image/png",
  sha256: "a".repeat(64),
  byteSize: 10,
  createdAt: "2026-08-04T00:00:00Z",
  width: 8,
  height: 8,
};

const draftView = {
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
};

/** The draft route, echoing the navigation state the create page handed over. */
function DraftPageProbe() {
  const { state } = useLocation();
  return (
    <div>
      draft page
      <output data-testid="handover">{JSON.stringify(state ?? null)}</output>
    </div>
  );
}

function withQueries(node: ReactNode) {
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {node}
    </QueryClientProvider>
  );
}

function renderPage() {
  return render(withQueries(
    <MemoryRouter initialEntries={["/create"]}>
      <Routes>
        <Route path="/create" element={<CreateDishPage />} />
        <Route path="/drafts/:draftId" element={<DraftPageProbe />} />
      </Routes>
    </MemoryRouter>,
  ));
}

function renderPageWithLocale() {
  return render(withQueries(
    <LocaleProvider>
      <MemoryRouter initialEntries={["/create"]}>
        <Routes>
          <Route path="/create" element={<CreateDishPage />} />
          <Route path="/drafts/:draftId" element={<DraftPageProbe />} />
        </Routes>
      </MemoryRouter>
    </LocaleProvider>,
  ));
}

describe("create dish page", () => {
  it("explains that Blueprint starts from the original image only", () => {
    const { container } = renderPage();

    expect(container.querySelector('img[src="/assets/ui/gus-portrait-2.png"]')).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: copy.createBlueprint }));

    expect(screen.getByText(copy.blueprintFromOriginalOnly)).toBeVisible();
    expect(container.querySelector(".specific-icon--blueprint")).not.toBeNull();
  });

  it("uploads the image first, then creates the draft with only the assetId", async () => {
    const createSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(draftView);
    });
    server.use(
      http.post("/api/v1/assets/images", () => HttpResponse.json(assetView)),
      http.post("/api/v1/drafts", createSpy),
    );
    renderPage();

    const file = new File(["x"], "photo.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText(copy.uploadLabel), {
      target: { files: [file] },
    });
    const createButton = await screen.findByRole("button", {
      name: copy.createSubmitAskGus,
    });
    await waitFor(() => expect(createButton).toBeEnabled());
    fireEvent.click(createButton);

    expect(await screen.findByText(/draft page/)).toBeVisible();
    const request = createSpy.mock.calls[0]?.[0]?.request as Request;
    const body = (await request.clone().json()) as {
      mode: string;
      language: string;
      source: { originalImageAssetId: string };
    };
    expect(body.mode).toBe("ASK_GUS");
    expect(body.language).toBe("zh-CN");
    expect(body.source.originalImageAssetId).toBe("asset-1");
    // T4D: Ask Gus starts generating as soon as the draft page opens.
    expect(screen.getByTestId("handover")).toHaveTextContent('{"generatePreview":false,"autoStart":true}');
  });

  it("keeps Ask Gus behind a photo but lets a blueprint start without one", async () => {
    const createSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json({ ...draftView, source: { ...draftView.source, originalImageAssetId: null } });
    });
    server.use(http.post("/api/v1/drafts", createSpy));
    renderPage();

    expect(screen.getByRole("button", { name: "交给 Gus 鉴定" })).toBeDisabled();
    expect(screen.getByTestId("source-badge")).toHaveTextContent(copy.waitingForPhoto);
    expect(screen.getByText(copy.uploadLabel, { selector: "strong" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: copy.createBlueprint }));

    expect(screen.getByText("上传实物照片（可选）")).toBeInTheDocument();
    expect(screen.getByTestId("source-badge")).toHaveTextContent("0 Token 纯像素模式就绪");
    expect(screen.getByText(copy.blueprintPixelOnlyHint)).toBeVisible();
    const enter = screen.getByRole("button", { name: "进入蓝图工作台" });
    expect(enter).toHaveTextContent("进入蓝图工作台 →");
    expect(enter).toBeEnabled();
    fireEvent.click(enter);

    expect(await screen.findByText(/draft page/)).toBeVisible();
    const request = createSpy.mock.calls[0]?.[0]?.request as Request;
    const body = (await request.clone().json()) as {
      mode: string;
      source: { originalImageAssetId: string | null; contextText?: string };
    };
    expect(body.mode).toBe("BLUEPRINT");
    expect(body.source.originalImageAssetId).toBeNull();
    expect(screen.getByTestId("handover")).toHaveTextContent("null");
  });

  it("hides the pixel-only hint once a blueprint has its photo", async () => {
    server.use(http.post("/api/v1/assets/images", () => HttpResponse.json(assetView)));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: copy.createBlueprint }));
    fireEvent.change(screen.getByLabelText(copy.uploadLabel), {
      target: { files: [new File(["x"], "photo.png", { type: "image/png" })] },
    });

    expect(await screen.findByText(copy.uploadComplete)).toBeVisible();
    expect(screen.getByTestId("source-badge")).toHaveTextContent(copy.sourceReady);
    expect(screen.queryByText(copy.blueprintPixelOnlyHint)).toBeNull();
  });

  it("sends the current UI locale as the draft language", async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, "en-US");
    const en = catalogs["en-US"];
    const createSpy = vi.fn((info: { request: Request }) => {
      void info;
      return HttpResponse.json(draftView);
    });
    server.use(
      http.post("/api/v1/assets/images", () => HttpResponse.json(assetView)),
      http.post("/api/v1/drafts", createSpy),
    );
    renderPageWithLocale();

    const file = new File(["x"], "photo.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText(en.uploadLabel), {
      target: { files: [file] },
    });
    const createButton = await screen.findByRole("button", {
      name: en.createSubmitAskGus,
    });
    await waitFor(() => expect(createButton).toBeEnabled());
    fireEvent.click(createButton);

    await screen.findByText(/draft page/);
    const request = createSpy.mock.calls[0]?.[0]?.request as Request;
    const body = (await request.clone().json()) as { language: string };
    expect(body.language).toBe("en-US");
  });

  it("opens a 0-Token sample draft with the current preview choice", async () => {
    const createSpy = vi.fn();
    server.use(
      http.post(
        "/api/v1/onboarding/precached-samples/:sampleId/create-draft",
        async ({ request, params }) => {
          createSpy({ sampleId: params.sampleId, body: await request.json() });
          return HttpResponse.json({ ...draftView, draftId: "sample-draft", mode: "ASK_GUS" }, { status: 201 });
        },
      ),
    );
    renderPageWithLocale();
    const sample = await screen.findByRole("button", {
      name: copy.sampleTryLabel.replace("{name}", "蓝色夏威夷鸡尾酒"),
    });
    expect(screen.getByRole("heading", { name: copy.sampleStripTitle })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: copy.attributePreviewOption }));

    fireEvent.click(sample);

    expect(await screen.findByText(copy.sampleRevealBadge)).toBeInTheDocument();
    expect(await screen.findByText(/draft page/, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(createSpy).toHaveBeenCalledWith({
      sampleId: "sample_blue_hawaii",
      body: { language: "zh-CN", generatePreview: true },
    });
  });

  it("stays on the page and explains when a sample cannot open", async () => {
    server.use(
      http.post("/api/v1/onboarding/precached-samples/:sampleId/create-draft", () =>
        HttpResponse.json({ error: { code: "PTS_ONBOARDING_UNAVAILABLE" } }, { status: 503 }),
      ),
    );
    renderPageWithLocale();
    fireEvent.click(
      await screen.findByRole("button", { name: copy.sampleTryLabel.replace("{name}", "蓝色夏威夷鸡尾酒") }),
    );
    expect(await screen.findByText(copy.sampleFailed, undefined, { timeout: 3000 })).toBeInTheDocument();
  });
});
