import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, it } from "vitest";
import { App } from "./App";
import { AppProviders } from "./providers";
import { catalogs } from "../i18n/copy";

const copy = catalogs["zh-CN"];

const server = setupServer(
  // Tech Pack T7C: the app shell's achievement watcher takes its baseline.
  http.get("/api/v1/achievements", () =>
    HttpResponse.json({ unlockedCount: 0, totalCount: 8, achievements: [] }),
  ),
  // T5A: the title bar shows the two provider channel dots.
  http.get("/api/v1/settings/provider", () =>
    HttpResponse.json({ chatApiKeyConfigured: true, imageApiKeyConfigured: false }),
  ),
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

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

it("keeps the three tavern portals when there are no drafts", async () => {
  render(
    <AppProviders>
      <App />
    </AppProviders>,
  );
  expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName(copy.productName);
  expect(document.querySelectorAll(".home-portal-grid a")).toHaveLength(3);
  await waitFor(() => expect(document.querySelector(".home-drafts")).toBeNull());
});
