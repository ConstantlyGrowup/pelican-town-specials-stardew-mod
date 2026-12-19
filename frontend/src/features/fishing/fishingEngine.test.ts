import { describe, expect, it } from "vitest";
import { FISH_SPECIES, TOTAL_WEIGHT, pickSpecies, speciesById } from "./fishingCatalog";
import {
  BAR_SIZE_EASY,
  BAR_SIZE_HARD,
  BITE_WAIT_MAX,
  BITE_WAIT_MIN,
  BITE_WINDOW_SECONDS,
  BOTTOM_BOUNCE,
  HOOK_TARGET_MIN,
  MIN_TARGET_DISTANCE,
  PROGRESS_GAIN_EASY,
  PROGRESS_GAIN_HARD,
  PROGRESS_LOSS_EASY,
  PROGRESS_LOSS_HARD,
  PROGRESS_START,
  TREASURE_GOLD_MAX,
  TREASURE_GOLD_MIN,
  barSizeFor,
  cast,
  catchOutcome,
  hook,
  initialFishingState,
  isInBar,
  nextTarget,
  progressGainFor,
  progressLossFor,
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

/**
 * Plays like an attentive human: aims the bar at where the fish is heading.
 * `lagFrames` is how late the player sees the fish (12 frames = 200 ms).
 */
function play(
  speciesId: string,
  random: Random,
  maxSeconds = 30,
  lagFrames = 0,
): { state: FishingState; seconds: number; travel: number } {
  const biting: FishingState = { ...cast(sequence(0.5, 0)), phase: "BITE_WINDOW", species: speciesById(speciesId) ?? null };
  let state = hook(biting, random);
  let seconds = 0;
  let travel = 0;
  const seen: FishingState[] = [];
  while (state.phase === "REELING" && seconds < maxSeconds) {
    seen.push(state);
    const eye = seen[Math.max(0, seen.length - 1 - lagFrames)];
    const lead = 0.3 * (eye.fishVelocity - state.barVelocity);
    const holding = eye.fishPosition - (state.barPosition + barSizeFor(state.species) / 2) + lead > 0;
    const before = state.fishPosition;
    state = step(state, DT, holding, random);
    travel += Math.abs(state.fishPosition - before);
    seconds += DT;
  }
  return { state, seconds, travel };
}

describe("fishing catalog", () => {
  it("has the eight species with weights adding up to 100 and a rising difficulty curve", () => {
    expect(FISH_SPECIES.map((species) => [species.id, species.difficulty])).toEqual([
      ["sunfish", 0.1],
      ["carp", 0.16],
      ["sardine", 0.28],
      ["rainbow-trout", 0.42],
      ["largemouth-bass", 0.56],
      ["pufferfish", 0.74],
      ["lava-eel", 0.87],
      ["legend", 0.97],
    ]);
    expect(TOTAL_WEIGHT).toBe(100);
  });

  it("pays more for every step up from the mid tier", () => {
    expect(FISH_SPECIES.map((species) => species.basePrice)).toEqual([30, 30, 40, 80, 140, 300, 900, 3000]);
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
  it("waits 2.2–5.2 s, then opens a 0.95 s bite window", () => {
    const early = cast(sequence(0, 0));
    const late = cast(sequence(1, 0));
    expect(early.phase).toBe("WAITING_BITE");
    expect(early.waitDuration).toBeCloseTo(BITE_WAIT_MIN);
    expect(late.waitDuration).toBeCloseTo(BITE_WAIT_MAX);
    expect(BITE_WAIT_MIN).toBe(2.2);
    expect(BITE_WAIT_MAX).toBe(5.2);
    expect(BITE_WINDOW_SECONDS).toBe(0.95);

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
    expect(low.fishTarget - low.fishPosition).toBeGreaterThan(BAR_SIZE_HARD);
  });

  it("spawns a treasure chest on 20% of hooks worth 100–240 G", () => {
    const biting: FishingState = { ...cast(sequence(0.5, 0)), phase: "BITE_WINDOW" };
    expect(hook(biting, sequence(0.2)).treasure).toBeNull();
    expect(hook(biting, sequence(0.19, 0, 0, 0)).treasure?.gold).toBe(100);
    expect(hook(biting, sequence(0.19, 1, 1, 1)).treasure?.gold).toBe(240);
    expect([TREASURE_GOLD_MIN, TREASURE_GOLD_MAX]).toEqual([100, 240]);
  });
});

describe("difficulty tiers (Tech Pack T9B)", () => {
  it("pins the tuned bar, fill and drain ranges", () => {
    expect([BAR_SIZE_EASY, BAR_SIZE_HARD]).toEqual([0.28, 0.22]);
    expect([PROGRESS_GAIN_EASY, PROGRESS_GAIN_HARD]).toEqual([0.17, 0.14]);
    expect([PROGRESS_LOSS_EASY, PROGRESS_LOSS_HARD]).toEqual([0.1, 0.13]);
  });

  it("ramps on a d^1.15 curve, so mid-tier fish already sit well up the scale", () => {
    const share = (id: string) =>
      (BAR_SIZE_EASY - barSizeFor(speciesById(id))) / (BAR_SIZE_EASY - BAR_SIZE_HARD);
    expect(share("rainbow-trout")).toBeCloseTo(0.42 ** 1.15, 6);
    expect(share("largemouth-bass")).toBeCloseTo(0.56 ** 1.15, 6);
  });
});

describe("green bar physics", () => {
  it("is wider for easy fish, narrow for rare ones, and still falls, lifts and bounces", () => {
    const sizes = FISH_SPECIES.map((species) => barSizeFor(species));
    expect(sizes[0]).toBeCloseTo(0.2758, 3);
    expect(sizes[sizes.length - 1]).toBeLessThan(0.23);
    sizes.slice(1).forEach((size, index) => expect(size).toBeLessThan(sizes[index]));
    expect(barSizeFor(null)).toBe(BAR_SIZE_HARD);
    expect(BAR_SIZE_EASY).toBeGreaterThan(BAR_SIZE_HARD);
    const wide = stepBar(0.7, 1.5, 0.05, true, 0.36);
    expect(wide.position).toBeCloseTo(0.64);
    expect(stepBar(0.5, 0, 0.05, false).position).toBeLessThan(0.5);
    expect(stepBar(0.5, 0, 0.05, true).position).toBeGreaterThan(0.5);
    const bounced = stepBar(0.01, -1, 0.02, false);
    expect(bounced.position).toBe(0);
    expect(bounced.velocity).toBeCloseTo((1 + 2.1 * 0.02) * BOTTOM_BOUNCE);
    const top = stepBar(1 - BAR_SIZE_HARD - 0.001, 1.5, 0.05, true, BAR_SIZE_HARD);
    expect(top.position).toBe(1 - BAR_SIZE_HARD);
    expect(top.velocity).toBe(0);
  });
});

describe("reeling", () => {
  it("fills faster for an easy fish: a perfect hold lands a sunfish in about 4.7 s", () => {
    const sunfish = speciesById("sunfish");
    const gain = progressGainFor(sunfish);
    expect(gain).toBeCloseTo(0.1679, 3);
    expect(progressGainFor(speciesById("legend"))).toBeLessThan(0.145);
    const state = reeling("sunfish", 0.1);
    expect(run(state, 1, false, calm).progress).toBeCloseTo(PROGRESS_START + gain, 2);
    expect(run(state, 4.5, false, calm).phase).toBe("REELING");

    const caught = run(state, 4.8, false, calm);
    expect(caught.phase).toBe("CAUGHT");
    expect(caught.outcome).toEqual({ speciesId: "sunfish", baseGold: 38, perfect: true, treasureGold: 0, goldEarned: 38 });
  });

  it("drains slowly for an easy fish and fast for a rare one once it slips out", () => {
    const carp = reeling("carp", 0.9);
    const loss = progressLossFor(speciesById("carp"));
    expect(loss).toBeCloseTo(0.1036, 3);
    expect(run(carp, 0.5, false, calm).progress).toBeCloseTo(PROGRESS_START - loss * 0.5, 2);
    expect(run(carp, 0.5, false, calm).perfect).toBe(false);
    expect(run(carp, 2, false, calm).phase).toBe("REELING");
    const escaped = run(carp, 2.3, false, calm);
    expect(escaped.phase).toBe("ESCAPED");
    expect(escaped.escapeReason).toBe("slipped");

    const legend = reeling("legend", 0.9);
    expect(run(legend, 1.8, false, calm).phase).toBe("ESCAPED");
  });

  it("pays the plain price once the fish has slipped, plus a collected chest", () => {
    const state = reeling("rainbow-trout", 0.1, {
      perfect: false,
      treasure: { position: 0.1, appearsAt: 0, progress: 0, gold: 120, collected: false },
    });
    const caught = run(state, 5.5, false, calm);
    expect(caught.treasure?.collected).toBe(true);
    expect(caught.outcome).toMatchObject({ baseGold: 80, perfect: false, treasureGold: 120, goldEarned: 200 });
  });

  it("keeps the gold within the API bounds", () => {
    const legend = speciesById("legend");
    if (!legend) throw new Error("legend missing");
    const outcome = catchOutcome(legend, true, { position: 0, appearsAt: 0, progress: 1, gold: TREASURE_GOLD_MAX, collected: true });
    // One perfect legend with the best chest is a windfall, yet the 5000G crown
    // still takes more than a single cast.
    expect(outcome.goldEarned).toBe(3990);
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
      // Easy fish swim calmly, but every fish still roams the meter.
      expect(high - low, species.id).toBeGreaterThan(species.difficulty < 0.3 ? 0.2 : 0.35);
    }
  });

  it("makes the common fish a short tug of war and the rare ones a real fight", () => {
    const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
    const tier = (ids: string[]) => {
      const times: number[] = [];
      let caught = 0;
      let tries = 0;
      for (const speciesId of ids) {
        for (let seed = 1; seed <= 8; seed += 1) {
          tries += 1;
          const { state, seconds, travel } = play(speciesId, seeded(seed * 97), 45, 12);
          expect(travel, `${speciesId} swims`).toBeGreaterThan(0.3);
          if (state.phase === "CAUGHT") {
            caught += 1;
            times.push(seconds);
          }
        }
      }
      return { rate: caught / tries, median: times.length ? median(times) : Infinity };
    };
    const easy = tier(["sunfish", "carp", "sardine"]);
    const mid = tier(["rainbow-trout", "largemouth-bass"]);
    const rare = tier(["lava-eel", "legend"]);

    expect(easy.rate).toBe(1);
    expect(easy.median).toBeGreaterThanOrEqual(4.5);
    expect(easy.median).toBeLessThanOrEqual(6);
    expect(mid.rate).toBeGreaterThanOrEqual(0.9);
    expect(mid.median).toBeGreaterThan(easy.median * 1.15);
    expect(rare.rate < mid.rate || rare.median > mid.median * 1.5).toBe(true);
  });

  it("keeps every fish within reach of a player with ordinary 200 ms reactions", () => {
    const rate = (speciesId: string) => {
      const tries = 60;
      let caught = 0;
      for (let seed = 1; seed <= tries; seed += 1) {
        caught += play(speciesId, seeded(seed * 7919), 45, 12).state.phase === "CAUGHT" ? 1 : 0;
      }
      return caught / tries;
    };
    const bass = rate("largemouth-bass");
    const puffer = rate("pufferfish");
    const eel = rate("lava-eel");
    const legend = rate("legend");

    expect(bass).toBeGreaterThanOrEqual(0.9);
    expect(puffer).toBeGreaterThanOrEqual(0.85);
    // The top two stay a gamble, but a real one: never hopeless, never free.
    expect(eel).toBeGreaterThanOrEqual(0.3);
    expect(eel).toBeLessThan(puffer);
    expect(legend).toBeGreaterThanOrEqual(0.1);
    expect(legend).toBeLessThan(eel);
  });

  it("lets an idle player lose the fish within a few seconds", () => {
    const biting: FishingState = { ...cast(sequence(0.5, 0)), phase: "BITE_WINDOW" };
    const state = run(hook(biting, seeded(5)), 9, false, seeded(5));
    expect(state.phase).toBe("ESCAPED");
  });

  it("ignores input once the cast is over", () => {
    const done: FishingState = { ...initialFishingState(), phase: "CAUGHT" };
    expect(step(done, DT, true, calm)).toBe(done);
  });
});
