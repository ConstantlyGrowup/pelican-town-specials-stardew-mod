import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import gus from "../../assets/manual/guide-01-ask-gus.png";
import blueprint from "../../assets/manual/guide-02-blueprint.png";
import studio from "../../assets/manual/guide-03-menu-studio.png";
import collections from "../../assets/manual/guide-04-collections.png";
import fishing from "../../assets/manual/guide-05-fishing.png";
import setup from "../../assets/manual/guide-06-mod-setup.png";
import bring from "../../assets/manual/guide-07-bring-in-game.png";
import { GamePixelTooltip } from "../../components/ui/GamePixelTooltip";
import { PixelModal } from "../../components/ui/PixelModal";
import { useCopy, useLocale } from "../../i18n/locale";

const illustrations = [gus, blueprint, studio, collections, fishing, setup, bring];
const SETUP_PAGE = 6;
const LAUNCH_PAGE = 7;
const downloads = {
  smapi: "https://smapi.io/",
  patcher: "https://www.nexusmods.com/stardewvalley/mods/1915",
};

export function PrerequisiteLink({ mod }: { mod: keyof typeof downloads }) {
  const copy = useCopy();
  return (
    <a className="prerequisite-link" href={downloads[mod]} target="_blank" rel="noopener noreferrer">
      {mod === "smapi" ? copy.installGetSmapi : copy.installGetPatcher} <span aria-hidden="true">↗</span>
    </a>
  );
}

// The official page covers the launch option that keeps Steam playtime and achievements.
const steamGuide = {
  "zh-CN": "https://zh.stardewvalleywiki.com/%E6%A8%A1%E7%BB%84:%E5%9C%A8Windows%E4%B8%8A%E5%AE%89%E8%A3%85SMAPI",
  "en-US": "https://stardewvalleywiki.com/Modding:Installing_SMAPI_on_Windows",
};

function SteamGuideLink() {
  const copy = useCopy();
  return (
    <a className="prerequisite-link" href={steamGuide[useLocale()]} target="_blank" rel="noopener noreferrer">
      {copy.guideSteam} <span aria-hidden="true">↗</span>
    </a>
  );
}

type GuideProps = { initialPage?: number; onClose: () => void };

export function AppGuideModal({ initialPage = 1, onClose }: GuideProps) {
  const copy = useCopy();
  const last = illustrations.length;
  const [page, setPage] = useState(Math.max(1, Math.min(initialPage, last)));
  const chapter = copy.guidePages[page - 1];
  const chapters = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const strip = chapters.current;
    if (strip?.contains(document.activeElement)) {
      strip.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus();
    }
  }, [page]);

  useEffect(() => {
    function flip(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      event.stopPropagation();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      setPage((current) => Math.max(1, Math.min(current + delta, last)));
    }
    document.addEventListener("keydown", flip, true);
    return () => document.removeEventListener("keydown", flip, true);
  }, [last]);

  return createPortal(
    <PixelModal
      title={copy.guideTitle}
      className="app-guide"
      onClose={onClose}
      footer={
        <>
          <button className="btn" type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            {copy.previousPage}
          </button>
          <span className="guide-counter">{page} / {last}</span>
          <button className="btn btn-primary" type="button" disabled={page === last} onClick={() => setPage(page + 1)}>
            {copy.nextPage}
          </button>
        </>
      }
    >
      <div ref={chapters} className="guide-tabs" role="group" aria-label={copy.guideChapters}>
        {copy.guidePages.map(({ title }, index) => (
          <button
            key={index}
            type="button"
            aria-label={`${index + 1} · ${title}`}
            aria-current={page === index + 1 ? "page" : undefined}
            tabIndex={page === index + 1 ? 0 : -1}
            onClick={() => setPage(index + 1)}
          >
            {index + 1}
          </button>
        ))}
      </div>
      <section className="guide-page" aria-live="polite" aria-atomic="true">
        <img src={illustrations[page - 1]} alt={chapter.title} width={720} height={400} />
        <h3>{chapter.title}</h3>
        <ol>
          {chapter.steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
        {page === SETUP_PAGE && (
          <div className="guide-links">
            <PrerequisiteLink mod="smapi" />
            <PrerequisiteLink mod="patcher" />
          </div>
        )}
        {page === LAUNCH_PAGE && <div className="guide-links"><SteamGuideLink /></div>}
      </section>
    </PixelModal>,
    document.body,
  );
}

export function GuideButton({ installation = false }: { installation?: boolean }) {
  const copy = useCopy();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      {installation ? (
        <button className="btn guide-entry" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog">
          {copy.guideInstall}
        </button>
      ) : (
        <GamePixelTooltip title={copy.guideOpen}>
          <button
            className="titlebar-chip guide-help"
            type="button"
            aria-label={copy.guideOpen}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            ?
          </button>
        </GamePixelTooltip>
      )}
      {open && <AppGuideModal initialPage={installation ? SETUP_PAGE : 1} onClose={close} />}
    </>
  );
}
