import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { CookbookPage } from "./CookbookPage";

const copy = catalogs["zh-CN"];
const server = setupServer();

const badges = [
  ["reward-golden-star", "垂钓金星奖章", 150],
  ["reward-pearl-glaze", "珠光糖珠点缀", 350],
  ["reward-iridium-sparkle", "铱星紫晶星辉", 600],
  ["reward-legend-crown", "传说主厨金冠", 1200],
] as const;

function shopView(balance: number, owned: string[]) {
  return {
    goldBalance: balance,
    totalGoldEarned: 980,
    goldSpent: 980 - balance,
    totalFishCaught: 6,
    caughtSpeciesIds: ["sunfish", "carp", "pufferfish"],
    speciesCatchCounts: { sunfish: 3, carp: 2, pufferfish: 1 },
    items: badges.map(([stickerId, labelZh, priceGold]) => ({
      stickerId,
      labelZh,
      labelEn: stickerId,
      descriptionZh: `${labelZh}的说明`,
      descriptionEn: "desc",
      spriteUrl: `/api/v1/pixel-studio/sprites/stickers/${stickerId}`,
      priceGold,
      owned: owned.includes(stickerId),
      canAfford: !owned.includes(stickerId) && balance >= priceGold,
    })),
  };
}

let shop = shopView(400, ["reward-iridium-sparkle"]);
let purchases: string[] = [];

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  shop = shopView(400, ["reward-iridium-sparkle"]);
  purchases = [];
  server.use(
    http.get("/api/v1/cookbook", () => HttpResponse.json({ items: [], nextCursor: null, total: 0 })),
    http.get("/api/v1/fishing/shop", () => HttpResponse.json(shop)),
    http.post("/api/v1/fishing/shop/purchase", async ({ request }) => {
      const { stickerId } = (await request.json()) as { stickerId: string };
      purchases.push(stickerId);
      const badge = badges.find(([id]) => id === stickerId);
      if (!badge) return HttpResponse.json({ error: { code: "PTS_FISHING_BADGE_NOT_FOUND" } }, { status: 404 });
      if (shop.goldBalance < badge[2]) {
        return HttpResponse.json({ error: { code: "PTS_FISHING_INSUFFICIENT_GOLD" } }, { status: 409 });
      }
      const owned = [...shop.items.filter((item) => item.owned).map((item) => item.stickerId), stickerId];
      shop = shopView(shop.goldBalance - badge[2], owned);
      return HttpResponse.json({
        purchasedStickerId: stickerId,
        shop,
        stats: { schemaVersion: 2, goldBalance: shop.goldBalance },
      });
    }),
  );
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderCookbook(entry = "/cookbook?tab=fishing") {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/cookbook" element={<CookbookPage />} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe("Cookbook fish codex & Willy's shop", () => {
  it("keeps the dishes tab as the default and switches to the codex", async () => {
    renderCookbook("/cookbook");
    expect(screen.getByRole("tab", { name: new RegExp(copy.cookbookTabDishes) })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText(copy.codexFishTitle)).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: new RegExp(copy.cookbookTabFishing) }));

    expect(screen.getByRole("tab", { name: new RegExp(copy.cookbookTabFishing) })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText(copy.codexFishTitle)).toBeInTheDocument();
  });

  it("shows caught fish in colour, unknown fish as silhouettes, and owned badges", async () => {
    renderCookbook();
    const codex = (await screen.findByText(copy.codexFishTitle)).closest("section") as HTMLElement;

    const sunfish = within(codex).getByRole("listitem", { name: "太阳鱼" });
    expect(sunfish).toHaveClass("is-caught");
    expect(sunfish).toHaveTextContent("×3 · 30G");
    expect(sunfish).not.toHaveTextContent(copy.codexFishNotes.sunfish);
    fireEvent.pointerEnter(sunfish.querySelector("img") as Element);
    expect(screen.getByRole("tooltip")).toHaveTextContent(copy.codexFishNotes.sunfish);
    fireEvent.pointerLeave(sunfish.querySelector("img") as Element);
    const unknown = within(codex).getAllByRole("listitem", { name: copy.codexUnknownFish });
    expect(unknown).toHaveLength(5);
    expect(unknown[0]).toHaveClass("is-unknown");
    expect(unknown[0]).toHaveTextContent("???");

    const summary = screen.getByRole("region", { name: copy.codexBadgesTitle });
    expect(screen.getByRole("tab", { name: /鱼获图鉴/ })).toHaveTextContent("3/8");
    expect(summary).toHaveTextContent("1 / 4");
    expect(summary).toHaveTextContent("400G");

    const badgesSection = screen.getByText(copy.codexBadgesTitle).closest("section") as HTMLElement;
    expect(within(badgesSection).getByText("铱星紫晶星辉")).toBeInTheDocument();
    expect(within(badgesSection).getByRole("link", { name: copy.codexUseInBlueprint })).toHaveAttribute("href", "/create?mode=blueprint");
  });

  it("trades gold for a badge in Willy's shop and updates the balance at once", async () => {
    renderCookbook();
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(copy.willyShopTitle) }));
    const dialog = screen.getByRole("dialog", { name: copy.willyShopTitle });

    expect(within(dialog).getByRole("img", { name: copy.willyPortraitAlt })).toBeInTheDocument();
    expect(within(dialog).getByTestId("willy-balance")).toHaveTextContent("400G");
    expect(within(dialog).getByText(copy.willyOwned)).toBeInTheDocument();
    // 600G and 1200G badges are out of reach: disabled with the gap shown.
    expect(within(dialog).getByRole("button", { name: copy.willyBuyLabel.replace("{name}", "传说主厨金冠").replace("{price}", "1200") })).toBeDisabled();
    expect(within(dialog).getByText(copy.willyShortBy.replace("{gold}", "800"))).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole("button", { name: copy.willyBuyLabel.replace("{name}", "珠光糖珠点缀").replace("{price}", "350") }),
    );

    expect(await within(dialog).findByText(copy.willyBought.replace("{name}", "珠光糖珠点缀"))).toBeInTheDocument();
    expect(purchases).toEqual(["reward-pearl-glaze"]);
    expect(within(dialog).getByTestId("willy-balance")).toHaveTextContent("50G");
    expect(within(dialog).getAllByText(copy.willyOwned)).toHaveLength(2);
    expect(
      within(dialog).getByRole("button", { name: copy.willyBuyLabel.replace("{name}", "垂钓金星奖章").replace("{price}", "150") }),
    ).toBeDisabled();

    fireEvent.click(within(dialog).getByRole("button", { name: copy.pickClose }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const summary = screen.getByRole("region", { name: copy.codexBadgesTitle });
    expect(summary).toHaveTextContent("50G");
    expect(summary).toHaveTextContent("2 / 4");
  });

  it("explains a refused trade without changing the wallet", async () => {
    server.use(
      http.post("/api/v1/fishing/shop/purchase", () =>
        HttpResponse.json({ error: { code: "PTS_FISHING_INSUFFICIENT_GOLD" } }, { status: 409 }),
      ),
    );
    renderCookbook();
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(copy.willyShopTitle) }));
    const dialog = screen.getByRole("dialog", { name: copy.willyShopTitle });
    fireEvent.click(
      within(dialog).getByRole("button", { name: copy.willyBuyLabel.replace("{name}", "垂钓金星奖章").replace("{price}", "150") }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(copy.willyNotEnoughGold);
    expect(within(dialog).getByTestId("willy-balance")).toHaveTextContent("400G");
  });

  it("invites a new angler to the shop when no badge is owned yet", async () => {
    shop = shopView(0, []);
    renderCookbook();
    expect(await screen.findByText(copy.codexBadgesEmpty)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(copy.willyShopTitle) }));
    expect(screen.getByRole("dialog", { name: copy.willyShopTitle })).toBeInTheDocument();
  });
});
