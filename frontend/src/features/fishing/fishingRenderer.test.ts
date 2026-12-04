import { describe, expect, it } from "vitest";
import { speciesById } from "./fishingCatalog";
import { initialFishingState, type FishingState } from "./fishingEngine";
import {
  ANGLER_POSITION,
  ANGLER_SPRITES,
  DECK_TREASURE,
  HELD_FISH,
  ROD_TIP_IDLE,
  ROD_TIP_REELING,
  anglerFor,
  drawFishingFrame,
  heldFishBounce,
  type Drawable,
  type SpriteProvider,
} from "./fishingRenderer";

type Draw = { source: string; x: number; y: number; width: number; height: number };

function fakeContext() {
  const draws: Draw[] = [];
  const pixels: Array<[number, number]> = [];
  const context = {
    imageSmoothingEnabled: true,
    fillStyle: "",
    clearRect: () => undefined,
    fillRect: (x: number, y: number, width: number, height: number) => {
      if (width === 1 && height === 1) pixels.push([x, y]);
    },
    drawImage: (source: Drawable & { id: string }, x: number, y: number, width: number, height: number) => {
      draws.push({ source: source.id, x, y, width, height });
    },
  };
  return { context: context as unknown as CanvasRenderingContext2D, draws, pixels, raw: context };
}

function sprite(id: string, size = 16): Drawable & { id: string } {
  return { id, width: size, height: size } as unknown as Drawable & { id: string };
}

const sprites: SpriteProvider = {
  get: (url) => sprite(url, url.includes("angler") ? 48 : url.includes("river") ? 320 : 16),
  outline: (url) => sprite(`outline:${url}`),
};

const sunfish = speciesById("sunfish");

function state(phase: FishingState["phase"], overrides: Partial<FishingState> = {}): FishingState {
  return { ...initialFishingState(), phase, species: sunfish ?? null, ...overrides };
}

describe("fishing renderer", () => {
  it("always shows Abigail on the jetty with the pose of the phase", () => {
    expect(anglerFor("IDLE")).toBe("idle");
    expect(anglerFor("WAITING_BITE")).toBe("idle");
    expect(anglerFor("ESCAPED")).toBe("idle");
    expect(anglerFor("BITE_WINDOW")).toBe("reeling");
    expect(anglerFor("REELING")).toBe("reeling");
    expect(anglerFor("CAUGHT")).toBe("celebrate");

    for (const [phase, pose] of [
      ["IDLE", "idle"],
      ["REELING", "reeling"],
    ] as const) {
      const fake = fakeContext();
      drawFishingFrame(fake.context, state(phase), 0, sprites);
      expect(fake.raw.imageSmoothingEnabled).toBe(false);
      expect(fake.draws).toContainEqual({
        source: ANGLER_SPRITES[pose],
        x: ANGLER_POSITION.x,
        y: ANGLER_POSITION.y,
        width: 48,
        height: 48,
      });
    }
  });

  it("starts the fishing line at the rod tip of the current pose", () => {
    const waiting = fakeContext();
    drawFishingFrame(waiting.context, state("WAITING_BITE"), 0, sprites);
    expect(waiting.pixels[0]).toEqual([ROD_TIP_IDLE.x, ROD_TIP_IDLE.y]);

    const reeling = fakeContext();
    drawFishingFrame(reeling.context, state("REELING"), 0, sprites);
    expect(reeling.pixels[0]).toEqual([ROD_TIP_REELING.x, ROD_TIP_REELING.y]);
  });

  it("shows the catch held above Abigail's head with a warm outline, no line or bobber", () => {
    const seconds = 0.2;
    const fake = fakeContext();
    drawFishingFrame(
      fake.context,
      state("CAUGHT", { treasure: { position: 0.5, appearsAt: 0, progress: 1, gold: 90, collected: true } }),
      seconds,
      sprites,
    );

    const fishSprite = sunfish?.sprite ?? "";
    const y = HELD_FISH.y - heldFishBounce(seconds);
    expect(fake.draws).toContainEqual({
      source: ANGLER_SPRITES.celebrate,
      x: ANGLER_POSITION.x,
      y: ANGLER_POSITION.y,
      width: 48,
      height: 48,
    });
    expect(fake.draws).toContainEqual({ source: fishSprite, x: HELD_FISH.x, y, width: 16, height: 16 });
    const outlines = fake.draws.filter((draw) => draw.source === `outline:${fishSprite}`);
    expect(outlines.map((draw) => [draw.x - HELD_FISH.x, draw.y - y])).toEqual([
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]);
    // The fish is drawn after its outline, so the outline only shows at the edge.
    const fishIndex = fake.draws.findIndex((draw) => draw.source === fishSprite);
    expect(fishIndex).toBeGreaterThan(fake.draws.findIndex((draw) => draw.source.startsWith("outline:")));
    expect(fake.draws).toContainEqual(expect.objectContaining({ x: DECK_TREASURE.x, y: DECK_TREASURE.y }));
    expect(fake.draws.some((draw) => draw.source.includes("bobber"))).toBe(false);
    expect(fake.pixels).toEqual([]);
  });

  it("bounces the held fish by at most two pixels", () => {
    const bounces = Array.from({ length: 50 }, (_, index) => heldFishBounce(index * 0.07));
    expect(Math.min(...bounces)).toBe(0);
    expect(Math.max(...bounces)).toBe(2);
  });
});
