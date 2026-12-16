import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { PixelIconStudio, type PixelIconSnapshot } from "./PixelIconStudio";
import { emptyPixels, indexOf } from "./pixelStudio/pixelGrid";

const decoder = vi.hoisted(() => ({
  decodeSprite: vi.fn<(url: string) => Promise<Uint8ClampedArray>>(),
}));

vi.mock("./pixelStudio/spriteDecoder", () => decoder);

const copy = catalogs["zh-CN"];
const server = setupServer();

const manifest = {
  schemaVersion: 1,
  canvasSize: 16,
  recommendedPalette: ["#3B2313", "#56883B", "#C93B2B"],
  categories: [
    {
      id: "vessels",
      labelZh: "器皿与杯盘",
      labelEn: "Vessels & Cups",
      items: [
        {
          id: "plate-ivory",
          labelZh: "象牙白瓷盘",
          labelEn: "Ivory Plate",
          spriteUrl: "/api/v1/pixel-studio/sprites/vessels/plate-ivory",
        },
      ],
    },
    { id: "fillings", labelZh: "主体", labelEn: "Main", items: [] },
    { id: "toppings", labelZh: "点缀", labelEn: "Toppings", items: [] },
  ],
  unlockedStickers: [
    {
      id: "reward-golden-star",
      labelZh: "垂钓金星奖章",
      labelEn: "Angler's Gold Star",
      spriteUrl: "/api/v1/pixel-studio/sprites/stickers/reward-golden-star",
      unlocked: true,
      unlockHintZh: "首次钓到鼓鼓河豚解锁",
      unlockHintEn: "Catch your first Pufferfish",
    },
    {
      id: "reward-legend-crown",
      labelZh: "传说主厨金冠",
      labelEn: "Legend Chef Crown",
      spriteUrl: "/api/v1/pixel-studio/sprites/stickers/reward-legend-crown",
      unlocked: false,
      unlockHintZh: "首次钓到鹈鹕镇传说鱼王解锁",
      unlockHintEn: "Catch The Legend",
    },
  ],
};

function pixelAt(x: number, y: number, rgba: [number, number, number, number]) {
  const pixels = emptyPixels();
  pixels.set(rgba, indexOf(x, y) * 4);
  return pixels;
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  server.use(http.get("/api/v1/pixel-studio/manifest", () => HttpResponse.json(manifest)));
  decoder.decodeSprite.mockReset();
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderStudio(props: Partial<Parameters<typeof PixelIconStudio>[0]> = {}) {
  const snapshots: PixelIconSnapshot[] = [];
  const onChange = vi.fn((snapshot: PixelIconSnapshot) => snapshots.push(snapshot));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocaleProvider>
        <PixelIconStudio initialIconUrl={null} resetKey="draft-1" onChange={onChange} {...props} />
      </LocaleProvider>
    </QueryClientProvider>,
  );
  return { snapshots, onChange, last: () => snapshots[snapshots.length - 1] };
}

function cell(x: number, y: number): HTMLElement {
  const element = document.querySelector<HTMLElement>(`.pixel-cell[data-x="${x}"][data-y="${y}"]`);
  if (!element) {
    throw new Error(`cell ${x},${y} missing`);
  }
  return element;
}

describe("PixelIconStudio", () => {
  it("starts empty and reports a PNG once a pixel is painted", async () => {
    const studio = renderStudio();
    expect(studio.last().pngBase64).toBeNull();
    expect(screen.getByText("选个餐盘，或直接画上一笔吧！")).toBeVisible();

    fireEvent.pointerDown(cell(2, 3));
    expect(localStorage.getItem("pts-coachmark-seen-blueprint-canvas")).toBeTruthy();

    expect(cell(2, 3)).toHaveAttribute("data-color", "#3B2313");
    const base64 = studio.last().pngBase64;
    expect(base64).toBeTruthy();
    const bytes = Uint8Array.from(atob(base64 ?? ""), (char) => char.charCodeAt(0));
    expect(Array.from(bytes.subarray(1, 4))).toEqual([80, 78, 71]); // "PNG"
  });

  it("paints with the keyboard without tabbing through 256 cells", () => {
    renderStudio();
    const canvas = screen.getByRole("group", { name: copy.pixelCanvasLabel });
    expect(canvas).toHaveAttribute("tabindex", "0");
    for (const key of ["ArrowUp", "ArrowRight", "ArrowDown", "Enter", "ArrowDown", " "]) {
      fireEvent.keyDown(canvas, { key });
    }
    expect(cell(1, 1)).toHaveAttribute("data-color", "#3B2313");
    expect(cell(1, 2)).toHaveAttribute("data-color", "#3B2313");
  });

  it("paints continuous strokes and mirrors them when symmetry is on", () => {
    renderStudio();
    fireEvent.click(screen.getByLabelText(copy.pixelMirror));

    fireEvent.pointerDown(cell(1, 1));
    fireEvent.pointerEnter(cell(2, 1));
    fireEvent.pointerUp(window);
    fireEvent.pointerEnter(cell(3, 1));

    expect(cell(1, 1)).toHaveAttribute("data-color", "#3B2313");
    expect(cell(2, 1)).toHaveAttribute("data-color", "#3B2313");
    expect(cell(14, 1)).toHaveAttribute("data-color", "#3B2313");
    expect(cell(13, 1)).toHaveAttribute("data-color", "#3B2313");
    expect(cell(3, 1)).toHaveAttribute("data-color", "");
  });

  it("undoes a whole stroke and redoes it", () => {
    const studio = renderStudio();
    fireEvent.pointerDown(cell(0, 0));
    fireEvent.pointerEnter(cell(1, 0));
    fireEvent.pointerUp(window);

    fireEvent.click(screen.getByRole("button", { name: copy.pixelUndo }));
    expect(cell(0, 0)).toHaveAttribute("data-color", "");
    expect(cell(1, 0)).toHaveAttribute("data-color", "");
    expect(studio.last().pngBase64).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: copy.pixelRedo }));
    expect(cell(1, 0)).toHaveAttribute("data-color", "#3B2313");
  });

  it("shows the custom colour name on keyboard focus and paints with the chosen colour", () => {
    renderStudio();
    const picker = screen.getByLabelText(copy.pixelCustomColor);
    fireEvent.focus(picker);
    expect(screen.getByRole("tooltip")).toHaveTextContent(copy.pixelCustomColor);
    fireEvent.change(picker, { target: { value: "#aedf50" } });
    fireEvent.pointerDown(cell(0, 0));
    expect(cell(0, 0)).toHaveAttribute("data-color", "#AEDF50");
  });

  it("supports palette, eraser, fill bucket and eyedropper", async () => {
    renderStudio();
    fireEvent.click(await screen.findByRole("button", { name: "#56883B" }));
    fireEvent.pointerDown(cell(5, 5));
    expect(cell(5, 5)).toHaveAttribute("data-color", "#56883B");

    fireEvent.click(screen.getByRole("button", { name: copy.pixelToolEraser }));
    fireEvent.pointerDown(cell(5, 5));
    expect(cell(5, 5)).toHaveAttribute("data-color", "");

    fireEvent.click(screen.getByRole("button", { name: "#C93B2B" }));
    fireEvent.pointerDown(cell(0, 0));
    fireEvent.click(screen.getByRole("button", { name: copy.pixelToolFill }));
    fireEvent.click(screen.getByRole("button", { name: "#56883B" }));
    fireEvent.click(screen.getByRole("button", { name: copy.pixelToolFill }));
    fireEvent.pointerDown(cell(8, 8));
    expect(cell(15, 15)).toHaveAttribute("data-color", "#56883B");
    expect(cell(0, 0)).toHaveAttribute("data-color", "#C93B2B");

    fireEvent.click(screen.getByRole("button", { name: copy.pixelToolEyedropper }));
    fireEvent.pointerDown(cell(0, 0));
    expect(screen.getByRole("button", { name: "#C93B2B" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: copy.pixelToolBrush })).toHaveAttribute("aria-pressed", "true");
  });

  it("stacks several fillings, toppings and a reward sticker without nudge buttons", async () => {
    const colors: Record<string, [number, number, number, number]> = {
      "/f/egg": [255, 220, 80, 255],
      "/f/bacon": [180, 60, 40, 255],
      "/t/herb": [80, 160, 60, 255],
      "/api/v1/pixel-studio/sprites/stickers/reward-golden-star": [244, 200, 82, 255],
    };
    const spots: Record<string, [number, number]> = {
      "/f/egg": [3, 3],
      "/f/bacon": [5, 5],
      "/t/herb": [7, 7],
      "/api/v1/pixel-studio/sprites/stickers/reward-golden-star": [9, 9],
    };
    decoder.decodeSprite.mockImplementation(async (url: string) => pixelAt(...spots[url], colors[url]));
    server.use(
      http.get("/api/v1/pixel-studio/manifest", () =>
        HttpResponse.json({
          ...manifest,
          categories: [
            manifest.categories[0],
            {
              id: "fillings",
              labelZh: "主体",
              labelEn: "Main",
              items: [
                { id: "egg", labelZh: "煎蛋", labelEn: "Egg", spriteUrl: "/f/egg" },
                { id: "bacon", labelZh: "培根", labelEn: "Bacon", spriteUrl: "/f/bacon" },
              ],
            },
            {
              id: "toppings",
              labelZh: "点缀",
              labelEn: "Toppings",
              items: [{ id: "herb", labelZh: "香草", labelEn: "Herb", spriteUrl: "/t/herb" }],
            },
          ],
        }),
      ),
    );
    renderStudio();

    fireEvent.click(await screen.findByRole("tab", { name: copy.pixelTabFillings }));
    fireEvent.click(await screen.findByRole("button", { name: "煎蛋" }));
    await waitFor(() => expect(cell(3, 3)).toHaveAttribute("data-color", "#FFDC50"));
    fireEvent.click(screen.getByRole("button", { name: "培根" }));
    await waitFor(() => expect(cell(5, 5)).toHaveAttribute("data-color", "#B43C28"));
    fireEvent.click(screen.getByRole("tab", { name: copy.pixelTabToppings }));
    fireEvent.click(await screen.findByRole("button", { name: "香草" }));
    await waitFor(() => expect(cell(7, 7)).toHaveAttribute("data-color", "#50A03C"));
    fireEvent.click(screen.getByRole("tab", { name: copy.pixelTabStickers }));
    fireEvent.click(screen.getByRole("button", { name: "垂钓金星奖章" }));
    await waitFor(() => expect(cell(9, 9)).toHaveAttribute("data-color", "#F4C852"));

    // Nothing replaced anything: both fillings and the topping are still there.
    expect(cell(3, 3)).toHaveAttribute("data-color", "#FFDC50");
    expect(cell(7, 7)).toHaveAttribute("data-color", "#50A03C");
    const placed = screen.getByRole("list", { name: copy.pixelPlacedLabel });
    expect(within(placed).getAllByRole("listitem")).toHaveLength(4);
    for (const name of [copy.pixelNudgeUp, copy.pixelNudgeDown, copy.pixelNudgeLeft, copy.pixelNudgeRight]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.getAllByRole("button").filter((button) => /^[↑↓←→]$/.test(button.textContent ?? ""))).toEqual([]);
  });

  it("drags a placed part with the select tool as one undo step and deletes it", async () => {
    decoder.decodeSprite.mockResolvedValue(pixelAt(4, 4, [255, 253, 247, 255]));
    renderStudio();

    fireEvent.click(await screen.findByRole("button", { name: "象牙白瓷盘" }));
    await waitFor(() => expect(cell(4, 4)).toHaveAttribute("data-color", "#FFFDF7"));
    // A freshly placed part is selected and the select tool is active.
    expect(screen.getByRole("button", { name: copy.pixelToolSelect })).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector(".pixel-selection")).not.toBeNull();

    fireEvent.pointerDown(cell(4, 4));
    fireEvent.pointerEnter(cell(5, 5));
    fireEvent.pointerEnter(cell(6, 7));
    fireEvent.pointerUp(window);
    expect(cell(6, 7)).toHaveAttribute("data-color", "#FFFDF7");
    expect(cell(4, 4)).toHaveAttribute("data-color", "");

    fireEvent.click(screen.getByRole("button", { name: copy.pixelUndo }));
    expect(cell(4, 4)).toHaveAttribute("data-color", "#FFFDF7");
    fireEvent.click(screen.getByRole("button", { name: copy.pixelRedo }));
    expect(cell(6, 7)).toHaveAttribute("data-color", "#FFFDF7");

    // Clicking empty canvas deselects; clicking the part selects it again.
    fireEvent.pointerDown(cell(0, 15));
    fireEvent.pointerUp(window);
    expect(document.querySelector(".pixel-selection")).toBeNull();
    fireEvent.pointerDown(cell(6, 7));
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: "Delete" });
    expect(cell(6, 7)).toHaveAttribute("data-color", "");

    fireEvent.click(screen.getByRole("button", { name: copy.pixelUndo }));
    expect(cell(6, 7)).toHaveAttribute("data-color", "#FFFDF7");
    fireEvent.click(screen.getByRole("button", { name: copy.pixelRemoveInstance.replace("{name}", "象牙白瓷盘") }));
    expect(cell(6, 7)).toHaveAttribute("data-color", "");
  });

  it("offers unlocked reward stickers as a topping and explains locked ones", async () => {
    decoder.decodeSprite.mockImplementation(async (url: string) =>
      url.includes("reward-golden-star")
        ? pixelAt(12, 2, [244, 200, 82, 255])
        : pixelAt(8, 8, [86, 136, 59, 255]),
    );
    renderStudio();

    fireEvent.click(await screen.findByRole("tab", { name: copy.pixelTabStickers }));

    const locked = screen.getByRole("button", { name: "传说主厨金冠（未解锁：首次钓到鹈鹕镇传说鱼王解锁）" });
    expect(locked).toHaveAttribute("aria-disabled", "true");
    // T5A: no native grey `title` box; a game-style tooltip explains the lock instead.
    expect(locked).not.toHaveAttribute("title");
    fireEvent.pointerEnter(locked.parentElement as HTMLElement);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("传说主厨金冠");
    expect(tooltip).toHaveTextContent("首次钓到鹈鹕镇传说鱼王解锁");
    expect(locked).toHaveAttribute("aria-describedby", tooltip.id);
    fireEvent.click(locked);
    expect(decoder.decodeSprite).not.toHaveBeenCalledWith(expect.stringContaining("reward-legend-crown"));
    fireEvent.pointerLeave(locked.parentElement as HTMLElement);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "垂钓金星奖章" }));
    await waitFor(() => expect(cell(12, 2)).toHaveAttribute("data-color", "#F4C852"));
    expect(screen.getByRole("tab", { name: copy.pixelTabStickers })).toHaveAttribute("aria-selected", "true");
  });

  it("explains how to earn reward stickers while none are available", async () => {
    server.use(
      http.get("/api/v1/pixel-studio/manifest", () =>
        HttpResponse.json({ ...manifest, unlockedStickers: [] }),
      ),
    );
    renderStudio();

    fireEvent.click(await screen.findByRole("tab", { name: copy.pixelTabStickers }));

    expect(await screen.findByText(copy.pixelStickersEmpty)).toBeInTheDocument();
  });

  it("loads an existing icon as the starting picture", async () => {
    decoder.decodeSprite.mockResolvedValue(pixelAt(7, 2, [86, 136, 59, 255]));
    const studio = renderStudio({ initialIconUrl: "/api/v1/assets/icon-1" });

    await waitFor(() => expect(cell(7, 2)).toHaveAttribute("data-color", "#56883B"));
    expect(decoder.decodeSprite).toHaveBeenCalledWith("/api/v1/assets/icon-1");
    expect(studio.last().pngBase64).toBeTruthy();
  });

  it("no longer offers importing a local picture (T5A)", () => {
    renderStudio();

    expect(screen.queryByText("导入本地小图")).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it("keeps drawing available when the sticker library fails to load", async () => {
    server.use(
      http.get("/api/v1/pixel-studio/manifest", () =>
        HttpResponse.json({ error: { code: "PTS_PIXEL_STUDIO_UNAVAILABLE" } }, { status: 503 }),
      ),
    );
    renderStudio();

    expect(await screen.findByText(copy.pixelManifestFailed)).toBeInTheDocument();
    fireEvent.pointerDown(cell(1, 1));
    expect(cell(1, 1)).toHaveAttribute("data-color", "#3B2313");
  });
});
