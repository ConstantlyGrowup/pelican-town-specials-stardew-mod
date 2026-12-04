import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";
import anglerPortraitUrl from "../../assets/fishing/angler-portrait.png";
import basketTrophyUrl from "../../assets/fishing/basket-trophy.png";
import coinUrl from "../../assets/fishing/coin-g.png";
import riverUrl from "../../assets/fishing/river-strip-bg.png";
import { PixelModal } from "../../components/ui/PixelModal";
import { useCopy } from "../../i18n/locale";
import type { FishSpeciesId, RewardStickerId } from "./fishingCatalog";
import {
  cast,
  hook,
  initialFishingState,
  isCastInProgress,
  isOnTheLine,
  step,
  type FishingState,
  type Random,
} from "./fishingEngine";
import { CANVAS_HEIGHT, CANVAS_WIDTH, createFishingRenderer } from "./fishingRenderer";

type FishingStatsView = components["schemas"]["FishingStatsView"];

export const FISHING_STATS_QUERY_KEY = ["fishing-stats"] as const;
const PIXEL_STUDIO_MANIFEST_QUERY_KEY = ["pixel-studio-manifest"] as const;

type SessionHaul = {
  fishCaught: number;
  gold: number;
  best: { speciesId: FishSpeciesId; gold: number } | null;
  newStickerIds: string[];
};

/** Reads Math.random at call time, so a page-level override is honoured. */
const liveRandom: Random = () => Math.random();

const EMPTY_HAUL: SessionHaul = { fishCaught: 0, gold: 0, best: null, newStickerIds: [] };

type FishingWaitingSectionProps = {
  /** True while Gus is generating (GENERATING / REGENERATING). */
  generating: boolean;
  /** True once the new result is on the page (the draft is REVIEWABLE). */
  resultReady: boolean;
  /** Bring the freshly served dish into view. */
  onShowResult?: () => void;
  /** Injected for tests; defaults to Math.random. */
  random?: Random;
};

const PHASE_STATUS = {
  WAITING_BITE: "fishingWaiting",
  BITE_WINDOW: "fishingBite",
  REELING: "fishingReeling",
} as const;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target.tagName)
  );
}

/**
 * Optional pixel fishing corner shown while Ask Gus generates (Tech Pack T3B).
 *
 * The game runs entirely in the browser and never touches the generation
 * stream. When Gus finishes while a fish is on the line, the section stays
 * mounted ("gentle reel-in"): a cheer banner offers to show the dish now, and
 * the joint celebration opens once this cast ends. Players who never caught a
 * fish this round see the result with no popup at all.
 */
export function FishingWaitingSection({
  generating,
  resultReady,
  onShowResult,
  random = liveRandom,
}: FishingWaitingSectionProps) {
  const copy = useCopy();
  const queryClient = useQueryClient();

  const [game, setGame] = useState<FishingState>(initialFishingState);
  const [open, setOpen] = useState(false);
  const [holdingForCast, setHoldingForCast] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [haul, setHaul] = useState<SessionHaul>(EMPTY_HAUL);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastUnlocked, setLastUnlocked] = useState<string[]>([]);

  const gameRef = useRef(game);
  const holdingRef = useRef(false);
  const randomRef = useRef(random);
  const haulRef = useRef(haul);
  const resultReadyRef = useRef(resultReady);
  const holdingForCastRef = useRef(false);
  const handledOutcomeRef = useRef<FishingState["outcome"]>(null);
  const handledEndRef = useRef<FishingState | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wasGeneratingRef = useRef(false);

  randomRef.current = random;
  resultReadyRef.current = resultReady;
  haulRef.current = haul;

  // A fish on the line keeps the corner mounted in the very render where
  // generation ends, before the hold effect below has run; otherwise React
  // would remount the stage and swap in a blank canvas mid-reel.
  const keepCast = open && isOnTheLine(game.phase);
  const cornerVisible = generating || holdingForCast || keepCast;
  const visible = cornerVisible || celebrating;

  const stats = useQuery({
    queryKey: FISHING_STATS_QUERY_KEY,
    queryFn: async (): Promise<FishingStatsView> => {
      const { data, error } = await apiClient.GET("/api/v1/fishing/stats");
      if (error || !data) {
        throw new Error("fishing stats unavailable");
      }
      return data;
    },
    enabled: visible,
    staleTime: 30_000,
  });

  const updateGame = useCallback((next: FishingState) => {
    gameRef.current = next;
    setGame(next);
  }, []);

  const putRodAway = useCallback(() => {
    holdingRef.current = false;
    setOpen(false);
    updateGame(initialFishingState());
  }, [updateGame]);

  /** Close the waiting corner after the round; celebrate only a real haul. */
  const finishRound = useCallback(() => {
    holdingForCastRef.current = false;
    setHoldingForCast(false);
    putRodAway();
    if (resultReadyRef.current && haulRef.current.fishCaught > 0) {
      setCelebrating(true);
    }
  }, [putRodAway]);

  // Generation start / end. A cast with a fish on the line is never cut short.
  useEffect(() => {
    const wasGenerating = wasGeneratingRef.current;
    wasGeneratingRef.current = generating;
    if (generating && !wasGenerating) {
      setHaul(EMPTY_HAUL);
      haulRef.current = EMPTY_HAUL;
      setCelebrating(false);
      setLastUnlocked([]);
      holdingForCastRef.current = false;
      setHoldingForCast(false);
      return;
    }
    if (!generating && wasGenerating) {
      if (isOnTheLine(gameRef.current.phase)) {
        holdingForCastRef.current = true;
        setHoldingForCast(true);
      } else {
        finishRound();
      }
    }
  }, [generating, finishRound]);

  const recordCatch = useCallback(
    async (outcome: NonNullable<FishingState["outcome"]>) => {
      setSaveFailed(false);
      const { data, error } = await apiClient.POST("/api/v1/fishing/catches", {
        body: { speciesId: outcome.speciesId, goldEarned: outcome.goldEarned, perfect: outcome.perfect },
      });
      if (error || !data) {
        setSaveFailed(true);
        return;
      }
      queryClient.setQueryData(FISHING_STATS_QUERY_KEY, data.stats);
      if (data.newlyUnlockedStickerIds.length > 0) {
        setLastUnlocked(data.newlyUnlockedStickerIds);
        setHaul((current) => {
          const next = {
            ...current,
            newStickerIds: [...current.newStickerIds, ...data.newlyUnlockedStickerIds],
          };
          haulRef.current = next;
          return next;
        });
        void queryClient.invalidateQueries({ queryKey: PIXEL_STUDIO_MANIFEST_QUERY_KEY });
      }
    },
    [queryClient],
  );

  // A cast just ended: bank the fish, and release a held-open round.
  useEffect(() => {
    if (game.phase !== "CAUGHT" && game.phase !== "ESCAPED") {
      return;
    }
    if (handledEndRef.current === game) {
      return;
    }
    handledEndRef.current = game;
    const outcome = game.outcome;
    if (game.phase === "CAUGHT" && outcome && handledOutcomeRef.current !== outcome) {
      handledOutcomeRef.current = outcome;
      const current = haulRef.current;
      const next: SessionHaul = {
        ...current,
        fishCaught: current.fishCaught + 1,
        gold: current.gold + outcome.goldEarned,
        best:
          !current.best || outcome.goldEarned > current.best.gold
            ? { speciesId: outcome.speciesId, gold: outcome.goldEarned }
            : current.best,
      };
      haulRef.current = next;
      setHaul(next);
      setLastUnlocked([]);
      void recordCatch(outcome);
    }
    if (holdingForCastRef.current) {
      finishRound();
    }
  }, [game, finishRound, recordCatch]);

  // Animation loop: runs only while the rod is out.
  useEffect(() => {
    if (!open) {
      return;
    }
    const renderer = canvasRef.current ? createFishingRenderer(canvasRef.current) : null;
    let frame = 0;
    let last: number | null = null;
    let alive = true;
    const tick = (now: number) => {
      if (!alive) {
        return;
      }
      const dt = last === null ? 0 : (now - last) / 1000;
      last = now;
      const previous = gameRef.current;
      const next = step(previous, dt, holdingRef.current, randomRef.current);
      gameRef.current = next;
      renderer?.draw(next, now / 1000);
      if (next.phase !== previous.phase) {
        setGame(next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
    };
  }, [open]);

  const press = useCallback(() => {
    const current = gameRef.current;
    if (current.phase === "BITE_WINDOW") {
      updateGame(hook(current, randomRef.current));
    }
    holdingRef.current = true;
  }, [updateGame]);

  const release = useCallback(() => {
    holdingRef.current = false;
  }, []);

  // Space reels too, but never steals typing or button presses elsewhere.
  const castActive = isCastInProgress(game.phase);
  useEffect(() => {
    if (!open || !castActive) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== "Space" || isEditableTarget(event.target)) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) {
        press();
      }
    }
    function onKeyUp(event: KeyboardEvent) {
      if (event.code === "Space") {
        release();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("pointerup", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("blur", release);
    };
  }, [open, castActive, press, release]);

  function onCast() {
    holdingRef.current = false;
    setOpen(true);
    setLastUnlocked([]);
    updateGame(cast(randomRef.current));
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    press();
  }

  function onShowDishNow() {
    finishRound();
    onShowResult?.();
  }

  function onCloseCelebration() {
    setCelebrating(false);
    setHaul(EMPTY_HAUL);
    haulRef.current = EMPTY_HAUL;
    onShowResult?.();
  }

  const fishName = (id: string) => copy.fishingSpeciesNames[id as FishSpeciesId] ?? id;
  const stickerName = (id: string) => copy.fishingRewardStickerNames[id as RewardStickerId] ?? id;
  const stickerList = (ids: string[]) => ids.map(stickerName).join(copy.fishingListSeparator);

  if (!visible) {
    return null;
  }

  const lifetime = stats.data;
  const outcome = game.phase === "CAUGHT" ? game.outcome : null;
  const statusKey = game.phase in PHASE_STATUS ? PHASE_STATUS[game.phase as keyof typeof PHASE_STATUS] : null;

  return (
    <>
      {cornerVisible && (
        <section className="card fishing-corner" aria-label={copy.fishingTitle}>
          {holdingForCast && resultReady && (
            <div className="fishing-cheer-banner" role="status">
              <p>{copy.fishingDishReadyBanner}</p>
              <button className="btn btn-primary btn-small" type="button" onClick={onShowDishNow}>
                {copy.fishingShowDishNow}
              </button>
            </div>
          )}
          <div className="fishing-corner__heading">
            <div className="fishing-corner__title">
              <img
                className="fishing-angler-portrait"
                src={anglerPortraitUrl}
                alt={copy.fishingAnglerAlt}
                width={64}
                height={64}
              />
              <div>
                <p className="eyebrow">{copy.fishingEyebrow}</p>
                <h2>{copy.fishingTitle}</h2>
              </div>
            </div>
            {lifetime && (
              <p className="fishing-lifetime" aria-label={copy.fishingLifetimeAria}>
                <img src={basketTrophyUrl} alt="" width={24} height={24} />
                <span>
                  {copy.fishingLifetimeBadge
                    .replace("{count}", String(lifetime.totalFishCaught))
                    .replace("{gold}", String(lifetime.totalGoldEarned))}
                </span>
              </p>
            )}
          </div>

          {!open ? (
            <div className="fishing-corner__intro">
              <img className="fishing-river" src={riverUrl} alt="" width={320} height={96} />
              <p className="hint">{copy.fishingIntro}</p>
              <button className="btn btn-primary" type="button" onClick={onCast}>
                {copy.fishingCastButton}
              </button>
            </div>
          ) : (
            <div className="fishing-corner__game">
              <div
                className="fishing-stage"
                role="button"
                tabIndex={0}
                aria-label={copy.fishingStageLabel}
                data-phase={game.phase}
                onPointerDown={onPointerDown}
                onPointerUp={release}
                onPointerCancel={release}
                onContextMenu={(event) => event.preventDefault()}
              >
                <canvas ref={canvasRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} />
              </div>
              <div className="fishing-status" aria-live="polite">
                {statusKey && <p className={`fishing-status__line is-${game.phase.toLowerCase()}`}>{copy[statusKey]}</p>}
                {outcome && (
                  <p className="fishing-status__line is-caught">
                    {copy.fishingCaught
                      .replace("{fish}", fishName(outcome.speciesId))
                      .replace("{gold}", String(outcome.goldEarned))}
                    {outcome.perfect && <strong className="fishing-perfect">{copy.fishingPerfect}</strong>}
                    {outcome.treasureGold > 0 && (
                      <span className="fishing-treasure">
                        {copy.fishingTreasure.replace("{gold}", String(outcome.treasureGold))}
                      </span>
                    )}
                  </p>
                )}
                {game.phase === "ESCAPED" && (
                  <p className="fishing-status__line is-escaped">
                    {game.escapeReason === "missed-bite" ? copy.fishingMissedBite : copy.fishingEscaped}
                  </p>
                )}
                {lastUnlocked.length > 0 && (
                  <p className="fishing-unlock">
                    {copy.fishingStickerUnlocked.replace("{stickers}", stickerList(lastUnlocked))}
                  </p>
                )}
                {saveFailed && <p className="hint">{copy.fishingSaveFailed}</p>}
              </div>
              <div className="fishing-actions">
                {!castActive && (
                  <button className="btn btn-primary btn-small" type="button" onClick={onCast}>
                    {copy.fishingCastAgain}
                  </button>
                )}
                {!holdingForCast && (
                  <button className="btn btn-small" type="button" onClick={putRodAway}>
                    {copy.fishingPutRodAway}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {celebrating && (
        <PixelModal
          title={copy.fishingCelebrationTitle}
          onClose={onCloseCelebration}
          footer={
            <button className="btn btn-primary" type="button" onClick={onCloseCelebration}>
              {copy.fishingCelebrationClose}
            </button>
          }
        >
          <div className="fishing-celebration">
            <div className="fishing-confetti" aria-hidden="true">
              {Array.from({ length: 14 }, (_, index) => (
                <span key={index} style={{ ["--i" as string]: index }} />
              ))}
            </div>
            <div className="fishing-celebration__hero">
              <img
                src={anglerPortraitUrl}
                alt={copy.fishingAnglerAlt}
                width={64}
                height={64}
                className="fishing-angler-portrait"
              />
              <img src={basketTrophyUrl} alt="" width={72} height={72} className="fishing-celebration__trophy" />
            </div>
            <p>{copy.fishingCelebrationIntro}</p>
            <ul className="fishing-celebration__facts">
              <li>{copy.fishingCelebrationFish.replace("{count}", String(haul.fishCaught))}</li>
              <li>
                <img src={coinUrl} alt="" width={12} height={12} />
                {copy.fishingCelebrationGold.replace("{gold}", String(haul.gold))}
              </li>
              {haul.best && (
                <li>
                  {copy.fishingCelebrationBest
                    .replace("{fish}", fishName(haul.best.speciesId))
                    .replace("{gold}", String(haul.best.gold))}
                </li>
              )}
              {haul.newStickerIds.length > 0 && (
                <li className="fishing-celebration__stickers">
                  {copy.fishingCelebrationStickers.replace("{stickers}", stickerList(haul.newStickerIds))}
                </li>
              )}
            </ul>
            {haul.newStickerIds.length > 0 && <p className="hint">{copy.fishingCelebrationStickerHint}</p>}
          </div>
        </PixelModal>
      )}
    </>
  );
}
