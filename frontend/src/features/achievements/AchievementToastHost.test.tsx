import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { ACHIEVEMENT_TOAST_MS, AchievementToastHost } from "./AchievementToastHost";
import {
  ACHIEVEMENTS_QUERY_KEY,
  resetAchievementWatcher,
  type AchievementsView,
  type AchievementView,
} from "./achievementStore";
import { useCheckAchievements } from "./useAchievementWatcher";

const copy = catalogs["zh-CN"];
const server = setupServer();

function achievement(id: string, titleZh: string, unlocked: boolean, sticker?: string): AchievementView {
  return {
    id,
    titleZh,
    titleEn: id,
    hintZh: "线索",
    hintEn: "hint",
    unlocked,
    unlockedAt: unlocked ? "2026-12-17T08:30:00Z" : null,
    rewardBonusTrialQuota: 0,
    rewardStickerId: sticker ? `ach-${id}` : null,
    rewardStickerLabelZh: sticker ?? null,
    rewardStickerLabelEn: sticker ? `${sticker} EN` : null,
    rewardStickerSpriteUrl: sticker ? `/api/v1/pixel-studio/sprites/stickers/ach-${id}` : null,
  };
}

function wall(unlockedIds: string[]): AchievementsView {
  const achievements = [
    achievement("first_import_menu", "第一次导入菜单", unlockedIds.includes("first_import_menu"), "远方来信火漆印"),
    achievement("first_fish_caught", "栈桥初甩竿", unlockedIds.includes("first_fish_caught")),
    achievement("first_shop_badge", "威利的常客", unlockedIds.includes("first_shop_badge")),
  ];
  return { unlockedCount: achievements.filter((item) => item.unlocked).length, totalCount: 8, achievements };
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}

function ActionButton() {
  const checkAchievements = useCheckAchievements();
  return (
    <button type="button" onClick={() => void checkAchievements()}>
      finish action
    </button>
  );
}

function renderHost(queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/menus"]}>
          <Routes>
            <Route path="/menus" element={<ActionButton />} />
            <Route path="*" element={<LocationProbe />} />
          </Routes>
          <AchievementToastHost />
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

function toastFor(title: string) {
  return screen.queryByRole("button", { name: copy.achievementToastOpen.replace("{name}", title) });
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  resetAchievementWatcher();
});
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());

describe("AchievementToastHost (Tech Pack T7C)", () => {
  it("only takes a baseline on cold start, then toasts what an action newly unlocks", async () => {
    const responses = [wall(["first_fish_caught", "first_shop_badge"]), wall(["first_fish_caught", "first_shop_badge", "first_import_menu"])];
    let reads = 0;
    server.use(
      http.get("/api/v1/achievements", () => HttpResponse.json(responses[Math.min(reads++, responses.length - 1)])),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(["pixel-studio-manifest"], { unlockedStickers: [] });
    renderHost(queryClient);

    await waitFor(() => expect(reads).toBe(1));
    // Achievements unlocked in earlier sessions never pop up on start.
    expect(toastFor("栈桥初甩竿")).toBeNull();
    expect(toastFor("威利的常客")).toBeNull();
    expect(screen.getByRole("status", { name: copy.achievementsToastRegion })).toBeEmptyDOMElement();

    fireEvent.click(screen.getByRole("button", { name: "finish action" }));

    const toast = await screen.findByRole("button", {
      name: copy.achievementToastOpen.replace("{name}", "第一次导入菜单"),
    });
    expect(reads).toBe(2);
    expect(toast).toHaveTextContent(copy.achievementToastKicker);
    expect(toast).toHaveTextContent("第一次导入菜单");
    expect(toast).toHaveTextContent(copy.achievementToastSticker.replace("{name}", "远方来信火漆印"));
    const badge = toast.querySelector("img");
    expect(badge).toHaveAttribute("src", expect.stringContaining("ach-first-import-menu"));
    expect(badge).toHaveAttribute("width", "48");
    expect(toastFor("栈桥初甩竿")).toBeNull();
    // The new reward sticker shows up in Blueprint Studio straight away.
    expect(queryClient.getQueryState(["pixel-studio-manifest"])?.isInvalidated).toBe(true);

    fireEvent.click(toast);

    expect(await screen.findByTestId("location")).toHaveTextContent("/cookbook?tab=achievements");
    expect(toastFor("第一次导入菜单")).toBeNull();
  });

  it("never toasts the same achievement twice", async () => {
    let reads = 0;
    server.use(
      http.get("/api/v1/achievements", () => HttpResponse.json(wall(reads++ === 0 ? [] : ["first_fish_caught"]))),
    );
    renderHost();
    await waitFor(() => expect(reads).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "finish action" }));
    fireEvent.click(await screen.findByRole("button", { name: copy.achievementToastDismiss }));
    await waitFor(() => expect(toastFor("栈桥初甩竿")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "finish action" }));
    await waitFor(() => expect(reads).toBe(3));
    expect(toastFor("栈桥初甩竿")).toBeNull();
  });

  it("stays 4.2 s, pauses while hovered and then slides away", () => {
    vi.useFakeTimers();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(ACHIEVEMENTS_QUERY_KEY, wall([]));
    renderHost(queryClient);
    act(() => vi.advanceTimersByTime(1));
    act(() => {
      queryClient.setQueryData(ACHIEVEMENTS_QUERY_KEY, wall(["first_fish_caught", "first_shop_badge"]));
    });
    // React Query batches cache notifications on a zero-delay timer.
    act(() => vi.advanceTimersByTime(1));

    // Two unlocks queue up and play one after another.
    expect(toastFor("栈桥初甩竿")).not.toBeNull();
    expect(toastFor("威利的常客")).toBeNull();
    const card = toastFor("栈桥初甩竿")!.closest(".achievement-toast") as HTMLElement;

    act(() => vi.advanceTimersByTime(ACHIEVEMENT_TOAST_MS - 200));
    fireEvent.pointerEnter(card);
    act(() => vi.advanceTimersByTime(10_000));
    expect(toastFor("栈桥初甩竿")).not.toBeNull();
    expect(card).not.toHaveClass("is-leaving");

    fireEvent.pointerLeave(card);
    act(() => vi.advanceTimersByTime(250));
    expect(card).toHaveClass("is-leaving");
    act(() => vi.advanceTimersByTime(300));
    expect(toastFor("栈桥初甩竿")).toBeNull();
    expect(toastFor("威利的常客")).not.toBeNull();
  });
});


it("refreshes the trial and provider caches for the final reward", async () => {
  const client = new QueryClient();
  const finale = { ...achievement("pelican_town_thank_you", "鹈鹕镇的致谢", false), rewardBonusTrialQuota: 1 };
  client.setQueryData(ACHIEVEMENTS_QUERY_KEY, { ...wall([]), achievements: [finale] });
  client.setQueryData(["trial"], { limit: 2 });
  client.setQueryData(["settings", "provider"], {});
  renderHost(client);
  client.setQueryData(ACHIEVEMENTS_QUERY_KEY, { ...wall([]), achievements: [{ ...finale, unlocked: true }] });
  expect(await screen.findByText(/\+1 次公共试用额度/)).toBeVisible();
  expect(client.getQueryState(["trial"])?.isInvalidated).toBe(true);
  expect(client.getQueryState(["settings", "provider"])?.isInvalidated).toBe(true);
});
