import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { apiClient } from "../../api/client";
import type { FishSpeciesId } from "./fishingCatalog";
import {
  cast as castLine,
  hook,
  initialFishingState,
  isCastInProgress,
  step,
  type FishingState,
  type Random,
} from "./fishingEngine";
import {
  FISHING_SHOP_QUERY_KEY,
  FISHING_STATS_QUERY_KEY,
  PIXEL_STUDIO_MANIFEST_QUERY_KEY,
} from "./fishingQueries";
import { createFishingRenderer } from "./fishingRenderer";
import { useCheckAchievements } from "../achievements/useAchievementWatcher";

/** One landed fish in this session's basket, newest first. */
export type BasketCatch = {
  id: string;
  speciesId: FishSpeciesId;
  goldEarned: number;
  perfect: boolean;
  treasureGold: number;
  /** The first ever catch of this species: its codex cell just lit up. */
  newlyLit: boolean;
};

export type SessionHaul = {
  fishCaught: number;
  gold: number;
  best: { speciesId: FishSpeciesId; gold: number } | null;
  newStickerIds: string[];
  recentCatches: BasketCatch[];
};

export const EMPTY_HAUL: SessionHaul = {
  fishCaught: 0,
  gold: 0,
  best: null,
  newStickerIds: [],
  recentCatches: [],
};

export const RECENT_CATCH_LIMIT = 12;

/** Reads Math.random at call time, so a page-level override is honoured. */
export const liveRandom: Random = () => Math.random();

type FishingSessionOptions = {
  /** Run the animation loop (and draw) while true. */
  running: boolean;
  /** Injected for tests; defaults to Math.random. */
  random?: Random;
  /** Clicking the river or pressing Space casts again when no cast is under way. */
  allowQuickCast?: boolean;
  /** Called once per cast that ends (caught or escaped), after the fish is banked. */
  onCastSettled?: (state: FishingState) => void;
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target.tagName)
  );
}

let catchSerial = 0;

/**
 * The single fishing controller behind the Ask Gus waiting corner and the
 * Fishing Break page (Tech Pack T6A2): state machine, animation loop, pointer
 * and Space controls, and banking every catch into the shared ledger.
 */
export function useFishingSession({
  running,
  random = liveRandom,
  allowQuickCast = false,
  onCastSettled,
}: FishingSessionOptions) {
  const queryClient = useQueryClient();
  const checkAchievements = useCheckAchievements();
  const [game, setGame] = useState<FishingState>(initialFishingState);
  const [haul, setHaulState] = useState<SessionHaul>(EMPTY_HAUL);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastUnlocked, setLastUnlocked] = useState<string[]>([]);

  const gameRef = useRef(game);
  const holdingRef = useRef(false);
  const randomRef = useRef(random);
  const haulRef = useRef(haul);
  const settledRef = useRef(onCastSettled);
  const handledOutcomeRef = useRef<FishingState["outcome"]>(null);
  const handledEndRef = useRef<FishingState | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  randomRef.current = random;
  settledRef.current = onCastSettled;

  const updateGame = useCallback((next: FishingState) => {
    gameRef.current = next;
    setGame(next);
  }, []);

  const setHaul = useCallback((next: SessionHaul | ((current: SessionHaul) => SessionHaul)) => {
    const value = typeof next === "function" ? next(haulRef.current) : next;
    haulRef.current = value;
    setHaulState(value);
  }, []);

  const resetGame = useCallback(() => {
    holdingRef.current = false;
    updateGame(initialFishingState());
  }, [updateGame]);

  const resetHaul = useCallback(() => {
    setHaul(EMPTY_HAUL);
    setLastUnlocked([]);
  }, [setHaul]);

  const recordCatch = useCallback(
    async (outcome: NonNullable<FishingState["outcome"]>, catchId: string) => {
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
      void checkAchievements();
      const counts = (data.stats as { speciesCatchCounts?: Record<string, number> }).speciesCatchCounts;
      const newlyLit = counts?.[outcome.speciesId] === 1;
      const unlocked = data.newlyUnlockedStickerIds;
      if (unlocked.length > 0) {
        setLastUnlocked(unlocked);
      }
      if (newlyLit || unlocked.length > 0) {
        setHaul((current) => ({
          ...current,
          newStickerIds: [...current.newStickerIds, ...unlocked],
          recentCatches: current.recentCatches.map((entry) =>
            entry.id === catchId ? { ...entry, newlyLit } : entry,
          ),
        }));
      }
    },
    [checkAchievements, queryClient, setHaul],
  );

  // A cast just ended: bank the fish, then let the owner react.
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
      catchSerial += 1;
      const entry: BasketCatch = {
        id: `catch-${catchSerial}`,
        speciesId: outcome.speciesId,
        goldEarned: outcome.goldEarned,
        perfect: outcome.perfect,
        treasureGold: outcome.treasureGold,
        newlyLit: false,
      };
      setHaul((current) => ({
        ...current,
        fishCaught: current.fishCaught + 1,
        gold: current.gold + outcome.goldEarned,
        best:
          !current.best || outcome.goldEarned > current.best.gold
            ? { speciesId: outcome.speciesId, gold: outcome.goldEarned }
            : current.best,
        recentCatches: [entry, ...current.recentCatches].slice(0, RECENT_CATCH_LIMIT),
      }));
      setLastUnlocked([]);
      void recordCatch(outcome, entry.id);
    }
    settledRef.current?.(game);
  }, [game, recordCatch, setHaul]);

  // Animation loop: runs only while the stage is shown.
  useEffect(() => {
    if (!running) {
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
      holdingRef.current = false;
    };
  }, [running]);

  const cast = useCallback(() => {
    holdingRef.current = false;
    setLastUnlocked([]);
    setSaveFailed(false);
    updateGame(castLine(randomRef.current));
  }, [updateGame]);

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

  const castActive = isCastInProgress(game.phase);

  /** One press on the river: cast when idle (if allowed), otherwise hook / reel. */
  const pressStage = useCallback(() => {
    if (allowQuickCast && !isCastInProgress(gameRef.current.phase)) {
      cast();
      return;
    }
    press();
  }, [allowQuickCast, cast, press]);

  // Space reels too (and casts, when quick casting), but never steals typing
  // or button presses elsewhere. Listeners exist only while needed.
  const spaceActive = running && (castActive || allowQuickCast);
  useEffect(() => {
    if (!spaceActive) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== "Space" || isEditableTarget(event.target)) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) {
        pressStage();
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
  }, [spaceActive, pressStage, release]);

  const onStagePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      pressStage();
    },
    [pressStage],
  );

  return {
    game,
    gameRef,
    haul,
    haulRef,
    saveFailed,
    lastUnlocked,
    castActive,
    canvasRef,
    cast,
    release,
    onStagePointerDown,
    resetGame,
    resetHaul,
  };
}

export type FishingSession = ReturnType<typeof useFishingSession>;
