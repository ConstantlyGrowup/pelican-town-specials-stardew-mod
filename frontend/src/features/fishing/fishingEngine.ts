/**
 * Pure, frame-rate independent fishing state machine (Tech Pack T3B).
 *
 *   IDLE → WAITING_BITE (2.2–5.2 s) → BITE_WINDOW (0.95 s) → REELING → CAUGHT | ESCAPED
 *
 * Positions on the vertical meter run from 0 (bottom) to 1 (top). The green
 * bar falls under gravity, rises while the player holds, and bounces softly
 * off the bottom. Keeping the fish inside the bar fills the catch meter.
 * Every function returns a new state; randomness is injected for tests.
 */

import { pickSpecies, type FishSpecies } from "./fishingCatalog";

export type Random = () => number;

export type FishingPhase =
  | "IDLE"
  | "WAITING_BITE"
  | "BITE_WINDOW"
  | "REELING"
  | "CAUGHT"
  | "ESCAPED";

// Tech Pack T4B tuning: a natural wait, then a tug of war.
export const BITE_WAIT_MIN = 2.2;
export const BITE_WAIT_MAX = 5.2;
export const BITE_WINDOW_SECONDS = 0.95;

export const PROGRESS_START = 0.22;

/*
 * T6A2 follow-up: difficulty tiers. Everything that makes reeling hard scales
 * with the species' difficulty (0..1): an easy fish gets a wider green bar, a
 * faster-filling meter that drains slowly, and swims calmly; the rare fish get
 * a narrow bar and nervous darting.
 *
 * Tech Pack T9B: every tier is a real tug of war now. The follow-up eased the
 * top end: with ordinary 200 ms reactions the rare fish had become impossible,
 * and a badge nobody can earn keeps nobody playing.
 */
export const BAR_SIZE_EASY = 0.28;
export const BAR_SIZE_HARD = 0.22;
export const PROGRESS_GAIN_EASY = 0.17;
export const PROGRESS_GAIN_HARD = 0.14;
export const PROGRESS_LOSS_EASY = 0.1;
export const PROGRESS_LOSS_HARD = 0.13;

/** The hardest bar, kept for callers that have no species at hand. */
export const BAR_SIZE = BAR_SIZE_HARD;

type DifficultyCarrier = { difficulty: number } | null | undefined;

/** Slightly eased: the low tier stays friendly, the mid tier already puts up a fight. */
function lerp(easy: number, hard: number, difficulty: number): number {
  const d = Math.min(Math.max(difficulty, 0), 1) ** 1.15;
  return easy + (hard - easy) * d;
}

/** Height of the green bar (share of the meter) for this fish. */
export function barSizeFor(species: DifficultyCarrier): number {
  return species ? lerp(BAR_SIZE_EASY, BAR_SIZE_HARD, species.difficulty) : BAR_SIZE;
}

/** Catch-meter fill per second while the fish is inside the bar. */
export function progressGainFor(species: DifficultyCarrier): number {
  return species ? lerp(PROGRESS_GAIN_EASY, PROGRESS_GAIN_HARD, species.difficulty) : PROGRESS_GAIN_HARD;
}

/** Catch-meter drain per second while the fish is outside the bar. */
export function progressLossFor(species: DifficultyCarrier): number {
  return species ? lerp(PROGRESS_LOSS_EASY, PROGRESS_LOSS_HARD, species.difficulty) : PROGRESS_LOSS_HARD;
}
export const BAR_LIFT = 2.6;
export const BAR_GRAVITY = 2.1;
export const BAR_MAX_SPEED = 1.5;
export const BOTTOM_BOUNCE = 0.35;

export const FISH_MIN = 0.04;
export const FISH_MAX = 0.96;
/** A fresh target is always at least this far away, so no fish idles in place. */
export const MIN_TARGET_DISTANCE = 0.18;
export const HOOK_TARGET_MIN = 0.45;
export const HOOK_TARGET_SPAN = 0.35;

export const PERFECT_MULTIPLIER = 1.25;
export const TREASURE_CHANCE = 0.2;
export const TREASURE_GOLD_MIN = 100;
export const TREASURE_GOLD_MAX = 240;
export const TREASURE_GAIN_PER_SECOND = 0.55;
export const TREASURE_LOSS_PER_SECOND = 0.3;
export const MAX_CATCH_GOLD = 10_000;

/** Frames longer than this (a hidden tab, a debugger pause) are clamped. */
export const MAX_STEP_SECONDS = 0.05;

export type Treasure = {
  position: number;
  /** Reel time (s) when the chest surfaces. */
  appearsAt: number;
  progress: number;
  gold: number;
  collected: boolean;
};

export type CatchOutcome = {
  speciesId: FishSpecies["id"];
  baseGold: number;
  perfect: boolean;
  treasureGold: number;
  goldEarned: number;
};

export type EscapeReason = "missed-bite" | "slipped";

export type FishingState = {
  phase: FishingPhase;
  /** Seconds spent in the current phase. */
  timer: number;
  waitDuration: number;
  species: FishSpecies | null;
  barPosition: number;
  barVelocity: number;
  fishPosition: number;
  fishVelocity: number;
  fishTarget: number;
  progress: number;
  perfect: boolean;
  treasure: Treasure | null;
  outcome: CatchOutcome | null;
  escapeReason: EscapeReason | null;
};

export function initialFishingState(): FishingState {
  return {
    phase: "IDLE",
    timer: 0,
    waitDuration: 0,
    species: null,
    barPosition: 0,
    barVelocity: 0,
    fishPosition: BAR_SIZE / 2,
    fishVelocity: 0,
    fishTarget: BAR_SIZE / 2,
    progress: PROGRESS_START,
    perfect: true,
    treasure: null,
    outcome: null,
    escapeReason: null,
  };
}

/** A cast is active while a fish is on the line (or about to bite). */
export function isOnTheLine(phase: FishingPhase): boolean {
  return phase === "BITE_WINDOW" || phase === "REELING";
}

export function isCastInProgress(phase: FishingPhase): boolean {
  return phase === "WAITING_BITE" || isOnTheLine(phase);
}

export function cast(random: Random): FishingState {
  return {
    ...initialFishingState(),
    phase: "WAITING_BITE",
    waitDuration: BITE_WAIT_MIN + random() * (BITE_WAIT_MAX - BITE_WAIT_MIN),
    species: pickSpecies(random()),
  };
}

/** Set the hook. Only a click during the bite window lands the fish. */
export function hook(state: FishingState, random: Random): FishingState {
  if (state.phase !== "BITE_WINDOW") {
    return state;
  }
  const treasure: Treasure | null =
    random() < TREASURE_CHANCE
      ? {
          position: 0.15 + random() * 0.7,
          appearsAt: 0.8 + random() * 1.7,
          progress: 0,
          gold: Math.round(TREASURE_GOLD_MIN + random() * (TREASURE_GOLD_MAX - TREASURE_GOLD_MIN)),
          collected: false,
        }
      : null;
  return {
    ...state,
    phase: "REELING",
    timer: 0,
    barPosition: 0,
    barVelocity: 0,
    // The fish starts inside the bar but immediately bolts upward.
    fishPosition: BAR_SIZE / 2,
    fishVelocity: 0,
    fishTarget: HOOK_TARGET_MIN + random() * HOOK_TARGET_SPAN,
    progress: PROGRESS_START,
    perfect: true,
    treasure,
  };
}

/** Advance the simulation by `dt` seconds. */
export function step(state: FishingState, dt: number, holding: boolean, random: Random): FishingState {
  const seconds = Math.min(Math.max(dt, 0), MAX_STEP_SECONDS);
  switch (state.phase) {
    case "WAITING_BITE": {
      const timer = state.timer + seconds;
      return timer >= state.waitDuration
        ? { ...state, phase: "BITE_WINDOW", timer: 0 }
        : { ...state, timer };
    }
    case "BITE_WINDOW": {
      const timer = state.timer + seconds;
      return timer >= BITE_WINDOW_SECONDS
        ? { ...state, phase: "ESCAPED", timer: 0, escapeReason: "missed-bite" }
        : { ...state, timer };
    }
    case "REELING":
      return reel(state, seconds, holding, random);
    default:
      return state;
  }
}

export function stepBar(position: number, velocity: number, dt: number, holding: boolean, size = BAR_SIZE) {
  let nextVelocity = velocity + (holding ? BAR_LIFT : -BAR_GRAVITY) * dt;
  nextVelocity = Math.min(Math.max(nextVelocity, -BAR_MAX_SPEED), BAR_MAX_SPEED);
  let nextPosition = position + nextVelocity * dt;
  const top = 1 - size;
  if (nextPosition <= 0) {
    nextPosition = 0;
    // A soft bounce off the bottom instead of a dead stop.
    nextVelocity = nextVelocity < 0 ? -nextVelocity * BOTTOM_BOUNCE : nextVelocity;
    if (Math.abs(nextVelocity) < 0.05) {
      nextVelocity = 0;
    }
  } else if (nextPosition >= top) {
    nextPosition = top;
    nextVelocity = Math.min(nextVelocity, 0);
  }
  return { position: nextPosition, velocity: nextVelocity };
}

export function isInBar(barPosition: number, target: number, size = BAR_SIZE): boolean {
  return target >= barPosition && target <= barPosition + size;
}

function reel(state: FishingState, dt: number, holding: boolean, random: Random): FishingState {
  const species = state.species;
  if (!species) {
    return state;
  }
  const timer = state.timer + dt;
  const size = barSizeFor(species);
  const bar = stepBar(state.barPosition, state.barVelocity, dt, holding, size);
  const fish = stepFish(state, species, dt, random);

  const inBar = isInBar(bar.position, fish.position, size);
  const progress = Math.min(
    1,
    Math.max(0, state.progress + (inBar ? progressGainFor(species) : -progressLossFor(species)) * dt),
  );
  const perfect = state.perfect && inBar;
  const treasure = stepTreasure(state.treasure, timer, bar.position, dt, size);

  const next: FishingState = {
    ...state,
    timer,
    barPosition: bar.position,
    barVelocity: bar.velocity,
    fishPosition: fish.position,
    fishVelocity: fish.velocity,
    fishTarget: fish.target,
    progress,
    perfect,
    treasure,
  };
  if (progress >= 1) {
    return { ...next, phase: "CAUGHT", timer: 0, outcome: catchOutcome(species, perfect, treasure) };
  }
  if (progress <= 0) {
    return { ...next, phase: "ESCAPED", timer: 0, escapeReason: "slipped" };
  }
  return next;
}

function stepFish(state: FishingState, species: FishSpecies, dt: number, random: Random) {
  const difficulty = species.difficulty;
  const dart = species.motion === "DART";
  let target = state.fishTarget;
  // Harder fish change their mind far more often (easy ones roughly every 1.5 s).
  // A darting fish leaps across the whole meter, so it pauses longer in between.
  const retargetRate = 0.65 + difficulty * difficulty * (dart ? 1 : 2);
  if (random() < retargetRate * dt) {
    target = nextTarget(state.fishPosition, species, random);
  }
  const stiffness = (dart ? 20 : 6) + difficulty * 16;
  const damping = dart ? 7 : 4.2;
  let velocity = state.fishVelocity + ((target - state.fishPosition) * stiffness - state.fishVelocity * damping) * dt;
  const maxSpeed = 0.38 + difficulty * (dart ? 1.35 : 1.25);
  velocity = Math.min(Math.max(velocity, -maxSpeed), maxSpeed);
  let position = state.fishPosition + velocity * dt;
  if (position < FISH_MIN || position > FISH_MAX) {
    position = Math.min(Math.max(position, FISH_MIN), FISH_MAX);
    velocity = 0;
  }
  return { position, velocity, target };
}

/**
 * The lowest point a fish aims for: just above the green bar lying on the
 * bottom, so a player who never lifts the bar cannot land a fish for free.
 */
export function fishFloorFor(species: DifficultyCarrier): number {
  return Math.max(FISH_MIN, barSizeFor(species) + 0.04);
}

export function nextTarget(position: number, species: FishSpecies, random: Random): number {
  const floor = fishFloorFor(species);
  return keepDistance(position, Math.max(rawTarget(position, species, random), floor), floor);
}

function keepDistance(position: number, target: number, floor = FISH_MIN): number {
  const clamped = Math.min(Math.max(target, floor), FISH_MAX);
  if (Math.abs(clamped - position) >= MIN_TARGET_DISTANCE) {
    return clamped;
  }
  // Too close: swim the same way (or the other way near an edge) by the minimum.
  const direction = clamped >= position ? 1 : -1;
  const ahead = position + direction * MIN_TARGET_DISTANCE;
  if (ahead >= floor && ahead <= FISH_MAX) {
    return ahead;
  }
  return position - direction * MIN_TARGET_DISTANCE;
}

function rawTarget(position: number, species: FishSpecies, random: Random): number {
  const span = 0.22 + species.difficulty * 0.58;
  const roll = random();
  let target: number;
  switch (species.motion) {
    case "FLOATER":
      // Drifts upward most of the time.
      target = position + (roll - 0.3) * span * 1.4;
      break;
    case "SINKER":
      target = position + (roll - 0.7) * span * 1.4;
      break;
    case "DART":
      // Sudden leaps anywhere on the meter.
      target = FISH_MIN + roll * (FISH_MAX - FISH_MIN);
      break;
    case "MIXED":
      target = roll < 0.25 ? FISH_MIN + random() * (FISH_MAX - FISH_MIN) : position + (roll - 0.5) * span * 2;
      break;
    default:
      target = position + (roll - 0.5) * span * 2;
  }
  return Math.min(Math.max(target, FISH_MIN), FISH_MAX);
}

function stepTreasure(
  treasure: Treasure | null,
  reelTime: number,
  barPosition: number,
  dt: number,
  size = BAR_SIZE,
): Treasure | null {
  if (!treasure || treasure.collected || reelTime < treasure.appearsAt) {
    return treasure;
  }
  const covered = isInBar(barPosition, treasure.position, size);
  const progress = Math.min(
    1,
    Math.max(0, treasure.progress + (covered ? TREASURE_GAIN_PER_SECOND : -TREASURE_LOSS_PER_SECOND) * dt),
  );
  return { ...treasure, progress, collected: progress >= 1 };
}

export function treasureVisible(state: FishingState): boolean {
  const treasure = state.treasure;
  return Boolean(treasure && !treasure.collected && state.timer >= treasure.appearsAt);
}

export function catchOutcome(species: FishSpecies, perfect: boolean, treasure: Treasure | null): CatchOutcome {
  const baseGold = Math.round(species.basePrice * (perfect ? PERFECT_MULTIPLIER : 1));
  const treasureGold = treasure?.collected ? treasure.gold : 0;
  return {
    speciesId: species.id,
    baseGold,
    perfect,
    treasureGold,
    goldEarned: Math.min(MAX_CATCH_GOLD, Math.max(1, baseGold + treasureGold)),
  };
}
