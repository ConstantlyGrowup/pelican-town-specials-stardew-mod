/**
 * Canvas drawing for the fishing minigame (browser only; tests mock this module).
 *
 * One 368×96 logical canvas: the 320×96 river strip on the left, a 48×96
 * wooden fishing meter on the right. Every sprite is drawn at integer scale
 * with smoothing off so the 16×16 pixel art stays crisp.
 */

import biteAlertUrl from "../../assets/fishing/bite-alert.png";
import bobberUrl from "../../assets/fishing/bobber.png";
import riverUrl from "../../assets/fishing/river-strip-bg.png";
import treasureUrl from "../../assets/fishing/treasure-chest.png";
import { FISH_SPECIES } from "./fishingCatalog";
import { BAR_SIZE, treasureVisible, type FishingState } from "./fishingEngine";

export const CANVAS_WIDTH = 368;
export const CANVAS_HEIGHT = 96;

const SCENE_WIDTH = 320;
const BOBBER_X = 188;
const BOBBER_Y = 58;
const ROD_TIP = { x: 46, y: 20 };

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
  progressLow: "#C93B2B",
  progressMid: "#F4C852",
  progressHigh: "#56883B",
  ripple: "#D6E6F0",
};

const images = new Map<string, HTMLImageElement>();

function sprite(url: string): HTMLImageElement {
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

export type FishingRenderer = {
  draw: (state: FishingState, seconds: number) => void;
};

export function createFishingRenderer(canvas: HTMLCanvasElement): FishingRenderer | null {
  const context = canvas.getContext("2d");
  if (!context) {
    return null;
  }
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  // Warm the sprite cache so the first bite does not flash.
  [riverUrl, bobberUrl, biteAlertUrl, treasureUrl, ...FISH_SPECIES.map((s) => s.sprite)].forEach(sprite);
  return {
    draw(state, seconds) {
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      drawScene(context, state, seconds);
      drawMeter(context, state);
    },
  };
}

function drawImage(context: CanvasRenderingContext2D, url: string, x: number, y: number, scale = 1) {
  const image = sprite(url);
  if (ready(image)) {
    context.drawImage(image, Math.round(x), Math.round(y), image.naturalWidth * scale, image.naturalHeight * scale);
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

function drawScene(context: CanvasRenderingContext2D, state: FishingState, seconds: number) {
  drawImage(context, riverUrl, 0, 0);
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
  pixelLine(context, ROD_TIP, { x: bobberX + 8, y: bobberY + 3 });

  if (state.phase === "WAITING_BITE" || state.phase === "REELING") {
    // A soft ripple ring that slowly breathes around the bobber.
    const radius = 10 + Math.round((seconds * 6) % 6);
    context.fillStyle = COLORS.ripple;
    context.fillRect(bobberX + 8 - radius, bobberY + 13, 4, 1);
    context.fillRect(bobberX + 4 + radius, bobberY + 13, 4, 1);
  }
  if (state.phase !== "CAUGHT") {
    drawImage(context, bobberUrl, bobberX, bobberY);
  }
  if (state.phase === "BITE_WINDOW") {
    const hop = Math.round(Math.abs(Math.sin(seconds * 9)) * 2);
    drawImage(context, biteAlertUrl, bobberX, bobberY - 34 - hop, 2);
  }
  if (state.phase === "CAUGHT" && state.species) {
    const leap = Math.round(Math.min(state.timer * 60, 18));
    drawImage(context, state.species.sprite, bobberX - 8, BOBBER_Y - 10 - leap, 2);
    if (state.treasure?.collected) {
      drawImage(context, treasureUrl, bobberX + 26, BOBBER_Y - 4 - leap);
    }
  }
}

function meterY(position: number): number {
  return TROUGH.y + TROUGH.height * (1 - position);
}

function drawMeter(context: CanvasRenderingContext2D, state: FishingState) {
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
  const barTop = Math.round(meterY(state.barPosition + BAR_SIZE));
  const barHeight = Math.round(TROUGH.height * BAR_SIZE);
  context.fillStyle = COLORS.bar;
  context.fillRect(TROUGH.x + 1, barTop, TROUGH.width - 2, barHeight);
  context.fillStyle = COLORS.barLight;
  context.fillRect(TROUGH.x + 1, barTop, TROUGH.width - 2, 1);
  context.fillRect(TROUGH.x + 1, barTop + barHeight - 1, TROUGH.width - 2, 1);

  const treasure = state.treasure;
  if (treasure && treasureVisible(state)) {
    const y = Math.round(meterY(treasure.position)) - 8;
    drawImage(context, treasureUrl, TROUGH.x + 2, y);
    context.fillStyle = COLORS.progressMid;
    context.fillRect(TROUGH.x + 2, y + 16, Math.round(16 * treasure.progress), 1);
  }

  if (state.species) {
    drawImage(context, state.species.sprite, TROUGH.x + 2, Math.round(meterY(state.fishPosition)) - 8);
  }

  const filled = Math.round(PROGRESS.height * state.progress);
  context.fillStyle =
    state.progress < 0.33 ? COLORS.progressLow : state.progress < 0.66 ? COLORS.progressMid : COLORS.progressHigh;
  context.fillRect(PROGRESS.x + 2, PROGRESS.y + PROGRESS.height - filled, PROGRESS.width - 4, filled);
}
