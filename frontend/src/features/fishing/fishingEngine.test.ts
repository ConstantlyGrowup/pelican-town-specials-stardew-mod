import { describe, expect, it } from "vitest";
import { FISH_SPECIES, TOTAL_WEIGHT, pickSpecies, speciesById } from "./fishingCatalog";
import {
  BAR_SIZE,
  BITE_WAIT_MAX,
  BITE_WAIT_MIN,
  BITE_WINDOW_SECONDS,
  BOTTOM_BOUNCE,
  PROGRESS_GAIN_PER_SECOND,
  PROGRESS_LOSS_PER_SECOND,
  PROGRESS_START,
  cast,
  catchOutcome,
  hook,
  initialFishingState,
  isInBar,
  step,
  stepBar,
  type FishingState,
  type Random,
} from "./fishingEngine";

const DT = 1 / 60;

/** Replays `values`, then repeats the last one. */
function sequence(...values: number[]): Random {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

function run(state: FishingState, seconds: number, holding: boolean, random: Random): FishingState {
  let next = state;
  for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += DT) {
    next = step(next, DT, holding, random);
  }
  return next;
}

/** A hooked, motionless fish at `fishPosition`, bar at the bottom. */
function reeling(speciesId: string, fishPosition: number, overrides: Partial<FishingState> = {}): FishingState {
  return {
    ...initialFishingState(),
    phase: "REELING",
    species: speciesById(speciesId) ?? null,
    fishPosition,
    fishTarget: fishPosition,
    ...overrides,
  };
}

// 0.99 never triggers a retarget (rate * dt is far below 0.99), so fish stay put.
const calm: Random = () => 0.99;

describe("fishing catalog", () => {
  it("has the eight species with weights adding up to 100", () => {
    expect(FISH_SPECIES.map((species) => species.id)).toEqual([
      "sunfish",
      "carp",
      "sardine",
      "rainbow-trout",
      "largemouth-bass",
      "pufferfish",
      "lava-eel",
      "legend",
    ]);
    expect(TOTAL_WEIGHT).toBe(100);
    expect(speciesById("legend")).toMatchObject({ basePrice: 5000, motion: "DART", difficulty: 0.95 });
  });

  it("maps a uniform roll onto the weighted pool", () => {
    expect(pickSpecies(0).id).toBe("sunfish");
    expect(pickSpecies(0.2199).id).toBe("sunfish");
    expect(pickSpecies(0.22).id).toBe("carp");
    expect(pickSpecies(0.9).id).toBe("pufferfish");
    expect(pickSpecies(0.93).id).toBe("pufferfish");
    expect(pickSpecies(0.94).id).toBe("lava-eel");
    expect(pickSpecies(0.98).id).toBe("legend");
    expect(pickSpecies(1).id).toBe("legend");
  });
});

describe("bite timing", () => {
  it("waits 1.2–3.2 s, then opens a 1.1 s bite window", () => {
    const early = cast(sequence(0, 0));
    const late = cast(sequence(1, 0));
    expect(early.phase).toBe("WAITING_BITE");
    expect(early.waitDuration).toBeCloseTo(BITE_WAIT_MIN);
    expect(late.waitDuration).toBeCloseTo(BITE_WAIT_MAX);

    expect(run(early, 1.1, false, calm).phase).toBe("WAITING_BITE");
    expect(run(early, 1.25, false, calm).phase).toBe("BITE_WINDOW");
    const biting: FishingState = { ...early, phase: "BITE_WINDOW", timer: 0 };

    expect(run(biting, BITE_WINDOW_SECONDS - 0.05, false, calm).phase).toBe("BITE_WINDOW");
    const missed = run(biting, BITE_WINDOW_SECONDS + 0.05, false, calm);
    expect(missed.phase).toBe("ESCAPED");
    expect(missed.escapeReason).toBe("missed-bite");
  });

  it("only hooks during the bite window", () => {
    const waiting = cast(sequence(0.5, 0));
    expect(hook(waiting, calm)).toBe(waiting);

    const biting: FishingState = { ...waiting, phase: "BITE_WINDOW" };
    const hooked = hook(biting, calm);
    expect(hooked.phase).toBe("REELING");
    expect(hooked.progress).toBe(PROGRESS_START);
    expect(hooked.perfect).toBe(true);
    expect(isInBar(hooked.barPosition, hooked.fishPosition)).toBe(true);
    expect(hooked.treasure).toBeNull();
  });

  it("spawns a treasure chest on 20% of hooks worth 80–250 G", () => {
    const biting: FishingState = { ...cast(sequence(0.5, 0)), phase: "BITE_WINDOW" };
    expect(hook(biting, sequence(0.2)).treasure).toBeNull();

    const low = hook(biting, sequence(0.19, 0, 0, 0)).treasure;
    const high = hook(biting, sequence(0.19, 1, 1, 1)).treasure;
    expect(low?.gold).toBe(80);
    expect(high?.gold).toBe(250);
  });
});

describe("green bar physics", () => {
  it("falls under gravity and rises while held", () => {
    const falling = stepBar(0.5, 0, 0.05, false);
    expect(falling.position).toBeLessThan(0.5);
    const rising = stepBar(0.5, 0, 0.05, true);
    expect(rising.position).toBeGreaterThan(0.5);
  });

  it("bounces softly off the bottom with 0.35 restitution", () => {
    const bounced = stepBar(0.01, -1, 0.02, false);
    expect(bounced.position).toBe(0);
    expect(bounced.velocity).toBeCloseTo((1 + 2.1 * 0.02) * BOTTOM_BOUNCE);
    expect(stepBar(0, -0.05, 0.01, false).velocity).toBe(0);
  });

  it("stops at the top of the meter", () => {
    const top = stepBar(1 - BAR_SIZE - 0.001, 1.5, 0.05, true);
    expect(top.position).toBe(1 - BAR_SIZE);
    expect(top.velocity).toBe(0);
  });
});

describe("reeling", () => {
  it("fills 0.24/s while the fish is covered and catches it perfectly", () => {
    const state = reeling("sunfish", 0.1);
    const after1s = run(state, 1, false, calm);
    expect(after1s.progress).toBeCloseTo(PROGRESS_START + PROGRESS_GAIN_PER_SECOND, 2);

    const caught = run(state, 3.1, false, calm);
    expect(caught.phase).toBe("CAUGHT");
    expect(caught.outcome).toEqual({
      speciesId: "sunfish",
      baseGold: 38,
      perfect: true,
      treasureGold: 0,
      goldEarned: 38,
    });
  });

  it("drains 0.17/s when the fish slips out, loses PERFECT and escapes at zero", () => {
    const state = reeling("carp", 0.9);
    const after1s = run(state, 1, false, calm);
    expect(after1s.progress).toBeCloseTo(PROGRESS_START - PROGRESS_LOSS_PER_SECOND, 2);
    expect(after1s.perfect).toBe(false);

    const escaped = run(state, 1.9, false, calm);
    expect(escaped.phase).toBe("ESCAPED");
    expect(escaped.escapeReason).toBe("slipped");
    expect(escaped.outcome).toBeNull();
  });

  it("pays the plain price once the fish has slipped, plus a collected chest", () => {
    const state = reeling("rainbow-trout", 0.1, {
      perfect: false,
      treasure: { position: 0.1, appearsAt: 0, progress: 0, gold: 120, collected: false },
    });

    const caught = run(state, 3.1, false, calm);

    expect(caught.treasure?.collected).toBe(true);
    expect(caught.outcome).toMatchObject({ baseGold: 65, perfect: false, treasureGold: 120, goldEarned: 185 });
  });

  it("keeps the gold within the API bounds", () => {
    const legend = speciesById("legend");
    if (!legend) throw new Error("legend missing");
    const outcome = catchOutcome(legend, true, { position: 0, appearsAt: 0, progress: 1, gold: 250, collected: true });
    expect(outcome.goldEarned).toBe(6500);
    expect(outcome.goldEarned).toBeLessThanOrEqual(10_000);
  });

  it("moves harder fish around the whole meter", () => {
    let state = reeling("legend", 0.5);
    let seed = 7;
    const random: Random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let low = 1;
    let high = 0;
    for (let frame = 0; frame < 60 * 4 && state.phase === "REELING"; frame += 1) {
      state = step(state, DT, frame % 30 < 15, random);
      low = Math.min(low, state.fishPosition);
      high = Math.max(high, state.fishPosition);
    }
    expect(high - low).toBeGreaterThan(0.3);
  });

  it("ignores input once the cast is over", () => {
    const done: FishingState = { ...initialFishingState(), phase: "CAUGHT" };
    expect(step(done, DT, true, calm)).toBe(done);
  });
});
