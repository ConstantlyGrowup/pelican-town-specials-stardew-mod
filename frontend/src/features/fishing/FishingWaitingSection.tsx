import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { apiClient } from "../../api/client";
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
  step,
  type FishingState,
  type Random,
} from "./fishingEngine";
import { CANVAS_HEIGHT, CANVAS_WIDTH, createFishingRenderer } from "./fishingRenderer";


export const FISHING_STATS_QUERY_KEY = ["fishing-stats"] as const;
export const FISHING_SHOP_QUERY_KEY = ["fishing-shop"] as const;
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

/** Where Gus's round stands, as the page sees it (Tech Pack T4D). */
export type GenerationOutcome = "idle" | "running" | "success" | "error" | "cancelled";

/** The hand-over shown once fishing and generation have both settled. */
type Handoff = "success" | "error";

/** A landed fish stays held up this long before the hand-over opens. */
export const HANDOFF_ADMIRE_MS = 450;

type FishingWaitingSectionProps = {
  /** Gus's round: "running" while GENERATING / REGENERATING. */
  generationOutcome: GenerationOutcome;
  /** Bring the freshly served dish (or the error details) into view. */
  onShowResult?: () => void;
  /** Start a failed round again. */
  onRetryGeneration?: () => void;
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
 * stream. Tech Pack T4D serializes the two: when Gus succeeds or fails while
 * a cast is in progress (waiting for a bite, bite window or reeling), the cast
 * is never cut short. Once it ends (caught or escaped) a gentle hand-over opens
 * — "let's take a look" on success, "want to try again?" on failure. Players
 * who never picked up the rod see the result with no popup at all.
 */
export function FishingWaitingSection({
  generationOutcome,
  onShowResult,
  onRetryGeneration,
  random = liveRandom,
}: FishingWaitingSectionProps) {
  const copy = useCopy();
  const queryClient = useQueryClient();

  const [game, setGame] = useState<FishingState>(initialFishingState);
  const [open, setOpen] = useState(false);
  const [holdingForCast, setHoldingForCast] = useState(false);
  const [pendingHandoff, setPendingHandoff] = useState<Handoff | null>(null);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [haul, setHaul] = useState<SessionHaul>(EMPTY_HAUL);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastUnlocked, setLastUnlocked] = useState<string[]>([]);

  const gameRef = useRef(game);
  const holdingRef = useRef(false);
  const randomRef = useRef(random);
  const haulRef = useRef(haul);
  const openRef = useRef(open);
  const holdingForCastRef = useRef(false);
  const pendingHandoffRef = useRef<Handoff | null>(null);
  const handoffTimerRef = useRef<number | null>(null);
  const handledOutcomeRef = useRef<FishingState["outcome"]>(null);
  const handledEndRef = useRef<FishingState | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wasGeneratingRef = useRef(false);

  randomRef.current = random;
  haulRef.current = haul;
  openRef.current = open;

  const generating = generationOutcome === "running";
  // A cast in progress keeps the corner mounted in the very render where
  // generation ends, before the hold effect below has run; otherwise React
  // would remount the stage and swap in a blank canvas mid-cast.
  const keepCast = open && isCastInProgress(game.phase);
  const cornerVisible = generating || holdingForCast || keepCast;
  const visible = cornerVisible || handoff !== null;


  const updateGame = useCallback((next: FishingState) => {
    gameRef.current = next;
    setGame(next);
  }, []);

  const putRodAway = useCallback(() => {
    holdingRef.current = false;
    setOpen(false);
    updateGame(initialFishingState());
  }, [updateGame]);

  const clearHandoffTimer = useCallback(() => {
    if (handoffTimerRef.current !== null) {
      window.clearTimeout(handoffTimerRef.current);
      handoffTimerRef.current = null;
    }
  }, []);

  /** Close the waiting corner after the round and open the hand-over, if any. */
  const finishRound = useCallback(
    (next: Handoff | null) => {
      clearHandoffTimer();
      holdingForCastRef.current = false;
      pendingHandoffRef.current = null;
      setHoldingForCast(false);
      setPendingHandoff(null);
      putRodAway();
      setHandoff(next);
    },
    [clearHandoffTimer, putRodAway],
  );

  useEffect(() => clearHandoffTimer, [clearHandoffTimer]);

  // Generation start / end. A cast in progress is never cut short: the result
  // waits for it, and the hand-over opens once the cast is over.
  useEffect(() => {
    const wasGenerating = wasGeneratingRef.current;
    wasGeneratingRef.current = generating;
    if (generating && !wasGenerating) {
      clearHandoffTimer();
      setHaul(EMPTY_HAUL);
      haulRef.current = EMPTY_HAUL;
      setHandoff(null);
      setLastUnlocked([]);
      holdingForCastRef.current = false;
      pendingHandoffRef.current = null;
      setHoldingForCast(false);
      setPendingHandoff(null);
      return;
    }
    if (!generating && wasGenerating) {
      const settled: Handoff | null =
        generationOutcome === "success" || generationOutcome === "error" ? generationOutcome : null;
      if (openRef.current && isCastInProgress(gameRef.current.phase)) {
        holdingForCastRef.current = true;
        pendingHandoffRef.current = settled;
        setHoldingForCast(true);
        setPendingHandoff(settled);
        return;
      }
      // Only someone who went fishing this round gets a hand-over popup.
      const fished = openRef.current || haulRef.current.fishCaught > 0;
      finishRound(fished ? settled : null);
    }
  }, [generating, generationOutcome, finishRound, clearHandoffTimer]);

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
      // The codex, Willy's wallet and the blueprint stickers all read this tally.
      void queryClient.invalidateQueries({ queryKey: FISHING_SHOP_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: PIXEL_STUDIO_MANIFEST_QUERY_KEY });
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
      const next = pendingHandoffRef.current;
      if (game.phase === "CAUGHT") {
        // Let the player admire the fish Abigail holds up for a moment.
        clearHandoffTimer();
        handoffTimerRef.current = window.setTimeout(() => {
          handoffTimerRef.current = null;
          finishRound(next);
        }, HANDOFF_ADMIRE_MS);
      } else {
        finishRound(next);
      }
    }
  }, [game, finishRound, recordCatch, clearHandoffTimer]);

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
    finishRound(null);
    onShowResult?.();
  }

  function closeHandoff() {
    setHandoff(null);
    setHaul(EMPTY_HAUL);
    haulRef.current = EMPTY_HAUL;
  }

  function onSeeResult() {
    closeHandoff();
    onShowResult?.();
  }

  function onRetryFromHandoff() {
    closeHandoff();
    onRetryGeneration?.();
  }

  const fishName = (id: string) => copy.fishingSpeciesNames[id as FishSpeciesId] ?? id;
  const stickerName = (id: string) => copy.fishingRewardStickerNames[id as RewardStickerId] ?? id;
  const stickerList = (ids: string[]) => ids.map(stickerName).join(copy.fishingListSeparator);

  if (!visible) {
    return null;
  }

  const outcome = game.phase === "CAUGHT" ? game.outcome : null;
  const statusKey = game.phase in PHASE_STATUS ? PHASE_STATUS[game.phase as keyof typeof PHASE_STATUS] : null;

  return (
    <>
      {cornerVisible && (
        <section className="card fishing-corner" aria-label={copy.fishingTitle}>
          {holdingForCast && pendingHandoff === "success" && (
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
            <p className="fishing-lifetime fishing-round" aria-label={copy.fishingRoundAria} data-testid="fishing-round">
              <img src={basketTrophyUrl} alt="" width={24} height={24} />
              <span>
                {copy.fishingRoundBadge
                  .replace("{count}", String(haul.fishCaught))
                  .replace("{gold}", String(haul.gold))}
              </span>
            </p>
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

      {handoff && (
        <PixelModal
          title={handoff === "success" ? copy.gusHandoffSuccessTitle : copy.gusHandoffErrorTitle}
          onClose={handoff === "success" ? onSeeResult : closeHandoff}
          footer={
            handoff === "success" ? (
              <button className="btn btn-primary" type="button" onClick={onSeeResult}>
                {copy.gusHandoffSeeResult}
              </button>
            ) : (
              <>
                {onRetryGeneration && (
                  <button className="btn btn-primary" type="button" onClick={onRetryFromHandoff}>
                    {copy.gusHandoffRetry}
                  </button>
                )}
                <button className="btn" type="button" onClick={onSeeResult}>
                  {copy.gusHandoffDetails}
                </button>
              </>
            )
          }
        >
          <div className={`fishing-celebration fishing-handoff is-${handoff}`} data-testid="gus-handoff">
            {handoff === "success" && haul.fishCaught > 0 && (
              <div className="fishing-confetti" aria-hidden="true">
                {Array.from({ length: 14 }, (_, index) => (
                  <span key={index} style={{ ["--i" as string]: index }} />
                ))}
              </div>
            )}
            <div className="fishing-celebration__hero">
              <img src="/assets/ui/gus-portrait-2.png" alt={copy.gusName} width={64} height={64} className="fishing-gus-portrait" />
              <img
                src={anglerPortraitUrl}
                alt={copy.fishingAnglerAlt}
                width={64}
                height={64}
                className="fishing-angler-portrait"
              />
            </div>
            <p className="fishing-handoff__message">
              {handoff === "success" ? copy.gusHandoffSuccessMessage : copy.gusHandoffErrorMessage}
            </p>
            {haul.fishCaught > 0 && (
              <>
                {handoff === "error" && (
                  <p className="fishing-handoff__safe">
                    {copy.gusHandoffHaulSafe
                      .replace("{count}", String(haul.fishCaught))
                      .replace("{gold}", String(haul.gold))}
                  </p>
                )}
                {handoff === "success" && (
                  <ul className="fishing-celebration__facts">
                    <li>{copy.fishingCelebrationFish.replace("{count}", String(haul.fishCaught))}</li>
                    <li>
                      <img src={coinUrl} alt="" width={12} height={12} />
                      {copy.gusHandoffGoldBanked.replace("{gold}", String(haul.gold))}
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
                )}
                <p className="hint fishing-shop-hint">{copy.fishingCelebrationShopHint}</p>
              </>
            )}
          </div>
        </PixelModal>
      )}
    </>
  );
}
