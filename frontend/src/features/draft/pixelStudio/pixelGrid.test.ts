import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  GRID_SIZE,
  MAX_FILLINGS,
  MAX_GARNISHES,
  MAX_HISTORY,
  addInstance,
  canAdd,
  hitTestInstance,
  instanceBounds,
  moveInstance,
  orderedItems,
  removeInstance,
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
  type SpriteInstance,
  type SpriteKind,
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

let nextId = 0;
function part(kind: SpriteKind, pixels: Pixels, offsetX = 0, offsetY = 0): SpriteInstance {
  nextId += 1;
  return {
    instanceId: `${kind}-${nextId}`,
    kind,
    spriteId: `${kind}-sprite-${nextId}`,
    spriteUrl: `/sprites/${kind}/${nextId}`,
    labelZh: kind,
    labelEn: kind,
    pixels,
    offsetX,
    offsetY,
  };
}

describe("pixel grid compositing", () => {
  it("stacks base, vessel, fillings, toppings, stickers and paint in order", () => {
    let state: StudioState = emptyStudio(solid(1, 1, [10, 10, 10, 255]));
    // Added out of order on purpose: drawing order follows the kind.
    state = addInstance(state, part("sticker", solid(1, 1, [0, 0, 40, 255])));
    state = addInstance(state, part("filling", solid(1, 1, [0, 30, 0, 255])));
    state = addInstance(state, part("vessel", solid(1, 1, [20, 0, 0, 255])));

    expect(orderedItems(state.items).map((item) => item.kind)).toEqual(["vessel", "filling", "sticker"]);
    expect(rgbaAt(composite(state), 1, 1)).toEqual([0, 0, 40, 255]);
    const painted = { ...state, paint: applyDab(state.paint, [indexOf(1, 1)], "#0000FF") };
    expect(rgbaAt(composite(painted), 1, 1)).toEqual([0, 0, 255, 255]);
    const erased = { ...state, paint: applyDab(state.paint, [indexOf(1, 1)], "erase") };
    expect(rgbaAt(composite(erased), 1, 1)).toEqual([0, 0, 0, 0]);
  });

  it("shifts a part by its offsets and clips at the edge", () => {
    const topping = part("topping", solid(15, 0, [200, 100, 50, 255]), -2, 3);
    let state = addInstance(emptyStudio(), topping);

    expect(rgbaAt(composite(state), 13, 3)).toEqual([200, 100, 50, 255]);
    expect(rgbaAt(composite(state), 15, 0)).toEqual([0, 0, 0, 0]);

    state = moveInstance(state, topping.instanceId, 1, 3);
    expect(hasVisiblePixel(composite(state))).toBe(false);
  });
});

describe("part stack (T4B)", () => {
  it("keeps several fillings and garnishes but only one vessel", () => {
    let state = emptyStudio();
    state = addInstance(state, part("vessel", solid(0, 0, [1, 1, 1, 255])));
    const plate = part("vessel", solid(0, 0, [2, 2, 2, 255]));
    state = addInstance(state, plate);
    state = addInstance(state, part("filling", solid(1, 1, [3, 3, 3, 255])));
    state = addInstance(state, part("filling", solid(2, 2, [4, 4, 4, 255])));
    state = addInstance(state, part("topping", solid(3, 3, [5, 5, 5, 255])));
    state = addInstance(state, part("sticker", solid(4, 4, [6, 6, 6, 255])));

    expect(state.items.filter((item) => item.kind === "vessel").map((item) => item.instanceId)).toEqual([
      plate.instanceId,
    ]);
    expect(state.items.filter((item) => item.kind === "filling")).toHaveLength(2);
    // A topping and a reward sticker no longer push each other out.
    expect(state.items.map((item) => item.kind)).toContain("topping");
    expect(state.items.map((item) => item.kind)).toContain("sticker");
    expect(state.selectedInstanceId).toBe(state.items[state.items.length - 1].instanceId);
  });

  it("caps fillings at 4 and toppings plus stickers at 6", () => {
    let state = emptyStudio();
    for (let index = 0; index < MAX_FILLINGS; index += 1) {
      state = addInstance(state, part("filling", emptyPixels()));
    }
    expect(canAdd(state, "filling")).toBe(false);
    expect(addInstance(state, part("filling", emptyPixels()))).toBe(state);

    for (let index = 0; index < MAX_GARNISHES; index += 1) {
      state = addInstance(state, part(index % 2 ? "sticker" : "topping", emptyPixels()));
    }
    expect(canAdd(state, "topping")).toBe(false);
    expect(canAdd(state, "sticker")).toBe(false);
    expect(canAdd(state, "vessel")).toBe(true);
  });

  it("hit-tests the topmost visible part and moves or removes it", () => {
    const filling = part("filling", solid(5, 5, [9, 9, 9, 255]));
    const sticker = part("sticker", solid(5, 5, [8, 8, 8, 255]));
    let state = addInstance(addInstance(emptyStudio(), sticker), filling);

    expect(hitTestInstance(state, 5, 5)).toBe(sticker.instanceId);
    expect(hitTestInstance(state, 6, 6)).toBeNull();

    state = moveInstance(state, sticker.instanceId, 2, -1);
    expect(hitTestInstance(state, 7, 4)).toBe(sticker.instanceId);
    expect(hitTestInstance(state, 5, 5)).toBe(filling.instanceId);
    expect(instanceBounds(state.items.find((item) => item.instanceId === sticker.instanceId) as SpriteInstance)).toEqual({
      x: 7,
      y: 4,
      width: 1,
      height: 1,
    });

    state = { ...state, selectedInstanceId: sticker.instanceId };
    state = removeInstance(state, sticker.instanceId);
    expect(state.selectedInstanceId).toBeNull();
    expect(hitTestInstance(state, 7, 4)).toBeNull();
  });

  it("undoes and redoes placing, moving and removing parts", () => {
    const sticker = part("sticker", solid(2, 2, [8, 8, 8, 255]));
    let history = startHistory(emptyStudio());
    history = commit(history, addInstance(history.present, sticker));
    history = commit(history, moveInstance(history.present, sticker.instanceId, 3, 0));
    history = commit(history, removeInstance(history.present, sticker.instanceId));

    expect(history.present.items).toHaveLength(0);
    history = undo(history);
    expect(history.present.items[0].offsetX).toBe(3);
    history = undo(history);
    expect(history.present.items[0].offsetX).toBe(0);
    history = redo(history);
    expect(history.present.items[0].offsetX).toBe(3);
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
