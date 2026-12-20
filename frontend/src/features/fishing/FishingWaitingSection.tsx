import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import anglerPortraitUrl from "../../assets/fishing/angler-portrait.png";
import basketTrophyUrl from "../../assets/fishing/basket-trophy.png";
import coinUrl from "../../assets/fishing/coin-g.png";
import riverUrl from "../../assets/fishing/river-strip-bg.png";
import { PixelModal } from "../../components/ui/PixelModal";
import { useCopy } from "../../i18n/locale";
import { FishingStageCanvas } from "./FishingStageCanvas";
import type { FishSpeciesId, RewardStickerId } from "./fishingCatalog";
import { isCastInProgress, type FishingState, type Random } from "./fishingEngine";
import { liveRandom, useFishingSession } from "./useFishingSession";

// The shared ledger keys moved to fishingQueries.ts (Tech Pack T6A2); kept here
// for existing importers.
export { FISHING_SHOP_QUERY_KEY, FISHING_STATS_QUERY_KEY } from "./fishingQueries";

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
  /** Gus's progress card, set beside the river while he works (Tech Pack T9B). */
  progressPanel?: ReactNode;
  /** Injected for tests; defaults to Math.random. */
  random?: Random;
};

const PHASE_STATUS = {
  WAITING_BITE: "fishingWaiting",
  BITE_WINDOW: "fishingBite",
  REELING: "fishingReeling",
} as const;

/**
 * Optional pixel fishing corner shown while Ask Gus generates (Tech Pack T3B).
 *
 * The game runs entirely in the browser and never touches the generation
 * stream. Tech Pack T4D serializes the two: when Gus succeeds or fails while
 * a cast is in progress (waiting for a bite, bite window or reeling), the cast
 * is never cut short. Once it ends (caught or escaped) a gentle hand-over opens
 * — "let's take a look" on success, "want to try again?" on failure. Players
 * who never picked up the rod see the result with no popup at all.
 *
 * Tech Pack T9B: the river and Gus's progress share one two-column hub, and
 * the player can stop fishing at any moment. While Gus works that only puts
 * the rod away; once he has news it drops the cast and goes straight to the
 * result or the error. Fish already landed stay banked either way.
 *
 * Tech Pack T6A2: the game itself (controls, loop, banking) is the shared
 * `useFishingSession` + `FishingStageCanvas`, also behind the Fishing Break page.
 */
export function FishingWaitingSection({
  generationOutcome,
  onShowResult,
  onRetryGeneration,
  progressPanel,
  random = liveRandom,
}: FishingWaitingSectionProps) {
  const copy = useCopy();

  const [open, setOpen] = useState(false);
  const [holdingForCast, setHoldingForCast] = useState(false);
  const [pendingHandoff, setPendingHandoff] = useState<Handoff | null>(null);
  const [handoff, setHandoff] = useState<Handoff | null>(null);

  const openRef = useRef(open);
  const holdingForCastRef = useRef(false);
  const pendingHandoffRef = useRef<Handoff | null>(null);
  const handoffTimerRef = useRef<number | null>(null);
  const wasGeneratingRef = useRef(false);
  const settleRef = useRef<(state: FishingState) => void>(() => undefined);

  openRef.current = open;

  const session = useFishingSession({
    running: open,
    random,
    onCastSettled: (state) => settleRef.current(state),
  });
  const { game, gameRef, haul, haulRef, saveFailed, lastUnlocked, castActive, resetGame, resetHaul } = session;

  const generating = generationOutcome === "running";
  // A cast in progress keeps the corner mounted in the very render where
  // generation ends, before the hold effect below has run; otherwise React
  // would remount the stage and swap in a blank canvas mid-cast.
  const keepCast = open && isCastInProgress(game.phase);
  const holding = !generating && (holdingForCast || keepCast);
  const cornerVisible = generating || holding;
  const visible = cornerVisible || handoff !== null;
  // What Gus has to say while the last cast plays out (null: cancelled).
  const settled: Handoff | null = holdingForCast
    ? pendingHandoff
    : generationOutcome === "success" || generationOutcome === "error"
      ? generationOutcome
      : null;

  const putRodAway = useCallback(() => {
    setOpen(false);
    resetGame();
  }, [resetGame]);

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
      resetHaul();
      setHandoff(null);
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
  }, [generating, generationOutcome, finishRound, clearHandoffTimer, gameRef, haulRef, resetHaul]);

  // A cast just ended (the session already banked the fish): release a
  // held-open round, after a moment to admire a landed fish.
  settleRef.current = (state: FishingState) => {
    if (!holdingForCastRef.current) {
      return;
    }
    const next = pendingHandoffRef.current;
    if (state.phase === "CAUGHT") {
      clearHandoffTimer();
      handoffTimerRef.current = window.setTimeout(() => {
        handoffTimerRef.current = null;
        finishRound(next);
      }, HANDOFF_ADMIRE_MS);
    } else {
      finishRound(next);
    }
  };

  function onCast() {
    setOpen(true);
    session.cast();
  }

  /** Stop fishing now: the unfinished cast is dropped, banked fish stay. */
  function onEndFishing() {
    if (!holding) {
      putRodAway();
      return;
    }
    // Take the hub off the page first, so the scroll lands on the result
    // where it ends up rather than where it was.
    flushSync(() => finishRound(null));
    if (settled) {
      onShowResult?.();
    }
  }

  function closeHandoff() {
    setHandoff(null);
    resetHaul();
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
  const endLabel =
    !holding || !settled
      ? copy.fishingPutRodAway
      : settled === "success"
        ? copy.fishingEndSeeResult
        : copy.fishingEndSeeReason;
  const side = holding ? <GusSettledCard outcome={settled} onEnd={onEndFishing} /> : progressPanel;

  return (
    <>
      {cornerVisible && (
        <div className={`gus-waiting-hub${side ? "" : " is-solo"}`} data-testid="gus-waiting-hub">
          <section className="fishing-corner" aria-label={copy.fishingTitle}>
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
                <button className="btn btn-primary" type="button" onClick={onCast}>
                  {copy.fishingCastButton}
                </button>
              </div>
            ) : (
              <div className="fishing-corner__game">
                <FishingStageCanvas session={session} label={copy.fishingStageLabel} variant="compact" />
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
                  {!castActive && !holding && (
                    <button className="btn btn-primary btn-small" type="button" onClick={onCast}>
                      {copy.fishingCastAgain}
                    </button>
                  )}
                  <button
                    className={`btn btn-small${holding && settled ? " btn-ai-assist" : ""}`}
                    type="button"
                    onClick={onEndFishing}
                  >
                    {endLabel}
                  </button>
                </div>
              </div>
            )}
          </section>
          {side && <div className={`gus-waiting-hub__side${holding ? " is-settled" : ""}`}>{side}</div>}
        </div>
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

/** The side card once Gus has settled while a cast is still under way (T9B). */
function GusSettledCard({ outcome, onEnd }: { outcome: Handoff | null; onEnd: () => void }) {
  const copy = useCopy();
  const text =
    outcome === "success"
      ? { title: copy.gusSettledSuccessTitle, hint: copy.gusSettledSuccessHint, action: copy.gusSettledSuccessAction }
      : outcome === "error"
        ? { title: copy.gusSettledErrorTitle, hint: copy.gusSettledErrorHint, action: copy.gusSettledErrorAction }
        : { title: copy.gusSettledCancelledTitle, hint: copy.gusSettledCancelledHint, action: null };
  return (
    <div className={`gus-settled is-${outcome ?? "cancelled"}`}>
      <img src="/assets/ui/gus-portrait-2.png" alt={copy.gusName} width={96} height={96} />
      <div role="status">
        <h2>{text.title}</h2>
        <p>{text.hint}</p>
      </div>
      {text.action && (
        <button className="btn btn-primary" type="button" onClick={onEnd}>
          {text.action}
        </button>
      )}
    </div>
  );
}
