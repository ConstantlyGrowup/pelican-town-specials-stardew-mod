import { describe, expect, it } from "vitest";
import { FISH_SPECIES, TOTAL_WEIGHT, pickSpecies, speciesById } from "./fishingCatalog";
import {
  BAR_SIZE,
  BITE_WAIT_MAX,
  BITE_WAIT_MIN,
  BITE_WINDOW_SECONDS,
  BOTTOM_BOUNCE,
  HOOK_TARGET_MIN,
  MIN_TARGET_DISTANCE,
  PROGRESS_GAIN_PER_SECOND,
  PROGRESS_LOSS_PER_SECOND,
  PROGRESS_START,
  cast,
  catchOutcome,
  hook,
  initialFishingState,
  isInBar,
  nextTarget,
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

function seeded(seed: number): Random {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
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

// 0.99 never triggers a retarget (rate * dt stays far below 0.99), so fish stay put.
const calm: Random = () => 0.99;

/** Plays like an attentive human: aims the bar at where the fish is heading. */
function play(speciesId: string, random: Random, maxSeconds = 30): { state: FishingState; seconds: number; travel: number } {
  const biting: FishingState = { ...cast(sequence(0.5, 0)), phase: "BITE_WINDOW", species: speciesById(speciesId) ?? null };
  let state = hook(biting, random);
  let seconds = 0;
  let travel = 0;
  while (state.phase === "REELING" && seconds < maxSeconds) {
    const lead = 0.3 * (state.fishVelocity - state.barVelocity);
    const holding = state.fishPosition - (state.barPosition + BAR_SIZE / 2) + lead > 0;
    const before = state.fishPosition;
    state = step(state, DT, holding, random);
    travel += Math.abs(state.fishPosition - before);
    seconds += DT;
  }
  return { state, seconds, travel };
}

describe("fishing catalog", () => {
  it("has the eight species with weights adding up to 100 and the T4B difficulty curve", () => {
    expect(FISH_SPECIES.map((species) => [species.id, species.difficulty])).toEqual([
      ["sunfish", 0.34],
      ["carp", 0.28],
      ["sardine", 0.38],
      ["rainbow-trout", 0.48],
      ["largemouth-bass", 0.58],
      ["pufferfish", 0.74],
      ["lava-eel", 0.86],
      ["legend", 0.96],
    ]);
    expect(TOTAL_WEIGHT).toBe(100);
  });

  it("maps a uniform roll onto the weighted pool", () => {
    expect(pickSpecies(0).id).toBe("sunfish");
    expect(pickSpecies(0.2199).id).toBe("sunfish");
    expect(pickSpecies(0.22).id).toBe("carp");
    expect(pickSpecies(0.93).id).toBe("pufferfish");
    expect(pickSpecies(0.94).id).toBe("lava-eel");
    expect(pickSpecies(0.98).id).toBe("legend");
    expect(pickSpecies(1).id).toBe("legend");
  });
});

describe("bite timing", () => {
  it("waits 2.2–5.2 s, then opens a 1.1 s bite window", () => {
    const early = cast(sequence(0, 0));
    const late = cast(sequence(1, 0));
    expect(early.phase).toBe("WAITING_BITE");
    expect(early.waitDuration).toBeCloseTo(BITE_WAIT_MIN);
    expect(late.waitDuration).toBeCloseTo(BITE_WAIT_MAX);
    expect(BITE_WAIT_MIN).toBe(2.2);
    expect(BITE_WAIT_MAX).toBe(5.2);

    expect(run(early, 2.1, false, calm).phase).toBe("WAITING_BITE");
    expect(run(early, 2.25, false, calm).phase).toBe("BITE_WINDOW");

    const biting: FishingState = { ...early, phase: "BITE_WINDOW", timer: 0 };
    expect(run(biting, BITE_WINDOW_SECONDS - 0.05, false, calm).phase).toBe("BITE_WINDOW");
    const missed = run(biting, BITE_WINDOW_SECONDS + 0.05, false, calm);
    expect(missed.phase).toBe("ESCAPED");
    expect(missed.escapeReason).toBe("missed-bite");
  });

  it("only hooks during the bite window and sends the fish swimming away at once", () => {
    const waiting = cast(sequence(0.5, 0));
    expect(hook(waiting, calm)).toBe(waiting);

    const biting: FishingState = { ...waiting, phase: "BITE_WINDOW" };
    const low = hook(biting, sequence(0.5, 0));
    const high = hook(biting, sequence(0.5, 1));
    expect(low.phase).toBe("REELING");
    expect(low.progress).toBe(PROGRESS_START);
    expect(isInBar(low.barPosition, low.fishPosition)).toBe(true);
    expect(low.fishTarget).toBeCloseTo(HOOK_TARGET_MIN);
    expect(high.fishTarget).toBeCloseTo(0.8);
    expect(low.fishTarget - low.fishPosition).toBeGreaterThan(BAR_SIZE);
  });

  it("spawns a treasure chest on 20% of hooks worth 80–250 G", () => {
    const biting: FishingState = { ...cast(sequence(0.5, 0)), phase: "BITE_WINDOW" };
    expect(hook(biting, sequence(0.2)).treasure).toBeNull();
    expect(hook(biting, sequence(0.19, 0, 0, 0)).treasure?.gold).toBe(80);
    expect(hook(biting, sequence(0.19, 1, 1, 1)).treasure?.gold).toBe(250);
  });
});

describe("green bar physics", () => {
  it("is narrower and still falls, lifts and bounces", () => {
    expect(BAR_SIZE).toBe(0.22);
    expect(stepBar(0.5, 0, 0.05, false).position).toBeLessThan(0.5);
    expect(stepBar(0.5, 0, 0.05, true).position).toBeGreaterThan(0.5);
    const bounced = stepBar(0.01, -1, 0.02, false);
    expect(bounced.position).toBe(0);
    expect(bounced.velocity).toBeCloseTo((1 + 2.1 * 0.02) * BOTTOM_BOUNCE);
    const top = stepBar(1 - BAR_SIZE - 0.001, 1.5, 0.05, true);
    expect(top.position).toBe(1 - BAR_SIZE);
    expect(top.velocity).toBe(0);
  });
});

describe("reeling", () => {
  it("fills 0.135/s while covered, so even a perfect hold needs almost 6 s", () => {
    const state = reeling("sunfish", 0.1);
    expect(run(state, 1, false, calm).progress).toBeCloseTo(PROGRESS_START + PROGRESS_GAIN_PER_SECOND, 2);
    expect(run(state, 5.5, false, calm).phase).toBe("REELING");

    const caught = run(state, 5.9, false, calm);
    expect(caught.phase).toBe("CAUGHT");
    expect(caught.outcome).toEqual({ speciesId: "sunfish", baseGold: 38, perfect: true, treasureGold: 0, goldEarned: 38 });
  });

  it("drains 0.16/s once the fish slips out and escapes quickly", () => {
    const state = reeling("carp", 0.9);
    expect(run(state, 0.5, false, calm).progress).toBeCloseTo(PROGRESS_START - PROGRESS_LOSS_PER_SECOND * 0.5, 2);
    expect(run(state, 0.5, false, calm).perfect).toBe(false);
    const escaped = run(state, 1.45, false, calm);
    expect(escaped.phase).toBe("ESCAPED");
    expect(escaped.escapeReason).toBe("slipped");
  });

  it("pays the plain price once the fish has slipped, plus a collected chest", () => {
    const state = reeling("rainbow-trout", 0.1, {
      perfect: false,
      treasure: { position: 0.1, appearsAt: 0, progress: 0, gold: 120, collected: false },
    });
    const caught = run(state, 5.9, false, calm);
    expect(caught.treasure?.collected).toBe(true);
    expect(caught.outcome).toMatchObject({ baseGold: 65, perfect: false, treasureGold: 120, goldEarned: 185 });
  });

  it("keeps the gold within the API bounds", () => {
    const legend = speciesById("legend");
    if (!legend) throw new Error("legend missing");
    const outcome = catchOutcome(legend, true, { position: 0, appearsAt: 0, progress: 1, gold: 250, collected: true });
    expect(outcome.goldEarned).toBe(6500);
  });

  it("never picks a new target closer than the minimum swim distance", () => {
    const random = seeded(11);
    for (const species of FISH_SPECIES) {
      for (const position of [0.04, 0.2, 0.5, 0.8, 0.96]) {
        for (let draw = 0; draw < 40; draw += 1) {
          const target = nextTarget(position, species, random);
          expect(Math.abs(target - position)).toBeGreaterThanOrEqual(MIN_TARGET_DISTANCE - 1e-9);
          expect(target).toBeGreaterThanOrEqual(0.04);
          expect(target).toBeLessThanOrEqual(0.96);
        }
      }
    }
  });

  it("keeps every fish moving: no species idles in place", () => {
    for (const species of FISH_SPECIES) {
      let state = reeling(species.id, 0.5);
      const random = seeded(7);
      let low = 1;
      let high = 0;
      for (let frame = 0; frame < 60 * 5; frame += 1) {
        state = step({ ...state, progress: 0.5 }, DT, frame % 40 < 20, random);
        low = Math.min(low, state.fishPosition);
        high = Math.max(high, state.fishPosition);
      }
      expect(high - low, species.id).toBeGreaterThan(0.35);
    }
  });

  it("makes an attentive player work 6–9 s for an average fish", () => {
    const times: number[] = [];
    for (const speciesId of ["carp", "sunfish", "sardine", "rainbow-trout"]) {
      for (let seed = 1; seed <= 6; seed += 1) {
        const { state, seconds, travel } = play(speciesId, seeded(seed * 97));
        expect(travel, `${speciesId} swims`).toBeGreaterThan(0.6);
        if (state.phase === "CAUGHT") {
          times.push(seconds);
        }
      }
    }
    expect(times.length).toBeGreaterThanOrEqual(22);
    const sorted = [...times].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    expect(Math.min(...times)).toBeGreaterThanOrEqual(5.7);
    expect(median).toBeGreaterThanOrEqual(6);
    expect(median).toBeLessThanOrEqual(9.5);
  });

  it("lets an idle player lose the fish within a few seconds", () => {
    const biting: FishingState = { ...cast(sequence(0.5, 0)), phase: "BITE_WINDOW" };
    const state = run(hook(biting, seeded(5)), 6, false, seeded(5));
    expect(state.phase).toBe("ESCAPED");
  });

  it("ignores input once the cast is over", () => {
    const done: FishingState = { ...initialFishingState(), phase: "CAUGHT" };
    expect(step(done, DT, true, calm)).toBe(done);
  });
});
