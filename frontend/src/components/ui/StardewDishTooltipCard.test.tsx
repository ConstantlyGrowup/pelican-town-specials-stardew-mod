import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, beforeAll, expect, it } from "vitest";
import { BlueprintEditorPage } from "../../features/draft/BlueprintEditorPage";
import { catalogs } from "../../i18n/copy";

const copy = catalogs["zh-CN"];
const server = setupServer(
  http.get("/api/v1/drafts/d1", () => HttpResponse.json({
    draftId: "d1", revision: 1, mode: "BLUEPRINT", status: "DRAFT",
    source: { originalImageAssetId: null }, presentation: null, gameplay: null, visuals: null,
  })),
  http.get("/api/v1/drafts/d1/generation", () => HttpResponse.json({ draftId: "d1", active: false, attempt: null })),
  http.get("/api/v1/pixel-studio/manifest", () => HttpResponse.json({ categories: [], unlockedStickers: [], recommendedPalette: [] })),
  http.get("/api/v1/meta/categories", () => HttpResponse.json({
    items: [{ value: "汤类" }], nextCursor: null, total: 1,
  })),
  http.get("/api/v1/catalog/ingredients", () => HttpResponse.json({
    catalogVersion: "stardew-1.6.15-v1", total: 1,
    items: [{ itemId: "256", displayNameEn: "Tomato", displayNameZh: "西红柿" }],
  })),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());

it("updates the in-game card in step 2 immediately, before any save", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/drafts/d1"]}>
        <Routes><Route path="/drafts/:draftId" element={<BlueprintEditorPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: copy.blueprintNextStep }));
  const card = screen.getByRole("region", { name: "料理属性" });
  const stats = within(card);
  const edit = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  edit(copy.displayNameLabel, "日落汤");
  edit(copy.descriptionLabel, "一口黄昏。");
  edit(copy.sellPriceLabel, "525");
  fireEvent.click(screen.getByRole("button", { name: copy.pickCategory }));
  fireEvent.click(await screen.findByRole("button", { name: "汤类" }));
  expect(card).toHaveTextContent("汤类");
  expect(card).toHaveTextContent("日落汤");
  expect(card).toHaveTextContent("一口黄昏。");
  expect(card).toHaveTextContent("525G");
  expect(card).toHaveTextContent("+113");
  expect(card).toHaveTextContent("+50");
  fireEvent.click(screen.getByRole("button", { name: /移除.*牛奶/ }));
  expect(stats.queryByRole("img", { name: "牛奶" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: copy.pickIngredient }));
  fireEvent.click(await screen.findByRole("button", { name: /西红柿/ }));
  expect(stats.getByRole("img", { name: "西红柿" })).toHaveStyle({ width: "24px" });
  fireEvent.change(screen.getAllByLabelText(copy.ingredientQuantityLabel)[1], { target: { value: "4" } });
  expect(card).toHaveTextContent("× 4");
  fireEvent.click(screen.getByText(copy.blueprintAdvancedSettings));
  edit(copy.edibilityLabel, "3");
  expect(card).toHaveTextContent("+8");
  expect(card).toHaveTextContent("+3");
  fireEvent.click(screen.getByRole("button", { name: copy.addBuff }));
  edit(copy.buffDurationLabel, "90");
  edit(copy.buffAttributeLabels.speed, "2");
  expect(card).toHaveTextContent("速度 +2");
  expect(card).toHaveTextContent("90 分钟");
});
