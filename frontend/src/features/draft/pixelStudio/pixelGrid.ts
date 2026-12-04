/**
 * Pure 16x16 pixel-icon model for the Blueprint 2.0 pixel studio.
 *
 * Everything here is framework- and canvas-free so it runs in unit tests:
 * layer compositing, flood fill, mirroring, offsets and PNG encoding.
 */

export const GRID_SIZE = 16;
export const PIXEL_COUNT = GRID_SIZE * GRID_SIZE;

/** RGBA pixels, row-major, 4 bytes per pixel. */
export type Pixels = Uint8ClampedArray;

/** Paint overrides: undefined = untouched, "erase" = forced transparent. */
export type PaintCell = string | "erase" | undefined;

/** Tech Pack T4B: every placed part is its own instance on a stack. */
export type SpriteKind = "vessel" | "filling" | "topping" | "sticker";
export const SPRITE_KIND_ORDER: readonly SpriteKind[] = ["vessel", "filling", "topping", "sticker"];
export const MAX_VESSELS = 1;
export const MAX_FILLINGS = 4;
/** Toppings and fishing reward stickers share one budget. */
export const MAX_GARNISHES = 6;

export type SpriteInstance = {
  instanceId: string;
  kind: SpriteKind;
  spriteId: string;
  spriteUrl: string;
  labelZh: string;
  labelEn: string;
  pixels: Pixels;
  offsetX: number;
  offsetY: number;
};

export type StudioState = {
  /** Imported picture or the existing icon of a cloned dish. */
  base: Pixels | null;
  /** Placed parts in insertion order; drawn grouped by kind. */
  items: SpriteInstance[];
  selectedInstanceId: string | null;
  paint: PaintCell[];
};

export const MAX_HISTORY = 20;
const MAX_OFFSET = GRID_SIZE - 1;

export function emptyPixels(): Pixels {
  return new Uint8ClampedArray(PIXEL_COUNT * 4);
}

export function emptyStudio(base: Pixels | null = null): StudioState {
  return {
    base,
    items: [],
    selectedInstanceId: null,
    paint: new Array<PaintCell>(PIXEL_COUNT).fill(undefined),
  };
}

/** Drawing order: vessel → fillings → toppings → stickers, insertion order within a kind. */
export function orderedItems(items: readonly SpriteInstance[]): SpriteInstance[] {
  return SPRITE_KIND_ORDER.flatMap((kind) => items.filter((item) => item.kind === kind));
}

function isGarnish(kind: SpriteKind): boolean {
  return kind === "topping" || kind === "sticker";
}

/** Whether one more part of `kind` fits (a vessel always fits: it replaces). */
export function canAdd(state: StudioState, kind: SpriteKind): boolean {
  if (kind === "vessel") return true;
  if (kind === "filling") return state.items.filter((item) => item.kind === "filling").length < MAX_FILLINGS;
  return state.items.filter((item) => isGarnish(item.kind)).length < MAX_GARNISHES;
}

/** Add a part and select it. A new vessel replaces the old one; full kinds are left unchanged. */
export function addInstance(state: StudioState, instance: SpriteInstance): StudioState {
  if (!canAdd(state, instance.kind)) {
    return state;
  }
  const items =
    instance.kind === "vessel" ? state.items.filter((item) => item.kind !== "vessel") : [...state.items];
  return { ...state, items: [...items, instance], selectedInstanceId: instance.instanceId };
}

export function moveInstance(state: StudioState, instanceId: string, offsetX: number, offsetY: number): StudioState {
  return {
    ...state,
    items: state.items.map((item) =>
      item.instanceId === instanceId
        ? { ...item, offsetX: clampOffset(offsetX), offsetY: clampOffset(offsetY) }
        : item,
    ),
  };
}

export function removeInstance(state: StudioState, instanceId: string): StudioState {
  return {
    ...state,
    items: state.items.filter((item) => item.instanceId !== instanceId),
    selectedInstanceId: state.selectedInstanceId === instanceId ? null : state.selectedInstanceId,
  };
}

export function selectInstance(state: StudioState, instanceId: string | null): StudioState {
  return { ...state, selectedInstanceId: instanceId };
}

/** The topmost placed part with a visible pixel at (x, y), or null. */
export function hitTestInstance(state: StudioState, x: number, y: number): string | null {
  const stack = orderedItems(state.items);
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const item = stack[index];
    const sx = x - item.offsetX;
    const sy = y - item.offsetY;
    if (inBounds(sx, sy) && item.pixels[indexOf(sx, sy) * 4 + 3] > 0) {
      return item.instanceId;
    }
  }
  return null;
}

/** Pixel bounds of a part as placed on the canvas (null when fully transparent). */
export function instanceBounds(item: SpriteInstance): { x: number; y: number; width: number; height: number } | null {
  let minX = GRID_SIZE;
  let minY = GRID_SIZE;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      if (item.pixels[indexOf(x, y) * 4 + 3] === 0) continue;
      const tx = x + item.offsetX;
      const ty = y + item.offsetY;
      if (!inBounds(tx, ty)) continue;
      minX = Math.min(minX, tx);
      minY = Math.min(minY, ty);
      maxX = Math.max(maxX, tx);
      maxY = Math.max(maxY, ty);
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

export function indexOf(x: number, y: number): number {
  return y * GRID_SIZE + x;
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < GRID_SIZE && y < GRID_SIZE;
}

export function clampOffset(value: number): number {
  return Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, value));
}

/** "#RRGGBB" → [r, g, b]; invalid input yields null. */
export function parseHex(color: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) {
    return null;
  }
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((part) => part.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/** Alpha-over composite of src onto dst (both straight-alpha RGBA). */
function blendInto(dst: Pixels, di: number, r: number, g: number, b: number, a: number): void {
  if (a === 0) {
    return;
  }
  if (a === 255 || dst[di + 3] === 0) {
    dst[di] = r;
    dst[di + 1] = g;
    dst[di + 2] = b;
    dst[di + 3] = a;
    return;
  }
  const srcA = a / 255;
  const dstA = dst[di + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  dst[di] = Math.round((r * srcA + dst[di] * dstA * (1 - srcA)) / outA);
  dst[di + 1] = Math.round((g * srcA + dst[di + 1] * dstA * (1 - srcA)) / outA);
  dst[di + 2] = Math.round((b * srcA + dst[di + 2] * dstA * (1 - srcA)) / outA);
  dst[di + 3] = Math.round(outA * 255);
}

function drawPixels(dst: Pixels, src: Pixels, offsetX = 0, offsetY = 0): void {
  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      const tx = x + offsetX;
      const ty = y + offsetY;
      if (!inBounds(tx, ty)) {
        continue;
      }
      const si = indexOf(x, y) * 4;
      blendInto(dst, indexOf(tx, ty) * 4, src[si], src[si + 1], src[si + 2], src[si + 3]);
    }
  }
}

/** Final icon: base → vessel → fillings → toppings → stickers → paint overrides. */
export function composite(state: StudioState): Pixels {
  const out = emptyPixels();
  if (state.base) {
    drawPixels(out, state.base);
  }
  for (const item of orderedItems(state.items)) {
    drawPixels(out, item.pixels, item.offsetX, item.offsetY);
  }
  state.paint.forEach((cell, index) => {
    if (cell === undefined) {
      return;
    }
    const di = index * 4;
    if (cell === "erase") {
      out[di] = 0;
      out[di + 1] = 0;
      out[di + 2] = 0;
      out[di + 3] = 0;
      return;
    }
    const rgb = parseHex(cell);
    if (rgb) {
      out[di] = rgb[0];
      out[di + 1] = rgb[1];
      out[di + 2] = rgb[2];
      out[di + 3] = 255;
    }
  });
  return out;
}

export function hasVisiblePixel(pixels: Pixels): boolean {
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] > 0) {
      return true;
    }
  }
  return false;
}

/** CSS color of one composited pixel, or null when fully transparent. */
export function cssColorAt(pixels: Pixels, index: number): string | null {
  const i = index * 4;
  const a = pixels[i + 3];
  if (a === 0) {
    return null;
  }
  if (a === 255) {
    return toHex(pixels[i], pixels[i + 1], pixels[i + 2]);
  }
  return `rgba(${pixels[i]}, ${pixels[i + 1]}, ${pixels[i + 2]}, ${(a / 255).toFixed(3)})`;
}

/** Opaque hex of a composited pixel (eyedropper); null when transparent. */
export function hexAt(pixels: Pixels, x: number, y: number): string | null {
  const i = indexOf(x, y) * 4;
  if (pixels[i + 3] === 0) {
    return null;
  }
  return toHex(pixels[i], pixels[i + 1], pixels[i + 2]);
}

/** Indices painted by one brush/eraser dab, honouring left-right mirroring. */
export function dabIndices(x: number, y: number, mirror: boolean): number[] {
  const indices = [indexOf(x, y)];
  const mx = GRID_SIZE - 1 - x;
  if (mirror && mx !== x) {
    indices.push(indexOf(mx, y));
  }
  return indices;
}

export function applyDab(paint: PaintCell[], indices: number[], value: PaintCell): PaintCell[] {
  const next = paint.slice();
  for (const index of indices) {
    next[index] = value;
  }
  return next;
}

/** 4-connected flood fill of the region sharing the composited colour at (x, y). */
export function floodFill(
  state: StudioState,
  x: number,
  y: number,
  color: string,
  mirror: boolean,
): PaintCell[] {
  const pixels = composite(state);
  const next = state.paint.slice();
  const fillRegion = (sx: number, sy: number) => {
    const start = indexOf(sx, sy) * 4;
    const target = [pixels[start], pixels[start + 1], pixels[start + 2], pixels[start + 3]];
    const sameAsTarget = (index: number) => {
      const i = index * 4;
      if (target[3] === 0) {
        return pixels[i + 3] === 0;
      }
      return (
        pixels[i] === target[0] &&
        pixels[i + 1] === target[1] &&
        pixels[i + 2] === target[2] &&
        pixels[i + 3] === target[3]
      );
    };
    const seen = new Set<number>();
    const stack: Array<[number, number]> = [[sx, sy]];
    while (stack.length > 0) {
      const [cx, cy] = stack.pop() as [number, number];
      if (!inBounds(cx, cy)) {
        continue;
      }
      const index = indexOf(cx, cy);
      if (seen.has(index) || !sameAsTarget(index)) {
        continue;
      }
      seen.add(index);
      next[index] = color;
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
  };
  fillRegion(x, y);
  const mx = GRID_SIZE - 1 - x;
  if (mirror && mx !== x) {
    fillRegion(mx, y);
  }
  return next;
}

/** Hard-edged alpha (alpha >= 128 ? 255 : 0) for imported pictures. */
export function binarizeAlpha(pixels: Pixels): Pixels {
  const out = new Uint8ClampedArray(pixels);
  for (let i = 3; i < out.length; i += 4) {
    out[i] = out[i] >= 128 ? 255 : 0;
    if (out[i] === 0) {
      out[i - 3] = 0;
      out[i - 2] = 0;
      out[i - 1] = 0;
    }
  }
  return out;
}

/** Undo/redo history holding at most MAX_HISTORY past snapshots. */
export type History = { past: StudioState[]; present: StudioState; future: StudioState[] };

export function startHistory(state: StudioState): History {
  return { past: [], present: state, future: [] };
}

export function commit(history: History, next: StudioState): History {
  const past = [...history.past, history.present].slice(-MAX_HISTORY);
  return { past, present: next, future: [] };
}

export function undo(history: History): History {
  if (history.past.length === 0) {
    return history;
  }
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redo(history: History): History {
  if (history.future.length === 0) {
    return history;
  }
  const [next, ...rest] = history.future;
  return { past: [...history.past, history.present].slice(-MAX_HISTORY), present: next, future: rest };
}

// --- PNG encoding (uncompressed deflate; a 16x16 icon is ~1.1 KB) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function u32(value: number): number[] {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}

function chunk(type: string, data: Uint8Array): number[] {
  const typeBytes = Array.from(type, (char) => char.charCodeAt(0));
  const body = new Uint8Array([...typeBytes, ...data]);
  return [...u32(data.length), ...body, ...u32(crc32(body))];
}

/** Encode 16x16 RGBA pixels as a PNG (stored deflate blocks, no compression). */
export function encodePng(pixels: Pixels): Uint8Array {
  const raw = new Uint8Array(GRID_SIZE * (GRID_SIZE * 4 + 1));
  for (let y = 0; y < GRID_SIZE; y += 1) {
    const rowStart = y * (GRID_SIZE * 4 + 1);
    raw[rowStart] = 0; // filter: none
    raw.set(pixels.subarray(y * GRID_SIZE * 4, (y + 1) * GRID_SIZE * 4), rowStart + 1);
  }
  const len = raw.length; // < 65535, so one stored block
  const zlib = new Uint8Array([
    0x78,
    0x01,
    0x01,
    len & 255,
    (len >>> 8) & 255,
    ~len & 255,
    (~len >>> 8) & 255,
    ...raw,
    ...u32(adler32(raw)),
  ]);
  const ihdr = new Uint8Array([...u32(GRID_SIZE), ...u32(GRID_SIZE), 8, 6, 0, 0, 0]);
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk("IHDR", ihdr),
    ...chunk("IDAT", zlib),
    ...chunk("IEND", new Uint8Array()),
  ]);
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function pngDataUrl(pixels: Pixels): string {
  return `data:image/png;base64,${toBase64(encodePng(pixels))}`;
}
