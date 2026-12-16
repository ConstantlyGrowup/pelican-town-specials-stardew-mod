/**
 * Canvas drawing for the fishing minigame.
 *
 * One 368×96 logical canvas: the 320×96 river strip on the left, a 48×96
 * wooden fishing meter on the right. Abigail stands on the jetty in every
 * phase (Tech Pack T4B) and lifts the catch above her head. Sprites are drawn
 * at integer scale with smoothing off so the pixel art stays crisp.
 *
 * `drawFishingFrame` is pure apart from the context and sprite provider, so
 * tests can inject both; `createFishingRenderer` wires the browser versions.
 */

import anglerCelebrateUrl from "../../assets/fishing/angler-celebrate.png";
import anglerIdleUrl from "../../assets/fishing/angler-idle.png";
import anglerReelingUrl from "../../assets/fishing/angler-reeling.png";
import biteAlertUrl from "../../assets/fishing/bite-alert.png";
import bobberUrl from "../../assets/fishing/bobber.png";
import riverUrl from "../../assets/fishing/river-strip-bg.png";
import treasureUrl from "../../assets/fishing/treasure-chest.png";
import { FISH_SPECIES } from "./fishingCatalog";
import { barSizeFor, treasureVisible, type FishingState } from "./fishingEngine";

export const CANVAS_WIDTH = 368;
export const CANVAS_HEIGHT = 96;

export const ANGLER_SPRITES = {
  idle: anglerIdleUrl,
  reeling: anglerReelingUrl,
  celebrate: anglerCelebrateUrl,
} as const;
export const ANGLER_POSITION = { x: 2, y: 24 };
export const ROD_TIP_IDLE = { x: 47, y: 38 };
export const ROD_TIP_REELING = { x: 45, y: 34 };
/** The caught fish sits on Abigail's raised hands (y minus a small bounce). */
export const HELD_FISH = { x: 12, y: 25 };
export const DECK_TREASURE = { x: 30, y: 54 };

const SCENE_WIDTH = 320;
const BOBBER_X = 188;
const BOBBER_Y = 58;

const METER_X = SCENE_WIDTH;
const TROUGH = { x: METER_X + 6, y: 4, width: 20, height: 88 };
const PROGRESS = { x: METER_X + 32, y: 4, width: 10, height: 88 };

const COLORS = {
  wood: "#AE7B4E",
  woodDark: "#6B4A2B",
  woodLight: "#D9A877",
  trough: "#382212",
  troughDeep: "#24160B",
  bar: "#56883B",
  barLight: "#8FC46A",
  line: "#FFFDF7",
  outline: "#FFFDF7",
  progressLow: "#C93B2B",
  progressMid: "#F4C852",
  progressHigh: "#56883B",
  ripple: "#D6E6F0",
};

export type Drawable = CanvasImageSource & { width: number; height: number };

export type SpriteProvider = {
  /** A loaded sprite, or null while it is still loading. */
  get: (url: string) => Drawable | null;
  /** The sprite as a solid warm-white silhouette, for 1px outlines. */
  outline: (url: string) => Drawable | null;
};

export type FishingRenderer = {
  draw: (state: FishingState, seconds: number) => void;
};

export function heldFishBounce(seconds: number): number {
  return Math.round(Math.abs(Math.sin(seconds * 7)) * 2);
}

export function anglerFor(phase: FishingState["phase"]): keyof typeof ANGLER_SPRITES {
  if (phase === "CAUGHT") return "celebrate";
  if (phase === "BITE_WINDOW" || phase === "REELING") return "reeling";
  return "idle";
}

// --- browser sprite provider ----------------------------------------------------

const images = new Map<string, HTMLImageElement>();
const silhouettes = new Map<string, HTMLCanvasElement | null>();

function loadImage(url: string): HTMLImageElement {
  let image = images.get(url);
  if (!image) {
    image = new Image();
    image.src = url;
    images.set(url, image);
  }
  return image;
}

function ready(image: HTMLImageElement): boolean {
  return image.complete && image.naturalWidth > 0;
}

const browserSprites: SpriteProvider = {
  get(url) {
    const image = loadImage(url);
    return ready(image) ? image : null;
  },
  outline(url) {
    if (silhouettes.has(url)) {
      return silhouettes.get(url) ?? null;
    }
    const image = loadImage(url);
    if (!ready(image)) {
      return null;
    }
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      silhouettes.set(url, null);
      return null;
    }
    context.drawImage(image, 0, 0);
    context.globalCompositeOperation = "source-in";
    context.fillStyle = COLORS.outline;
    context.fillRect(0, 0, canvas.width, canvas.height);
    silhouettes.set(url, canvas);
    return canvas;
  },
};

export function createFishingRenderer(canvas: HTMLCanvasElement): FishingRenderer | null {
  const context = canvas.getContext("2d");
  if (!context) {
    return null;
  }
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  // Warm the sprite cache so the first bite does not flash.
  [
    riverUrl,
    bobberUrl,
    biteAlertUrl,
    treasureUrl,
    ...Object.values(ANGLER_SPRITES),
    ...FISH_SPECIES.map((species) => species.sprite),
  ].forEach(loadImage);
  return {
    draw: (state, seconds) => drawFishingFrame(context, state, seconds, browserSprites),
  };
}

// --- drawing ------------------------------------------------------------------------

export function drawFishingFrame(
  context: CanvasRenderingContext2D,
  state: FishingState,
  seconds: number,
  sprites: SpriteProvider,
) {
  context.imageSmoothingEnabled = false;
  context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  drawScene(context, state, seconds, sprites);
  drawMeter(context, state, sprites);
}

function drawSprite(
  context: CanvasRenderingContext2D,
  sprites: SpriteProvider,
  url: string,
  x: number,
  y: number,
  scale = 1,
) {
  const image = sprites.get(url);
  if (image) {
    context.drawImage(image, Math.round(x), Math.round(y), image.width * scale, image.height * scale);
  }
}

function pixelLine(context: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }) {
  // Bresenham keeps the fishing line one crisp pixel wide.
  let x0 = Math.round(from.x);
  let y0 = Math.round(from.y);
  const x1 = Math.round(to.x);
  const y1 = Math.round(to.y);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  for (let guard = 0; guard < 1024; guard += 1) {
    context.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) {
      break;
    }
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x0 += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y0 += sy;
    }
  }
}

function drawScene(context: CanvasRenderingContext2D, state: FishingState, seconds: number, sprites: SpriteProvider) {
  drawSprite(context, sprites, riverUrl, 0, 0);
  const pose = anglerFor(state.phase);
  drawSprite(context, sprites, ANGLER_SPRITES[pose], ANGLER_POSITION.x, ANGLER_POSITION.y);

  if (state.phase === "CAUGHT") {
    if (state.species) {
      const x = HELD_FISH.x;
      const y = HELD_FISH.y - heldFishBounce(seconds);
      const outline = sprites.outline(state.species.sprite);
      if (outline) {
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          context.drawImage(outline, x + dx, y + dy, outline.width, outline.height);
        }
      }
      drawSprite(context, sprites, state.species.sprite, x, y);
    }
    if (state.treasure?.collected) {
      drawSprite(context, sprites, treasureUrl, DECK_TREASURE.x, DECK_TREASURE.y);
    }
    return;
  }
  if (state.phase === "IDLE") {
    return;
  }

  let bobberY = BOBBER_Y + Math.round(Math.sin(seconds * 2.4));
  let bobberX = BOBBER_X;
  if (state.phase === "BITE_WINDOW") {
    bobberY = BOBBER_Y + 3;
    bobberX += Math.round(Math.sin(seconds * 40));
  } else if (state.phase === "REELING") {
    bobberY = BOBBER_Y + 5;
  }

  context.fillStyle = COLORS.line;
  pixelLine(context, pose === "reeling" ? ROD_TIP_REELING : ROD_TIP_IDLE, { x: bobberX + 8, y: bobberY + 3 });

  if (state.phase === "WAITING_BITE" || state.phase === "REELING") {
    // A soft ripple ring that slowly breathes around the bobber.
    const radius = 10 + Math.round((seconds * 6) % 6);
    context.fillStyle = COLORS.ripple;
    context.fillRect(bobberX + 8 - radius, bobberY + 13, 4, 1);
    context.fillRect(bobberX + 4 + radius, bobberY + 13, 4, 1);
  }
  drawSprite(context, sprites, bobberUrl, bobberX, bobberY);
  if (state.phase === "BITE_WINDOW") {
    const hop = Math.round(Math.abs(Math.sin(seconds * 9)) * 2);
    drawSprite(context, sprites, biteAlertUrl, bobberX, bobberY - 34 - hop, 2);
  }
}

function meterY(position: number): number {
  return TROUGH.y + TROUGH.height * (1 - position);
}

function drawMeter(context: CanvasRenderingContext2D, state: FishingState, sprites: SpriteProvider) {
  context.fillStyle = COLORS.woodDark;
  context.fillRect(METER_X, 0, CANVAS_WIDTH - METER_X, CANVAS_HEIGHT);
  context.fillStyle = COLORS.wood;
  context.fillRect(METER_X + 2, 1, CANVAS_WIDTH - METER_X - 3, CANVAS_HEIGHT - 2);
  context.fillStyle = COLORS.woodLight;
  context.fillRect(METER_X + 2, 1, CANVAS_WIDTH - METER_X - 3, 1);

  context.fillStyle = COLORS.trough;
  context.fillRect(TROUGH.x, TROUGH.y, TROUGH.width, TROUGH.height);
  context.fillStyle = COLORS.troughDeep;
  context.fillRect(PROGRESS.x, PROGRESS.y, PROGRESS.width, PROGRESS.height);

  if (state.phase !== "REELING") {
    return;
  }

  // Green catch bar.
  const barSize = barSizeFor(state.species);
  const barTop = Math.round(meterY(state.barPosition + barSize));
  const barHeight = Math.round(TROUGH.height * barSize);
  context.fillStyle = COLORS.bar;
  context.fillRect(TROUGH.x + 1, barTop, TROUGH.width - 2, barHeight);
  context.fillStyle = COLORS.barLight;
  context.fillRect(TROUGH.x + 1, barTop, TROUGH.width - 2, 1);
  context.fillRect(TROUGH.x + 1, barTop + barHeight - 1, TROUGH.width - 2, 1);

  const treasure = state.treasure;
  if (treasure && treasureVisible(state)) {
    const y = Math.round(meterY(treasure.position)) - 8;
    drawSprite(context, sprites, treasureUrl, TROUGH.x + 2, y);
    context.fillStyle = COLORS.progressMid;
    context.fillRect(TROUGH.x + 2, y + 16, Math.round(16 * treasure.progress), 1);
  }

  if (state.species) {
    drawSprite(context, sprites, state.species.sprite, TROUGH.x + 2, Math.round(meterY(state.fishPosition)) - 8);
  }

  const filled = Math.round(PROGRESS.height * state.progress);
  context.fillStyle =
    state.progress < 0.33 ? COLORS.progressLow : state.progress < 0.66 ? COLORS.progressMid : COLORS.progressHigh;
  context.fillRect(PROGRESS.x + 2, PROGRESS.y + PROGRESS.height - filled, PROGRESS.width - 4, filled);
}
