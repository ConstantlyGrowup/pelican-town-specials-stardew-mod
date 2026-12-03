import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  GRID_SIZE,
  MAX_HISTORY,
  applyDab,
  binarizeAlpha,
  commit,
  composite,
  dabIndices,
  emptyPixels,
  emptyStudio,
  encodePng,
  floodFill,
  hasVisiblePixel,
  hexAt,
  indexOf,
  redo,
  startHistory,
  undo,
  type Pixels,
  type StudioState,
} from "./pixelGrid";

function solid(x: number, y: number, rgba: [number, number, number, number]): Pixels {
  const pixels = emptyPixels();
  pixels.set(rgba, indexOf(x, y) * 4);
  return pixels;
}

function rgbaAt(pixels: Pixels, x: number, y: number): number[] {
  const i = indexOf(x, y) * 4;
  return Array.from(pixels.subarray(i, i + 4));
}

describe("pixel grid compositing", () => {
  it("stacks base, vessel, filling, topping and paint in order", () => {
    const state: StudioState = {
      ...emptyStudio(solid(1, 1, [10, 10, 10, 255])),
      layers: {
        vessel: { spriteUrl: "v", pixels: solid(1, 1, [20, 0, 0, 255]), offsetX: 0, offsetY: 0 },
        filling: { spriteUrl: "f", pixels: solid(1, 1, [0, 30, 0, 255]), offsetX: 0, offsetY: 0 },
        topping: { spriteUrl: null, pixels: null, offsetX: 0, offsetY: 0 },
      },
    };

    expect(rgbaAt(composite(state), 1, 1)).toEqual([0, 30, 0, 255]);
    const painted = { ...state, paint: applyDab(state.paint, [indexOf(1, 1)], "#0000FF") };
    expect(rgbaAt(composite(painted), 1, 1)).toEqual([0, 0, 255, 255]);
    const erased = { ...state, paint: applyDab(state.paint, [indexOf(1, 1)], "erase") };
    expect(rgbaAt(composite(erased), 1, 1)).toEqual([0, 0, 0, 0]);
  });

  it("shifts a sticker layer by its 1px offsets and clips at the edge", () => {
    const state = emptyStudio();
    state.layers.topping = {
      spriteUrl: "t",
      pixels: solid(15, 0, [200, 100, 50, 255]),
      offsetX: -2,
      offsetY: 3,
    };
    const pixels = composite(state);

    expect(rgbaAt(pixels, 13, 3)).toEqual([200, 100, 50, 255]);
    expect(rgbaAt(pixels, 15, 0)).toEqual([0, 0, 0, 0]);

    state.layers.topping = { ...state.layers.topping, offsetX: 1 };
    expect(hasVisiblePixel(composite(state))).toBe(false);
  });

  it("mirrors brush dabs across the vertical centre line", () => {
    expect(dabIndices(2, 5, true)).toEqual([indexOf(2, 5), indexOf(13, 5)]);
    expect(dabIndices(2, 5, false)).toEqual([indexOf(2, 5)]);
  });

  it("flood fills only the connected region of the same colour", () => {
    let state = emptyStudio();
    // A vertical wall at x = 4 splits the canvas.
    const wall = Array.from({ length: GRID_SIZE }, (_, y) => indexOf(4, y));
    state = { ...state, paint: applyDab(state.paint, wall, "#3B2313") };

    const filled = composite({ ...state, paint: floodFill(state, 0, 0, "#56883B", false) });

    expect(hexAt(filled, 0, 0)).toBe("#56883B");
    expect(hexAt(filled, 3, 15)).toBe("#56883B");
    expect(hexAt(filled, 4, 7)).toBe("#3B2313");
    expect(hexAt(filled, 5, 0)).toBeNull();
  });

  it("binarizes imported alpha to hard edges", () => {
    const pixels = emptyPixels();
    pixels.set([10, 20, 30, 127], 0);
    pixels.set([10, 20, 30, 128], 4);

    const out = binarizeAlpha(pixels);

    expect(Array.from(out.subarray(0, 4))).toEqual([0, 0, 0, 0]);
    expect(Array.from(out.subarray(4, 8))).toEqual([10, 20, 30, 255]);
  });
});

describe("undo history", () => {
  it("undoes and redoes, and a new step clears the redo stack", () => {
    const a = emptyStudio();
    const b = { ...a, paint: applyDab(a.paint, [0], "#FFFFFF") };
    const c = { ...a, paint: applyDab(a.paint, [1], "#FFFFFF") };
    let history = commit(startHistory(a), b);

    history = undo(history);
    expect(history.present).toBe(a);
    history = redo(history);
    expect(history.present).toBe(b);
    history = commit(undo(history), c);
    expect(history.future).toEqual([]);
    expect(redo(history).present).toBe(c);
  });

  it("keeps at most 20 undo steps", () => {
    let history = startHistory(emptyStudio());
    for (let step = 0; step < 30; step += 1) {
      history = commit(history, emptyStudio());
    }
    expect(history.past).toHaveLength(MAX_HISTORY);
    for (let step = 0; step < 25; step += 1) {
      history = undo(history);
    }
    expect(history.past).toHaveLength(0);
    expect(history.future).toHaveLength(MAX_HISTORY);
  });
});

describe("png encoding", () => {
  it("writes a valid 16x16 RGBA PNG whose pixels round-trip", () => {
    const pixels = solid(3, 7, [86, 136, 59, 255]);
    pixels.set([201, 59, 43, 128], indexOf(15, 15) * 4);

    const png = encodePng(pixels);

    expect(Array.from(png.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    expect(String.fromCharCode(...png.subarray(12, 16))).toBe("IHDR");
    expect(view.getUint32(16)).toBe(16);
    expect(view.getUint32(20)).toBe(16);
    expect(png[24]).toBe(8); // bit depth
    expect(png[25]).toBe(6); // RGBA

    const idatLength = view.getUint32(33);
    expect(String.fromCharCode(...png.subarray(37, 41))).toBe("IDAT");
    const raw = inflateSync(Buffer.from(png.subarray(41, 41 + idatLength)));
    const stride = GRID_SIZE * 4 + 1;
    const decoded = new Uint8ClampedArray(GRID_SIZE * GRID_SIZE * 4);
    for (let y = 0; y < GRID_SIZE; y += 1) {
      expect(raw[y * stride]).toBe(0);
      decoded.set(raw.subarray(y * stride + 1, (y + 1) * stride), y * GRID_SIZE * 4);
    }
    expect(Array.from(decoded)).toEqual(Array.from(pixels));
  });
});
