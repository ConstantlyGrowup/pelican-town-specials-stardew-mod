/**
 * Browser-only image decoding for the pixel studio (needs <canvas>).
 *
 * Kept apart from `pixelGrid.ts` so unit tests can mock this module while the
 * pixel logic itself stays canvas-free.
 */

import { GRID_SIZE, binarizeAlpha, type Pixels } from "./pixelGrid";

const cache = new Map<string, Promise<Pixels>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image failed to load"));
    image.src = src;
  });
}

function rasterize(image: CanvasImageSource, width: number, height: number): Pixels {
  const canvas = document.createElement("canvas");
  canvas.width = GRID_SIZE;
  canvas.height = GRID_SIZE;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("canvas is unavailable");
  }
  context.imageSmoothingEnabled = width > GRID_SIZE || height > GRID_SIZE;
  context.clearRect(0, 0, GRID_SIZE, GRID_SIZE);
  // Fit inside 16x16 keeping the aspect ratio, centred.
  const scale = Math.min(GRID_SIZE / width, GRID_SIZE / height);
  const drawWidth = Math.max(1, Math.round(width * scale));
  const drawHeight = Math.max(1, Math.round(height * scale));
  const dx = Math.floor((GRID_SIZE - drawWidth) / 2);
  const dy = Math.floor((GRID_SIZE - drawHeight) / 2);
  context.drawImage(image, dx, dy, drawWidth, drawHeight);
  return new Uint8ClampedArray(context.getImageData(0, 0, GRID_SIZE, GRID_SIZE).data);
}

/** Decode a 16x16 sprite (sticker or existing icon) into RGBA pixels. */
export function decodeSprite(url: string): Promise<Pixels> {
  const cached = cache.get(url);
  if (cached) {
    return cached;
  }
  const pending = loadImage(url).then((image) =>
    rasterize(image, image.naturalWidth || GRID_SIZE, image.naturalHeight || GRID_SIZE),
  );
  pending.catch(() => cache.delete(url));
  cache.set(url, pending);
  return pending;
}

/** Scale a local picture down to a hard-edged 16x16 base layer. */
export async function importPicture(file: File): Promise<Pixels> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const pixels = rasterize(image, image.naturalWidth, image.naturalHeight);
    return binarizeAlpha(pixels);
  } finally {
    URL.revokeObjectURL(url);
  }
}
