import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetInputModality } from "../../components/ui/inputModality";
import { catalogs } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { HERO_CAROUSEL_AUTOPLAY_MS, HomeHeroCarousel } from "./HomeHeroCarousel";

const zh = catalogs["zh-CN"];
const en = catalogs["en-US"];

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="carousel-location">{`${location.pathname}${location.search}`}</div>;
}

function renderCarousel(autoPlayMs?: number) {
  return render(
    <LocaleProvider>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomeHeroCarousel autoPlayMs={autoPlayMs} />} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </LocaleProvider>,
  );
}

function carousel() {
  return screen.getByRole("region", { name: zh.heroCarouselLabel });
}

/** The slide the user can see: the only one not hidden from assistive tech. */
function activeSlide(): HTMLElement {
  const visible = Array.from(document.querySelectorAll<HTMLElement>(".home-kv-slide")).filter(
    (slide) => slide.getAttribute("aria-hidden") !== "true",
  );
  expect(visible).toHaveLength(1);
  return visible[0];
}

function activeCta(): HTMLElement {
  return within(activeSlide()).getByRole("button");
}

function sceneSrc(slide: HTMLElement): string {
  return slide.querySelector(".home-kv-scene")?.getAttribute("src") ?? "";
}

function titleSrc(slide: HTMLElement): string {
  return slide.querySelector(".home-kv-title")?.getAttribute("src") ?? "";
}

function mockReducedMotion(matches: boolean) {
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? matches : false,
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  resetInputModality();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("HomeHeroCarousel", () => {
  it("opens on the Gus slide with its scene, the Chinese title art and the Gus button", () => {
    renderCarousel();

    expect(carousel()).toHaveAttribute("aria-roledescription");
    expect(document.querySelectorAll(".home-kv-slide")).toHaveLength(3);
    const slide = activeSlide();
    expect(slide).toHaveAttribute("data-slide", "gus");
    expect(sceneSrc(slide)).toMatch(/kv-01-gus-tavern\.png/);
    expect(within(slide).getByRole("img", { name: zh.heroSlideGusAlt })).toBeVisible();
    expect(titleSrc(slide)).toMatch(/kv-title-01-gus-zh\.png/);
    expect(within(slide).getByRole("img", { name: zh.heroSlideGusTitle })).toBeVisible();
    expect(activeCta()).toHaveAccessibleName(zh.heroSlideGusCta);
    expect(activeCta()).toHaveTextContent(zh.heroSlideGusCta);

    // All three scenes stay mounted (preloaded); hidden ones can't take focus.
    const scenes = Array.from(document.querySelectorAll(".home-kv-scene")).map((img) => img.getAttribute("src"));
    expect(scenes[1]).toMatch(/kv-02-haley-shared-menu\.png/);
    expect(scenes[2]).toMatch(/kv-03-abigail-willy-shop\.png/);
    const hiddenCtas = document.querySelectorAll('.home-kv-slide[aria-hidden="true"] .home-kv-cta');
    expect(hiddenCtas).toHaveLength(2);
    hiddenCtas.forEach((button) => expect(button).toHaveAttribute("tabindex", "-1"));
    expect(screen.queryByRole("button", { name: zh.heroSlideMenuCta })).toBeNull();
  });

  it("cycles with the previous/next buttons and jumps with the three indicators", () => {
    renderCarousel();
    const next = screen.getByRole("button", { name: zh.heroCarouselNext });
    const prev = screen.getByRole("button", { name: zh.heroCarouselPrev });

    fireEvent.click(next);
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");
    fireEvent.click(next);
    expect(activeSlide()).toHaveAttribute("data-slide", "fishing");
    fireEvent.click(next);
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
    fireEvent.click(prev);
    expect(activeSlide()).toHaveAttribute("data-slide", "fishing");

    const indicatorName = (index: number, title: string) =>
      zh.heroCarouselSelectSlide.replace("{index}", String(index)).replace("{title}", title);
    const menuDot = screen.getByRole("button", { name: indicatorName(2, zh.heroSlideMenuTitle) });
    const gusDot = screen.getByRole("button", { name: indicatorName(1, zh.heroSlideGusTitle) });
    const fishingDot = screen.getByRole("button", { name: indicatorName(3, zh.heroSlideFishingTitle) });
    expect(fishingDot).toHaveAttribute("aria-current", "true");
    expect(gusDot).not.toHaveAttribute("aria-current");

    fireEvent.click(menuDot);
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");
    expect(menuDot).toHaveAttribute("aria-current", "true");
    expect(fishingDot).not.toHaveAttribute("aria-current");
    fireEvent.click(gusDot);
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
  });

  it("moves with ArrowRight / ArrowLeft while the carousel has focus", () => {
    renderCarousel();
    const region = carousel();
    act(() => region.focus());
    expect(region).toHaveFocus();

    fireEvent.keyDown(region, { key: "ArrowRight" });
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");
    fireEvent.keyDown(region, { key: "ArrowLeft" });
    fireEvent.keyDown(region, { key: "ArrowLeft" });
    expect(activeSlide()).toHaveAttribute("data-slide", "fishing");

    // Arrow keys on a control inside the carousel also steer it, and switching
    // never steals focus away from where the user put it.
    const next = screen.getByRole("button", { name: zh.heroCarouselNext });
    act(() => next.focus());
    fireEvent.keyDown(next, { key: "ArrowRight" });
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
    expect(next).toHaveFocus();
  });

  it.each([
    [0, zh.heroSlideGusCta, "/create?mode=gus"],
    [1, zh.heroSlideMenuCta, "/menus"],
    [2, zh.heroSlideFishingCta, "/fishing"],
  ])("slide %i's button %s opens %s", (steps, label, route) => {
    renderCarousel();
    const next = screen.getByRole("button", { name: zh.heroCarouselNext });
    for (let step = 0; step < steps; step += 1) {
      fireEvent.click(next);
    }
    const cta = activeCta();
    expect(cta).toHaveAccessibleName(label);
    expect(cta.tagName).toBe("BUTTON");
    fireEvent.click(cta);
    expect(screen.getByTestId("carousel-location")).toHaveTextContent(route);
  });

  it("switches the title art, buttons and labels to English", () => {
    window.localStorage.setItem("pts-locale", "en-US");
    renderCarousel();

    const region = screen.getByRole("region", { name: en.heroCarouselLabel });
    expect(region).toBeInTheDocument();
    const slide = activeSlide();
    expect(titleSrc(slide)).toMatch(/kv-title-01-gus-en\.png/);
    expect(within(slide).getByRole("img", { name: en.heroSlideGusTitle })).toBeVisible();
    expect(within(slide).getByRole("img", { name: en.heroSlideGusAlt })).toBeVisible();
    expect(activeCta()).toHaveAccessibleName(en.heroSlideGusCta);
    expect(screen.getByRole("button", { name: en.heroCarouselPrev })).toBeVisible();
    expect(screen.getByRole("button", { name: en.heroCarouselNext })).toBeVisible();
    expect(
      screen.getByRole("button", {
        name: en.heroCarouselSelectSlide.replace("{index}", "3").replace("{title}", en.heroSlideFishingTitle),
      }),
    ).toBeVisible();
    const titles = Array.from(document.querySelectorAll(".home-kv-title")).map((img) => img.getAttribute("src"));
    expect(titles[1]).toMatch(/kv-title-02-menu-en\.png/);
    expect(titles[2]).toMatch(/kv-title-03-fishing-en\.png/);

    fireEvent.click(screen.getByRole("button", { name: en.heroCarouselNext }));
    expect(activeCta()).toHaveAccessibleName(en.heroSlideMenuCta);
  });

  it("rotates every 4.5 seconds by default", () => {
    vi.useFakeTimers();
    renderCarousel();

    expect(HERO_CAROUSEL_AUTOPLAY_MS).toBe(4500);
    act(() => vi.advanceTimersByTime(4499));
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
    act(() => vi.advanceTimersByTime(1));
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");
  });

  it("keeps rotating with the pointer over the picture and pauses only over the button or dock", () => {
    vi.useFakeTimers();
    const { container } = renderCarousel(1000);
    const region = carousel();
    const viewport = container.querySelector(".home-kv-viewport") as HTMLElement;
    const dock = container.querySelector(".home-kv-controls") as HTMLElement;

    // A pointer resting on the picture (where it often sits on launch) must
    // not freeze the showcase.
    fireEvent.pointerEnter(region);
    fireEvent.pointerEnter(viewport);
    act(() => vi.advanceTimersByTime(999));
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
    act(() => vi.advanceTimersByTime(1));
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");

    // Over the control dock: hold; leaving restarts the countdown.
    fireEvent.pointerEnter(dock);
    act(() => vi.advanceTimersByTime(5000));
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");
    fireEvent.pointerLeave(dock);
    act(() => vi.advanceTimersByTime(1000));
    expect(activeSlide()).toHaveAttribute("data-slide", "fishing");

    // Over the slide's button: hold; a cancelled pointer releases it too.
    fireEvent.pointerEnter(activeCta());
    act(() => vi.advanceTimersByTime(5000));
    expect(activeSlide()).toHaveAttribute("data-slide", "fishing");
    fireEvent.pointerCancel(activeCta());
    act(() => vi.advanceTimersByTime(1000));
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
    fireEvent.pointerEnter(activeCta());
    act(() => vi.advanceTimersByTime(5000));
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
    fireEvent.pointerLeave(activeCta());
    act(() => vi.advanceTimersByTime(1000));
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");
  });

  it("auto-advances on a timer and pauses while keyboard focus is inside", () => {
    vi.useFakeTimers();
    renderCarousel(1000);

    act(() => vi.advanceTimersByTime(999));
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
    act(() => vi.advanceTimersByTime(1));
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");
    act(() => vi.advanceTimersByTime(1000));
    expect(activeSlide()).toHaveAttribute("data-slide", "fishing");

    // Keyboard focus inside the carousel holds it, until focus leaves.
    const outside = document.createElement("button");
    document.body.append(outside);
    fireEvent.keyDown(document.body, { key: "Tab" });
    act(() => screen.getByRole("button", { name: zh.heroCarouselNext }).focus());
    act(() => vi.advanceTimersByTime(5000));
    expect(activeSlide()).toHaveAttribute("data-slide", "fishing");
    act(() => outside.focus());
    act(() => vi.advanceTimersByTime(1000));
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
    outside.remove();
  });

  it("holds still while the page is hidden", () => {
    vi.useFakeTimers();
    renderCarousel(1000);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    act(() => vi.advanceTimersByTime(5000));
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");

    hidden.mockReturnValue(false);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    act(() => vi.advanceTimersByTime(1000));
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");
  });

  it.each(["focus", "pageshow"])(
    "re-reads page visibility on window %s when visibilitychange never comes",
    (eventName) => {
      vi.useFakeTimers();
      // The desktop shell can start with a stale hidden page.
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      renderCarousel(1000);
      act(() => vi.advanceTimersByTime(5000));
      expect(activeSlide()).toHaveAttribute("data-slide", "gus");

      // The window shows up without a visibilitychange event.
      hidden.mockReturnValue(false);
      act(() => {
        window.dispatchEvent(new Event(eventName));
      });
      act(() => vi.advanceTimersByTime(1000));
      expect(activeSlide()).toHaveAttribute("data-slide", "menu");
    },
  );

  it("keeps rotating when the system asks for reduced motion (only the fade is dropped)", () => {
    mockReducedMotion(true);
    vi.useFakeTimers();
    renderCarousel(1000);

    act(() => vi.advanceTimersByTime(1000));
    expect(activeSlide()).toHaveAttribute("data-slide", "menu");
    act(() => vi.advanceTimersByTime(1000));
    expect(activeSlide()).toHaveAttribute("data-slide", "fishing");

    // Manual browsing still works.
    fireEvent.click(screen.getByRole("button", { name: zh.heroCarouselNext }));
    expect(activeSlide()).toHaveAttribute("data-slide", "gus");
  });

  it("draws the scene smoothly at its 1920x800 size", () => {
    renderCarousel();
    const scene = activeSlide().querySelector(".home-kv-scene");
    expect(scene).toHaveAttribute("width", "1920");
    expect(scene).toHaveAttribute("height", "800");
    const title = activeSlide().querySelector(".home-kv-title");
    expect(title).toHaveAttribute("width", "550");
    expect(title).toHaveAttribute("height", "500");
  });
});
