import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

/** Replays `values`, then 0.99 forever (0.99 never makes a fish change course). */
function scripted(...values: number[]): Random {
  let index = 0;
  return () => (index < values.length ? values[index++] : 0.99);
}

/**
 * Bite after 2.2 s, a Sunfish, no chest, and on the hook it swims up to 0.80
 * where it stays. Holding the whole time parks the green bar at the top over
 * it: landed after ~6 s for 30 G (not perfect: it slips while both rise).
 */
const heldSunfish = () => scripted(0, 0, 0.5, 1);

/** The same Sunfish plus a 160 G chest surfacing at 0.85, inside the top bar. */
const sunfishWithChest = () => scripted(0, 0, 0.1, 1, 0, 1, 1);

/** A Largemouth Bass that bites after 3.7 s. */
const bassAt: Random = () => 0.5;

const BITE_SECONDS = 2.3;
const LANDED_SECONDS = 6.6;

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

/** Cast, wait for the bite, hook it and keep holding the button down. */
function castHookAndHold() {
  fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
  expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
  expect(screen.getByText(copy.fishingWaiting)).toBeInTheDocument();
  advance(BITE_SECONDS);
  expect(stage()).toHaveAttribute("data-phase", "BITE_WINDOW");
  expect(screen.getByText(copy.fishingBite)).toBeInTheDocument();
  fireEvent.pointerDown(stage(), { button: 0 });
  expect(stage()).toHaveAttribute("data-phase", "REELING");
}

describe("FishingWaitingSection", () => {
  it("offers an optional cast button and Abigail, with this round's haul only", () => {
    renderSection({ generationOutcome: "running", random: heldSunfish() });

    expect(screen.getByRole("region", { name: copy.fishingTitle })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: copy.fishingAnglerAlt })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.fishingCastButton })).toBeInTheDocument();
    expect(screen.getByTestId("fishing-round")).toHaveTextContent("本轮钓获 0 条 · 本轮赚取 0G");
    // The lifetime tally (4 fish, 180G on record) is no longer shown here.
    expect(screen.queryByText(/累计 4 条|180G/)).toBeNull();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each(["success", "error"] as const)(
    "renders nothing when idle and never interrupts a player who did not fish (%s)",
    (outcome) => {
      const random = heldSunfish();
      const view = renderSection({ generationOutcome: "running", random });

      view.update({ generationOutcome: outcome, random });

      expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByText(copy.gusSettledSuccessTitle)).not.toBeInTheDocument();
    },
  );

  it("sets the river beside Gus's progress in one hub card while he works", () => {
    renderSection({
      generationOutcome: "running",
      random: heldSunfish(),
      progressPanel: <p>progress panel</p>,
    });

    const hub = screen.getByTestId("gus-waiting-hub");
    expect(hub).not.toHaveClass("is-solo");
    expect(hub).toContainElement(screen.getByRole("region", { name: copy.fishingTitle }));
    const side = hub.querySelector(".gus-waiting-hub__side");
    expect(side).toContainElement(screen.getByText("progress panel"));
    expect(side).not.toContainElement(screen.getByRole("region", { name: copy.fishingTitle }));
  });

  it("puts the rod away mid-reel without touching the round or the fish already landed", async () => {
    const onShowResult = vi.fn();
    // A landed sunfish, then a second cast dropped halfway.
    const random = scripted(0, 0, 0.5, 1);
    const progressPanel = <p>progress panel</p>;
    const view = renderSection({ generationOutcome: "running", random, onShowResult, progressPanel });
    castHookAndHold();
    advance(LANDED_SECONDS);
    fireEvent.pointerUp(stage(), { button: 0 });
    expect(stage()).toHaveAttribute("data-phase", "CAUGHT");
    await waitFor(() => expect(catches).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastAgain }));
    advance(1);
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
    fireEvent.click(screen.getByRole("button", { name: "结束钓鱼" }));

    // Back to the calm river; Gus keeps cooking and the basket is untouched.
    expect(screen.getByRole("button", { name: copy.fishingCastButton })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.fishingStageLabel })).not.toBeInTheDocument();
    expect(screen.getByText("progress panel")).toBeInTheDocument();
    expect(screen.getByTestId("fishing-round")).toHaveTextContent("本轮钓获 1 条 · 本轮赚取 30G");
    expect(onShowResult).not.toHaveBeenCalled();
    expect(catches).toHaveLength(1);

    // The landed fish still earns the hand-over once Gus is done.
    view.update({ generationOutcome: "success", random, onShowResult });
    expect(await screen.findByRole("dialog", { name: copy.gusHandoffSuccessTitle })).toHaveTextContent(
      "本次钓到 1 条鱼",
    );
  });

  it("waits more than two seconds for a bite and lets a missed bite escape", () => {
    renderSection({ generationOutcome: "running", random: heldSunfish() });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));

    advance(2);
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
    advance(0.3 + 1.2);

    expect(stage()).toHaveAttribute("data-phase", "ESCAPED");
    expect(screen.getByText(copy.fishingMissedBite)).toBeInTheDocument();
    expect(catches).toHaveLength(0);
  });

  it("loses a hooked fish quickly when the player lets go", () => {
    renderSection({ generationOutcome: "running", random: heldSunfish() });
    castHookAndHold();
    fireEvent.pointerUp(stage(), { button: 0 });

    // An easy fish drains slowly (T6A2 tiers), but letting go still loses it.
    advance(7);

    expect(stage()).toHaveAttribute("data-phase", "ESCAPED");
    expect(screen.getByText(copy.fishingEscaped)).toBeInTheDocument();
  });

  it("reels with Space through a real tug of war and records the catch with the chest", async () => {
    renderSection({ generationOutcome: "running", random: sunfishWithChest() });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
    advance(BITE_SECONDS);

    fireEvent.keyDown(window, { code: "Space" });
    expect(stage()).toHaveAttribute("data-phase", "REELING");
    advance(4);
    // No more three-second catches: the fish is still fighting.
    expect(stage()).toHaveAttribute("data-phase", "REELING");
    advance(LANDED_SECONDS - 4);
    fireEvent.keyUp(window, { code: "Space" });

    expect(stage()).toHaveAttribute("data-phase", "CAUGHT");
    expect(screen.getByText("宝箱 +160G")).toBeInTheDocument();
    await waitFor(() => expect(catches).toEqual([{ speciesId: "sunfish", goldEarned: 190, perfect: false }]));
    expect(screen.getByTestId("fishing-round")).toHaveTextContent("本轮钓获 1 条 · 本轮赚取 190G");
    expect(screen.queryByText(/累计 5 条/)).toBeNull();
    expect(screen.getByRole("button", { name: copy.fishingCastAgain })).toBeInTheDocument();
  });

  it("never cuts a cast short when the dish is served mid-reel, then hands over with the haul", async () => {
    const onShowResult = vi.fn();
    const random = heldSunfish();
    const view = renderSection({ generationOutcome: "running", random, onShowResult });
    castHookAndHold();
    advance(0.5);
    const canvas = stage().querySelector("canvas");

    // Gus finishes while the fish is on the line.
    view.update({ generationOutcome: "success", random, onShowResult });

    expect(stage()).toHaveAttribute("data-phase", "REELING");
    // The very same stage keeps running: no remount, no blank canvas.
    expect(stage().querySelector("canvas")).toBe(canvas);
    // Only the side card switches to "it's ready".
    const side = screen.getByTestId("gus-waiting-hub").querySelector(".gus-waiting-hub__side") as HTMLElement;
    expect(within(side).getByRole("status")).toHaveTextContent("格斯已经鉴定好啦！");
    expect(within(side).getByRole("button", { name: "结束钓鱼，立刻查看" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "结束钓鱼并查看结果" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "结束钓鱼" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    advance(2);
    expect(stage()).toHaveAttribute("data-phase", "REELING");

    // The cast ends naturally: the fish is held up for a moment, then Gus hands over.
    advance(LANDED_SECONDS - 2.5);
    expect(stage()).toHaveAttribute("data-phase", "CAUGHT");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const dialog = await screen.findByRole("dialog", { name: copy.gusHandoffSuccessTitle });
    expect(dialog).toHaveTextContent("格斯刚刚在你钓鱼的过程中已经鉴定好了，一起来看看吧~");
    expect(dialog).toHaveTextContent("本次钓到 1 条鱼");
    expect(dialog).toHaveTextContent("30G 已存入威利的钱包");
    expect(dialog).toHaveTextContent("最佳渔获：太阳鱼（30G）");
    expect(dialog).toHaveTextContent(copy.fishingCelebrationShopHint);
    expect(screen.queryByRole("button", { name: copy.fishingStageLabel })).not.toBeInTheDocument();
    await waitFor(() => expect(catches).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "一起来看看吧 →" }));
    expect(onShowResult).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
  });

  it.each([
    ["success", "the stage button", "结束钓鱼并查看结果"],
    ["success", "the side card", "结束钓鱼，立刻查看"],
    ["error", "the stage button", "结束钓鱼并查看原因"],
    ["error", "the side card", "结束钓鱼，查看详情"],
  ] as const)(
    "drops the cast at once and goes straight to the %s from %s",
    (outcome, _where, label) => {
      const random = heldSunfish();
      let cornerGoneFirst = false;
      const onShowResult = vi.fn(() => {
        // The corner must be gone before the page scrolls, or it lands short.
        cornerGoneFirst = screen.queryByRole("region", { name: copy.fishingTitle }) === null;
      });
      const view = renderSection({ generationOutcome: "running", random, onShowResult });
      castHookAndHold();
      advance(0.5);

      view.update({ generationOutcome: outcome, random, onShowResult });
      expect(stage()).toHaveAttribute("data-phase", "REELING");
      fireEvent.click(screen.getByRole("button", { name: label }));

      expect(onShowResult).toHaveBeenCalledTimes(1);
      expect(cornerGoneFirst).toBe(true);
      expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
      // No second popup on the way, and the dropped fish is not banked.
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      advance(LANDED_SECONDS);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(catches).toHaveLength(0);
    },
  );

  it("can also stop while waiting for a bite after a failed round, keeping earlier fish", async () => {
    const onShowResult = vi.fn();
    const random = heldSunfish();
    const view = renderSection({ generationOutcome: "running", random, onShowResult });
    castHookAndHold();
    advance(LANDED_SECONDS);
    fireEvent.pointerUp(stage(), { button: 0 });
    await waitFor(() => expect(catches).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastAgain }));
    advance(1);

    view.update({ generationOutcome: "error", random, onShowResult });
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
    expect(screen.getByRole("status")).toHaveTextContent("格斯鉴定遇到了一点问题");
    expect(screen.getByTestId("fishing-round")).toHaveTextContent("本轮钓获 1 条 · 本轮赚取 30G");
    fireEvent.click(screen.getByRole("button", { name: "结束钓鱼并查看原因" }));

    expect(onShowResult).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(catches).toEqual([{ speciesId: "sunfish", goldEarned: 30, perfect: false }]);
  });

  it("celebrates earlier catches and new reward stickers when Gus finishes between casts", async () => {
    unlockOnNextCatch = ["reward-golden-star"];
    const random = heldSunfish();
    const view = renderSection({ generationOutcome: "running", random });
    castHookAndHold();
    advance(LANDED_SECONDS);
    fireEvent.pointerUp(stage(), { button: 0 });
    expect(stage()).toHaveAttribute("data-phase", "CAUGHT");
    expect(await screen.findByText("✨ 解锁菜品奖励贴纸：垂钓金星奖章")).toBeInTheDocument();

    view.update({ generationOutcome: "success", random });

    const dialog = await screen.findByRole("dialog", { name: copy.gusHandoffSuccessTitle });
    expect(dialog).toHaveTextContent("30G 已存入威利的钱包");
    expect(dialog).toHaveTextContent("✨ 新解锁菜品奖励贴纸：垂钓金星奖章");
    expect(screen.queryByText(copy.gusSettledSuccessTitle)).not.toBeInTheDocument();
  });

  it("keeps reeling through a failed round, then offers a retry once the fish is landed", async () => {
    const onRetryGeneration = vi.fn();
    const onShowResult = vi.fn();
    const random = heldSunfish();
    const view = renderSection({ generationOutcome: "running", random, onRetryGeneration, onShowResult });
    castHookAndHold();
    const canvas = stage().querySelector("canvas");

    view.update({ generationOutcome: "error", random, onRetryGeneration, onShowResult });

    expect(stage()).toHaveAttribute("data-phase", "REELING");
    expect(stage().querySelector("canvas")).toBe(canvas);
    expect(screen.getByRole("status")).toHaveTextContent("格斯鉴定遇到了一点问题");
    expect(screen.queryByText(copy.gusSettledSuccessTitle)).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    advance(2);
    expect(stage()).toHaveAttribute("data-phase", "REELING");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    advance(LANDED_SECONDS - 2);
    const dialog = await screen.findByRole("dialog", { name: copy.gusHandoffErrorTitle });
    expect(dialog).toHaveTextContent("格斯在鉴定的时候出了一点问题，要不重新试试？");
    expect(dialog).toHaveTextContent("本轮钓到的 1 条鱼和 30G 已经安全存入威利的钱包");
    expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
    await waitFor(() => expect(catches).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "重新试试" }));
    expect(onRetryGeneration).toHaveBeenCalledTimes(1);
    expect(onShowResult).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([
    ["success", "gusHandoffSuccessTitle", "格斯刚刚在你钓鱼的过程中已经鉴定好了，一起来看看吧~"],
    ["error", "gusHandoffErrorTitle", "格斯在鉴定的时候出了一点问题，要不重新试试？"],
  ] as const)(
    "keeps waiting for a bite after a %s round, then hands over when the bite is missed",
    async (outcome, titleKey, message) => {
      const onShowResult = vi.fn();
      const view = renderSection({ generationOutcome: "running", random: bassAt, onShowResult });
      fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
      advance(1);
      expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");

      view.update({ generationOutcome: outcome, random: bassAt, onShowResult });

      // The bobber stays in the water: the bite can still come.
      expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      advance(3);
      expect(stage()).toHaveAttribute("data-phase", "BITE_WINDOW");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      // Nobody hooks it: the fish swims off and the hand-over opens right away.
      advance(1.5);
      const dialog = await screen.findByRole("dialog", { name: copy[titleKey] });
      expect(dialog).toHaveTextContent(message);
      expect(dialog).not.toHaveTextContent("本次钓到");
      expect(catches).toHaveLength(0);

      fireEvent.click(
        screen.getByRole("button", { name: outcome === "success" ? "一起来看看吧 →" : "查看详情" }),
      );
      expect(onShowResult).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
    },
  );

  it("closes quietly after a cancelled round and never hands over", () => {
    const view = renderSection({ generationOutcome: "running", random: bassAt });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
    advance(1);

    view.update({ generationOutcome: "cancelled", random: bassAt });
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
    expect(screen.getByRole("status")).toHaveTextContent(copy.gusSettledCancelledTitle);
    advance(7);

    expect(screen.queryByRole("region", { name: copy.fishingTitle })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lets a player stop the last cast of a cancelled round", () => {
    const onShowResult = vi.fn();
    const view = renderSection({ generationOutcome: "running", random: bassAt, onShowResult });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
    advance(1);
    view.update({ generationOutcome: "cancelled", random: bassAt, onShowResult });

    fireEvent.click(screen.getByRole("button", { name: "结束钓鱼" }));

    expect(screen.queryByTestId("gus-waiting-hub")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onShowResult).not.toHaveBeenCalled();
  });

  it("does not hijack Space typed into a text field", () => {
    renderSection({ generationOutcome: "running", random: heldSunfish() });
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastButton }));
    advance(BITE_SECONDS);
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
    renderSection({ generationOutcome: "running", random: heldSunfish() });
    castHookAndHold();
    advance(LANDED_SECONDS);
    fireEvent.pointerUp(stage(), { button: 0 });

    expect(await screen.findByText(copy.fishingSaveFailed)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: copy.fishingCastAgain }));
    expect(stage()).toHaveAttribute("data-phase", "WAITING_BITE");
  });
});
