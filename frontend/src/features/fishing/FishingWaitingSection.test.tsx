import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import type { ReactElement } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { FishingWaitingSection } from "./FishingWaitingSection";
import type { Random } from "./fishingEngine";

// Canvas drawing is browser-only; the state machine under test is not.
vi.mock("./fishingRenderer", () => ({
  CANVAS_WIDTH: 368,
  CANVAS_HEIGHT: 96,
  createFishingRenderer: () => ({ draw: () => undefined }),
}));

const copy = catalogs["zh-CN"];
const server = setupServer();
const catches: Array<Record<string, unknown>> = [];
let unlockOnNextCatch: string[] = [];

const emptyStats = {
  schemaVersion: 1,
  totalFishCaught: 4,
  totalGoldEarned: 180,
  bestCatchGold: 65,
  bestCatchSpeciesId: "rainbow-trout",
  caughtSpeciesIds: ["sunfish", "rainbow-trout"],
  unlockedStickerIds: [],
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  catches.length = 0;
  unlockOnNextCatch = [];
  server.use(
    http.get("/api/v1/fishing/stats", () => HttpResponse.json(emptyStats)),
    http.post("/api/v1/fishing/catches", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      catches.push(body);
      const unlocked = unlockOnNextCatch;
      unlockOnNextCatch = [];
      return HttpResponse.json({
        stats: {
          ...emptyStats,
          totalFishCaught: emptyStats.totalFishCaught + catches.length,
          unlockedStickerIds: unlocked,
        },
        newlyUnlockedStickerIds: unlocked,
      });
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

/**
 * random() === 0: the bite comes after 1.2 s, the fish is a Sunfish, a
 * treasure chest (80 G) surfaces inside the resting bar, and the fish keeps
 * diving to the bottom where the green bar rests — an easy, perfect catch
 * after ~2.9 s of reeling: 38 G + 80 G.
 */
const easySunfish: Random = () => 0;

/**
 * random() === 0.9: a Pufferfish that never changes course, so it stays in
 * the resting bar: a perfect 250 G catch and no treasure.
 */
const calmPufferfish: Random = () => 0.9;

/** random() === 0.5: a Largemouth Bass that bites after 2.2 s. */
const bassAt: Random = () => 0.5;

type Props = Parameters<typeof FishingWaitingSection>[0];

function renderSection(props: Props) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (node: ReactElement) => (
    <QueryClientProvider client={client}>
      <LocaleProvider>{node}</LocaleProvider>
    </QueryClientProvider>
  );
  const view = render(wrap(<FishingWaitingSection {...props} />));
  return {
    ...view,
    update: (next: Props) => view.rerender(wrap(<FishingWaitingSection {...next} />)),
  };
}

function advance(seconds: number) {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });
}

function stage(): HTMLElement {
  return screen.getByRole("button", { name: copy.fishingStageLabel });
}

function castAndHook() {
  fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
  expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
  expect(screen.getByText(copy.fishingWaiting)).toBeInTheDocument();
  advance(1.3);
  expect(stage()).toHaveAttribute("data-phase", "BITE_WINDOW");
  expect(screen.getByText(copy.fishingBite)).toBeInTheDocument();
  fireEvent.pointerDown(stage(), { button: 0 });
  fireEvent.pointerUp(stage(), { button: 0 });
  expect(stage()).toHaveAttribute("data-phase", "REELING");
}

describe("FishingWaitingSection", () => {
  it("offers an optional cast button and the lifetime basket while Gus works", async () => {
    renderSection({ generating: true, resultReady: false, random: easySunfish });

    expect(screen.getByRole("region", { name: copy.fishingTitle })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.fishingCastButton })).toBeInTheDocument();
    expect(await screen.findByText("累计 4 条 · 180G")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders nothing when idle and never interrupts a player who did not fish", () => {
    const view = renderSection({ generating: true, resultReady: false, random: easySunfish });

    view.update({ generating: false, resultReady: true, random: easySunfish });

    expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(copy.fishingDishReadyBanner)).not.toBeInTheDocument();
  });

  it("lets the fish escape when the bite is missed", () => {
    renderSection({ generating: true, resultReady: false, random: easySunfish });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));

    advance(1.3 + 1.2);

    expect(stage()).toHaveAttribute("data-phase", "ESCAPED");
    expect(screen.getByText(copy.fishingMissedBite)).toBeInTheDocument();
    expect(catches).toHaveLength(0);
  });

  it("reels with Space and records a perfect catch with the treasure", async () => {
    renderSection({ generating: true, resultReady: false, random: easySunfish });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
    advance(1.3);

    fireEvent.keyDown(window, { code: "Space" });
    fireEvent.keyUp(window, { code: "Space" });
    expect(stage()).toHaveAttribute("data-phase", "REELING");
    advance(3.2);

    expect(stage()).toHaveAttribute("data-phase", "CAUGHT");
    expect(screen.getByText(copy.fishingPerfect)).toBeInTheDocument();
    expect(screen.getByText("宝箱 +80G")).toBeInTheDocument();
    await waitFor(() => expect(catches).toEqual([{ speciesId: "sunfish", goldEarned: 118, perfect: true }]));
    expect(await screen.findByText("累计 5 条 · 180G")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.fishingCastAgain })).toBeInTheDocument();
  });

  it("never cuts a cast short when the dish is served mid-reel, then celebrates the haul", async () => {
    const view = renderSection({ generating: true, resultReady: false, random: easySunfish });
    castAndHook();
    advance(0.5);
    const canvas = stage().querySelector("canvas");

    // Gus finishes while the fish is on the line.
    view.update({ generating: false, resultReady: true, random: easySunfish });

    expect(stage()).toHaveAttribute("data-phase", "REELING");
    // The very same stage keeps running: no remount, no blank canvas.
    expect(stage().querySelector("canvas")).toBe(canvas);
    expect(screen.getByRole("status")).toHaveTextContent(copy.fishingDishReadyBanner);
    expect(screen.getByRole("button", { name: copy.fishingShowDishNow })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    advance(1);
    expect(stage()).toHaveAttribute("data-phase", "REELING");

    // The cast ends naturally: the corner closes and the joint celebration opens.
    advance(2);
    const dialog = await screen.findByRole("dialog", { name: copy.fishingCelebrationTitle });
    expect(dialog).toHaveTextContent("本次钓到 1 条鱼");
    expect(dialog).toHaveTextContent("共赚 118G");
    expect(dialog).toHaveTextContent("最佳渔获：太阳鱼（118G）");
    expect(screen.queryByRole("button", { name: copy.fishingStageLabel })).not.toBeInTheDocument();
    await waitFor(() => expect(catches).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: copy.fishingCelebrationClose }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
  });

  it("shows the dish right away on request and stays quiet without a catch", () => {
    const onShowResult = vi.fn();
    const view = renderSection({ generating: true, resultReady: false, random: easySunfish, onShowResult });
    castAndHook();

    view.update({ generating: false, resultReady: true, random: easySunfish, onShowResult });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingShowDishNow }));

    expect(onShowResult).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    advance(4);
    expect(catches).toHaveLength(0);
  });

  it("celebrates earlier catches and new reward stickers when Gus finishes between casts", async () => {
    unlockOnNextCatch = ["reward-golden-star"];
    const view = renderSection({ generating: true, resultReady: false, random: calmPufferfish });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
    advance(3.1);
    fireEvent.pointerDown(stage(), { button: 0 });
    fireEvent.pointerUp(stage(), { button: 0 });
    advance(3.2);
    expect(stage()).toHaveAttribute("data-phase", "CAUGHT");
    expect(await screen.findByText("✨ 解锁菜品奖励贴纸：垂钓金星奖章")).toBeInTheDocument();

    view.update({ generating: false, resultReady: true, random: calmPufferfish });

    const dialog = await screen.findByRole("dialog", { name: copy.fishingCelebrationTitle });
    expect(dialog).toHaveTextContent("共赚 250G");
    expect(dialog).toHaveTextContent("✨ 新解锁菜品奖励贴纸：垂钓金星奖章");
    expect(screen.queryByText(copy.fishingDishReadyBanner)).not.toBeInTheDocument();
  });

  it("releases a held cast without a celebration when generation fails", () => {
    const view = renderSection({ generating: true, resultReady: false, random: easySunfish });
    castAndHook();

    view.update({ generating: false, resultReady: false, random: easySunfish });

    expect(stage()).toHaveAttribute("data-phase", "REELING");
    expect(screen.queryByText(copy.fishingDishReadyBanner)).not.toBeInTheDocument();
    advance(3.2);
    expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("drops a bobber that has not been bitten yet when the dish is served", () => {
    const view = renderSection({ generating: true, resultReady: false, random: bassAt });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
    advance(1);
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");

    view.update({ generating: false, resultReady: true, random: bassAt });

    expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not hijack Space typed into a text field", () => {
    renderSection({ generating: true, resultReady: false, random: easySunfish });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
    advance(1.3);
    const input = document.createElement("textarea");
    document.body.appendChild(input);

    fireEvent.keyDown(input, { code: "Space" });

    expect(stage()).toHaveAttribute("data-phase", "BITE_WINDOW");
    input.remove();
  });

  it("keeps fishing playable when the tally cannot be saved", async () => {
    server.use(
      http.post("/api/v1/fishing/catches", () =>
        HttpResponse.json({ error: { code: "PTS_INTERNAL" } }, { status: 500 }),
      ),
    );
    renderSection({ generating: true, resultReady: false, random: easySunfish });
    castAndHook();
    advance(3.2);

    expect(await screen.findByText(copy.fishingSaveFailed)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastAgain }));
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
  });
});
