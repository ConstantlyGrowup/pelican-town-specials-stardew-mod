import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { FishingBreakPage } from "./FishingBreakPage";
import type { Random } from "./fishingEngine";
import { FISHING_SHOP_QUERY_KEY, FISHING_STATS_QUERY_KEY, PIXEL_STUDIO_MANIFEST_QUERY_KEY } from "./fishingQueries";

// Canvas drawing is browser-only; the state machine under test is not.
vi.mock("./fishingRenderer", () => ({
  CANVAS_WIDTH: 368,
  CANVAS_HEIGHT: 96,
  createFishingRenderer: () => ({ draw: () => undefined }),
}));

const copy = catalogs["zh-CN"];
const server = setupServer();
const catches: Array<Record<string, unknown>> = [];
const purchases: string[] = [];
let shopGets = 0;

const baseStats = {
  schemaVersion: 1,
  totalFishCaught: 4,
  totalGoldEarned: 180,
  bestCatchGold: 65,
  bestCatchSpeciesId: "rainbow-trout",
  caughtSpeciesIds: ["rainbow-trout"],
  unlockedStickerIds: [],
  goldSpent: 0,
  goldBalance: 180,
  speciesCatchCounts: { "rainbow-trout": 4 } as Record<string, number>,
};

let ledger = structuredClone(baseStats);

function shopView() {
  const badge = {
    stickerId: "badge-river-medal",
    labelZh: "河畔奖章",
    labelEn: "River medal",
    descriptionZh: "钓鱼达人的证明。",
    descriptionEn: "Proof of a keen angler.",
    spriteUrl: "/assets/badge.png",
    priceGold: 150,
    owned: purchases.includes("badge-river-medal"),
    canAfford: ledger.goldBalance >= 150,
  };
  return {
    goldBalance: ledger.goldBalance,
    totalGoldEarned: ledger.totalGoldEarned,
    goldSpent: ledger.goldSpent,
    totalFishCaught: ledger.totalFishCaught,
    caughtSpeciesIds: ledger.caughtSpeciesIds,
    speciesCatchCounts: ledger.speciesCatchCounts,
    items: [badge],
  };
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  catches.length = 0;
  purchases.length = 0;
  shopGets = 0;
  ledger = structuredClone(baseStats);
  server.use(
    http.get("/api/v1/fishing/stats", () => HttpResponse.json(ledger)),
    http.get("/api/v1/fishing/shop", () => {
      shopGets += 1;
      return HttpResponse.json(shopView());
    }),
    http.post("/api/v1/fishing/catches", async ({ request }) => {
      const body = (await request.json()) as { speciesId: string; goldEarned: number };
      catches.push(body);
      const counts = { ...ledger.speciesCatchCounts } as Record<string, number>;
      counts[body.speciesId] = (counts[body.speciesId] ?? 0) + 1;
      ledger = {
        ...ledger,
        totalFishCaught: ledger.totalFishCaught + 1,
        totalGoldEarned: ledger.totalGoldEarned + body.goldEarned,
        goldBalance: ledger.goldBalance + body.goldEarned,
        caughtSpeciesIds: Array.from(new Set([...ledger.caughtSpeciesIds, body.speciesId])),
        speciesCatchCounts: counts,
      };
      return HttpResponse.json({ stats: ledger, newlyUnlockedStickerIds: [] });
    }),
    http.post("/api/v1/fishing/shop/purchase", async ({ request }) => {
      const body = (await request.json()) as { stickerId: string };
      purchases.push(body.stickerId);
      ledger = { ...ledger, goldSpent: ledger.goldSpent + 150, goldBalance: ledger.goldBalance - 150 };
      return HttpResponse.json({ shop: shopView(), stats: ledger });
    }),
  );
  // Only animation frames are faked, so React Query and MSW keep real timers.
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
});
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
});
afterAll(() => server.close());

/** Replays `values`, then 0.99 forever. */
function scripted(...values: number[]): Random {
  let index = 0;
  return () => (index < values.length ? values[index++] : 0.99);
}

/** Bite after 2.2 s, a Sunfish (new to this ledger), landed after ~6.3 s of holding for 30 G. */
const heldSunfish = () => scripted(0, 0, 0.5, 1);
const BITE_SECONDS = 2.3;
const LANDED_SECONDS = 6.6;

function renderPage(random: Random = heldSunfish()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const view = render(
    <QueryClientProvider client={client}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/fishing"]}>
          <FishingBreakPage random={random} />
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  );
  return { ...view, client, invalidate };
}

function advance(seconds: number) {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });
}

function stage(): HTMLElement {
  return screen.getByRole("button", { name: copy.fishingBreakStageLabel });
}

function codexCell(speciesId: string): HTMLElement {
  return document.querySelector(`.fishing-mini-codex__cell[data-species="${speciesId}"]`) as HTMLElement;
}

describe("FishingBreakPage (Tech Pack T6A2)", () => {
  it("opens straight onto the jetty: Abigail, the live river, the title and a cast button", async () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: copy.fishingBreakTitle })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("img", { name: copy.fishingAnglerAlt })).toBeInTheDocument();
    expect(stage()).toHaveAttribute("data-phase", "IDLE");
    expect(stage().querySelector("canvas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.fishingBreakCast })).toBeInTheDocument();
    expect(screen.getByTestId("fishing-mood")).toHaveTextContent(copy.fishingBreakMood.IDLE);
    expect(screen.getByText(copy.fishingBasketEmpty)).toBeInTheDocument();
    // The river animates from the first frame, without any "open" click.
    advance(0.5);
    expect(stage()).toHaveAttribute("data-phase", "IDLE");

    await waitFor(() => expect(screen.getByTestId("fishing-wallet")).toHaveTextContent("180G"));
    expect(screen.getByText(copy.fishingBasketLifetime.replace("{count}", "4"))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: copy.fishingMiniCodexFull })).toHaveAttribute("href", "/cookbook?tab=fishing");
    expect(document.querySelectorAll(".fishing-mini-codex__cell")).toHaveLength(8);
    expect(codexCell("rainbow-trout")).toHaveClass("is-caught");
    expect(codexCell("sunfish")).toHaveClass("is-unknown");
  });

  it("banks a catch: shared caches refresh, the basket fills, the codex cell lights up and gold grows", async () => {
    const { client, invalidate } = renderPage();
    await screen.findByText("180G");

    fireEvent.click(screen.getByRole("button", { name: copy.fishingBreakCast }));
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
    expect(screen.getByTestId("fishing-mood")).toHaveTextContent(copy.fishingBreakMood.WAITING_BITE);
    expect(screen.getByText(copy.fishingBreakControlsHint)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.fishingBreakCast })).toBeNull();
    advance(BITE_SECONDS);
    expect(stage()).toHaveAttribute("data-phase", "BITE_WINDOW");
    fireEvent.pointerDown(stage(), { button: 0 });
    expect(stage()).toHaveAttribute("data-phase", "REELING");
    advance(LANDED_SECONDS);
    fireEvent.pointerUp(stage(), { button: 0 });

    expect(stage()).toHaveAttribute("data-phase", "CAUGHT");
    expect(screen.getByTestId("fishing-mood")).toHaveTextContent(copy.fishingBreakMood.CAUGHT);
    expect(screen.getByTestId("fishing-result")).toHaveTextContent("太阳鱼");
    await waitFor(() => expect(catches).toEqual([{ speciesId: "sunfish", goldEarned: 30, perfect: false }]));

    // One ledger, three caches.
    await waitFor(() =>
      expect(client.getQueryData(FISHING_STATS_QUERY_KEY)).toMatchObject({ totalFishCaught: 5 }),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: FISHING_SHOP_QUERY_KEY });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: PIXEL_STUDIO_MANIFEST_QUERY_KEY });

    const basket = screen.getByTestId("fishing-basket");
    expect(within(basket).getByRole("listitem", { name: "太阳鱼，+30G" })).toBeInTheDocument();
    expect(screen.getByTestId("fishing-basket-stat")).toHaveTextContent("本轮 1 条 · +30G");
    await waitFor(() => expect(codexCell("sunfish")).toHaveClass("is-caught", "is-just-lit"));
    expect(within(codexCell("sunfish")).getByText("×1")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("fishing-wallet")).toHaveTextContent("210G"));
    expect(shopGets).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(copy.fishingBasketLifetime.replace("{count}", "5"))).toBeInTheDocument();

    // Cast again straight from the river.
    expect(screen.getByRole("button", { name: copy.fishingCastAgain })).toBeInTheDocument();
    fireEvent.pointerDown(stage(), { button: 0 });
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
  });

  it("casts with Space but leaves Space alone in a text field", () => {
    renderPage();
    const input = document.createElement("input");
    document.body.appendChild(input);
    const typed = new KeyboardEvent("keydown", { code: "Space", bubbles: true, cancelable: true });
    input.dispatchEvent(typed);
    expect(typed.defaultPrevented).toBe(false);
    expect(stage()).toHaveAttribute("data-phase", "IDLE");
    input.remove();

    fireEvent.keyDown(window, { code: "Space" });
    fireEvent.keyUp(window, { code: "Space" });
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
  });

  it("opens Willy's shop on the spot and trades gold for a badge", async () => {
    renderPage();
    const shopButton = await screen.findByRole("button", { name: copy.fishingBreakShop });
    await waitFor(() => expect(shopButton).toBeEnabled());

    fireEvent.click(shopButton);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("willy-balance")).toHaveTextContent("180G");
    fireEvent.click(within(dialog).getByRole("button", { name: /河畔奖章/ }));

    await waitFor(() => expect(purchases).toEqual(["badge-river-medal"]));
    await waitFor(() => expect(within(dialog).getByTestId("willy-balance")).toHaveTextContent("30G"));
    await waitFor(() => expect(screen.getByTestId("fishing-wallet")).toHaveTextContent("30G"));
  });

  it("stops the animation loop and releases Space after leaving the page", () => {
    const { unmount } = renderPage();
    advance(0.2);
    unmount();

    const raf = vi.spyOn(window, "requestAnimationFrame");
    advance(1);
    expect(raf).not.toHaveBeenCalled();

    const space = new KeyboardEvent("keydown", { code: "Space", bubbles: true, cancelable: true });
    window.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(false);
    raf.mockRestore();
  });
});
