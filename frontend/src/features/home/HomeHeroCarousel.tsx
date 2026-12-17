import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { useNavigate } from "react-router-dom";
import kvGusScene from "../../assets/brand/kv/kv-01-gus-tavern.png";
import kvMenuScene from "../../assets/brand/kv/kv-02-haley-shared-menu.png";
import kvFishingScene from "../../assets/brand/kv/kv-03-abigail-willy-shop.png";
import kvGusTitleEn from "../../assets/brand/kv/kv-title-01-gus-en.png";
import kvGusTitleZh from "../../assets/brand/kv/kv-title-01-gus-zh.png";
import kvMenuTitleEn from "../../assets/brand/kv/kv-title-02-menu-en.png";
import kvMenuTitleZh from "../../assets/brand/kv/kv-title-02-menu-zh.png";
import kvFishingTitleEn from "../../assets/brand/kv/kv-title-03-fishing-en.png";
import kvFishingTitleZh from "../../assets/brand/kv/kv-title-03-fishing-zh.png";
import {
  focusCameFromKeyboard,
  installInputModalityTracker,
} from "../../components/ui/inputModality";
import type { Copy } from "../../i18n/copy";
import { useCopy, useLocale } from "../../i18n/locale";

installInputModalityTracker();

export const HERO_CAROUSEL_AUTOPLAY_MS = 6500;

type HeroSlideId = "gus" | "menu" | "fishing";

type HeroSlide = {
  id: HeroSlideId;
  scene: string;
  titleZh: string;
  titleEn: string;
  route: string;
  text: (copy: Copy) => { title: string; alt: string; cta: string };
};

/** Tech Pack T8 §1.3: three themes, each one click from its game. */
const SLIDES: readonly HeroSlide[] = [
  {
    id: "gus",
    scene: kvGusScene,
    titleZh: kvGusTitleZh,
    titleEn: kvGusTitleEn,
    route: "/create?mode=gus",
    text: (copy) => ({
      title: copy.heroSlideGusTitle,
      alt: copy.heroSlideGusAlt,
      cta: copy.heroSlideGusCta,
    }),
  },
  {
    id: "menu",
    scene: kvMenuScene,
    titleZh: kvMenuTitleZh,
    titleEn: kvMenuTitleEn,
    route: "/menus",
    text: (copy) => ({
      title: copy.heroSlideMenuTitle,
      alt: copy.heroSlideMenuAlt,
      cta: copy.heroSlideMenuCta,
    }),
  },
  {
    id: "fishing",
    scene: kvFishingScene,
    titleZh: kvFishingTitleZh,
    titleEn: kvFishingTitleEn,
    route: "/fishing",
    text: (copy) => ({
      title: copy.heroSlideFishingTitle,
      alt: copy.heroSlideFishingAlt,
      cta: copy.heroSlideFishingCta,
    }),
  },
];

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function reducedMotionList(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY);
}

function subscribeReducedMotion(onChange: () => void): () => void {
  const list = reducedMotionList();
  if (!list || typeof list.addEventListener !== "function") {
    return () => {};
  }
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => reducedMotionList()?.matches ?? false,
    () => false,
  );
}

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function usePageHidden(): boolean {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.hidden,
    () => false,
  );
}

function wrap(index: number): number {
  return (index + SLIDES.length) % SLIDES.length;
}

/**
 * The home page's framed KV showcase (Tech Pack T8): three stacked slides in
 * a nine-slice oak frame, a locale-aware title layer, a bottom-left button
 * that opens the slide's game, and a control dock under the frame so nothing
 * covers the picture. It rotates every `autoPlayMs` unless the pointer is
 * over it, keyboard focus is inside it, the page is hidden, or the system
 * asks for reduced motion. Switching slides never moves focus.
 */
export function HomeHeroCarousel({
  autoPlayMs = HERO_CAROUSEL_AUTOPLAY_MS,
}: {
  autoPlayMs?: number;
}) {
  const copy = useCopy();
  const locale = useLocale();
  const navigate = useNavigate();
  const [activeIndex, setActiveIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [keyboardFocusInside, setKeyboardFocusInside] = useState(false);
  const pageHidden = usePageHidden();
  const reducedMotion = usePrefersReducedMotion();

  const rotates = autoPlayMs > 0 && !reducedMotion;
  const rotating = rotates && !hovered && !keyboardFocusInside && !pageHidden;

  // One timeout per shown slide: any manual switch restarts the countdown,
  // and a pause simply drops the pending tick until the carousel is free.
  useEffect(() => {
    if (!rotating) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setActiveIndex((current) => wrap(current + 1));
    }, autoPlayMs);
    return () => window.clearTimeout(timer);
  }, [activeIndex, autoPlayMs, rotating]);

  function step(delta: number) {
    setActiveIndex((current) => wrap(current + delta));
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    }
  }

  function onFocus() {
    setKeyboardFocusInside(focusCameFromKeyboard());
  }

  function onBlur(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) {
      return;
    }
    setKeyboardFocusInside(false);
  }

  const activeSlide = SLIDES[activeIndex];

  return (
    <section
      className={`home-kv-hero home-kv-hero--${activeSlide.id}`}
      aria-roledescription={copy.heroCarouselRoleDescription}
      aria-label={copy.heroCarouselLabel}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <div className="home-kv-frame">
        <div className="home-kv-viewport" aria-live={rotating ? "off" : "polite"}>
          {SLIDES.map((slide, index) => {
            const active = index === activeIndex;
            const text = slide.text(copy);
            return (
              <div
                key={slide.id}
                className={`home-kv-slide home-kv-slide--${slide.id}${active ? " is-active" : ""}`}
                data-slide={slide.id}
                role="group"
                aria-roledescription={copy.heroSlideRoleDescription}
                aria-label={`${index + 1} / ${SLIDES.length}`}
                aria-hidden={active ? undefined : true}
              >
                <img
                  className="home-kv-scene"
                  src={slide.scene}
                  alt={text.alt}
                  width={1200}
                  height={500}
                  draggable={false}
                />
                <img
                  className="home-kv-title"
                  src={locale === "en-US" ? slide.titleEn : slide.titleZh}
                  alt={text.title}
                  width={550}
                  height={500}
                  draggable={false}
                />
                <button
                  className={`home-kv-cta home-kv-cta--${slide.id}`}
                  type="button"
                  tabIndex={active ? 0 : -1}
                  onClick={() => navigate(slide.route)}
                >
                  {text.cta}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="home-kv-controls">
        <button
          className="home-kv-arrow"
          type="button"
          aria-label={copy.heroCarouselPrev}
          onClick={() => step(-1)}
        >
          <span aria-hidden="true">‹</span>
        </button>
        <div className="home-kv-dots">
          {SLIDES.map((slide, index) => (
            <button
              key={slide.id}
              className={`home-kv-dot${index === activeIndex ? " is-active" : ""}`}
              type="button"
              aria-label={copy.heroCarouselSelectSlide
                .replace("{index}", String(index + 1))
                .replace("{title}", slide.text(copy).title)}
              aria-current={index === activeIndex ? "true" : undefined}
              onClick={() => setActiveIndex(index)}
            />
          ))}
        </div>
        <button
          className="home-kv-arrow"
          type="button"
          aria-label={copy.heroCarouselNext}
          onClick={() => step(1)}
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </section>
  );
}
