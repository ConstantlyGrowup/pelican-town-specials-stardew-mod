import { useQuery } from "@tanstack/react-query";
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";
import { useCopy, useLocale } from "../../i18n/locale";
import {
  GRID_SIZE,
  STICKER_LAYERS,
  applyDab,
  clampOffset,
  commit,
  composite,
  cssColorAt,
  dabIndices,
  emptyLayer,
  emptyStudio,
  encodePng,
  floodFill,
  hasVisiblePixel,
  hexAt,
  pngDataUrl,
  redo,
  startHistory,
  toBase64,
  undo,
  type History,
  type PaintCell,
  type StickerLayerId,
  type StudioState,
} from "./pixelStudio/pixelGrid";
import { decodeSprite, importPicture } from "./pixelStudio/spriteDecoder";

type PixelStudioManifestView = components["schemas"]["PixelStudioManifestView"];
type PixelSpriteView = components["schemas"]["PixelSpriteView"];

export type PixelIconSnapshot = {
  /** Base64 PNG of the composited icon, or null when nothing is visible. */
  pngBase64: string | null;
};

type Tool = "brush" | "eraser" | "fill" | "eyedropper";
type TabId = "vessels" | "fillings" | "toppings" | "stickers";

const TABS: readonly TabId[] = ["vessels", "fillings", "toppings", "stickers"];
const TAB_LAYER: Record<TabId, StickerLayerId> = {
  vessels: "vessel",
  fillings: "filling",
  toppings: "topping",
  // Fishing reward stickers are garnishes that sit on top of the dish.
  stickers: "topping",
};
const FALLBACK_PALETTE = [
  "#3B2313",
  "#6E4226",
  "#AE7B4E",
  "#E6D3AE",
  "#FFFDF7",
  "#C93B2B",
  "#E67E35",
  "#F2C55C",
  "#56883B",
  "#4A89A8",
];

type Props = {
  /** Existing 16x16 icon (e.g. a cloned dish) loaded as the starting picture. */
  initialIconUrl: string | null;
  /** Changing this key resets the canvas (another draft was opened). */
  resetKey: string;
  disabled?: boolean;
  onChange: (snapshot: PixelIconSnapshot) => void;
};

export function PixelIconStudio({ initialIconUrl, resetKey, disabled = false, onChange }: Props) {
  const copy = useCopy();
  const locale = useLocale();
  const [history, setHistory] = useState<History>(() => startHistory(emptyStudio()));
  const [tool, setTool] = useState<Tool>("brush");
  const [color, setColor] = useState("#3B2313");
  const [mirror, setMirror] = useState(false);
  const [tab, setTab] = useState<TabId>("vessels");
  const [spriteError, setSpriteError] = useState(false);
  const strokeActive = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const manifest = useQuery({
    queryKey: ["pixel-studio-manifest"],
    queryFn: async (): Promise<PixelStudioManifestView> => {
      const { data, error } = await apiClient.GET("/api/v1/pixel-studio/manifest");
      if (error || !data) {
        throw new Error("manifest failed");
      }
      return data;
    },
    staleTime: 60_000,
    retry: false,
  });

  // Start from the draft's existing icon (cloned dishes) whenever the draft changes.
  useEffect(() => {
    let cancelled = false;
    setHistory(startHistory(emptyStudio()));
    if (initialIconUrl) {
      decodeSprite(initialIconUrl)
        .then((pixels) => {
          if (!cancelled) {
            setHistory(startHistory(emptyStudio(pixels)));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSpriteError(true);
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [resetKey, initialIconUrl]);

  const state = history.present;
  const pixels = useMemo(() => composite(state), [state]);
  const visible = hasVisiblePixel(pixels);
  const previewUrl = useMemo(() => pngDataUrl(pixels), [pixels]);

  useEffect(() => {
    onChange({ pngBase64: visible ? toBase64(encodePng(pixels)) : null });
  }, [pixels, visible, onChange]);

  useEffect(() => {
    const endStroke = () => {
      strokeActive.current = false;
    };
    window.addEventListener("pointerup", endStroke);
    return () => window.removeEventListener("pointerup", endStroke);
  }, []);

  const activeLayerId = TAB_LAYER[tab];
  const activeLayer = state.layers[activeLayerId];
  const palette = manifest.data?.recommendedPalette.length
    ? manifest.data.recommendedPalette
    : FALLBACK_PALETTE;

  function update(next: StudioState, { newStep }: { newStep: boolean }) {
    setHistory((current) =>
      newStep ? commit(current, next) : { ...current, present: next },
    );
  }

  function paintAt(x: number, y: number, newStep: boolean) {
    if (disabled) {
      return;
    }
    if (tool === "eyedropper") {
      const picked = hexAt(pixels, x, y);
      if (picked) {
        setColor(picked);
        setTool("brush");
      }
      return;
    }
    if (tool === "fill") {
      if (newStep) {
        update({ ...state, paint: floodFill(state, x, y, color, mirror) }, { newStep: true });
      }
      return;
    }
    const value: PaintCell = tool === "eraser" ? "erase" : color;
    update(
      { ...state, paint: applyDab(state.paint, dabIndices(x, y, mirror), value) },
      { newStep },
    );
  }

  function updateLayer(layerId: StickerLayerId, patch: Partial<StudioState["layers"][StickerLayerId]>) {
    update(
      {
        ...state,
        layers: { ...state.layers, [layerId]: { ...state.layers[layerId], ...patch } },
      },
      { newStep: true },
    );
  }

  async function placeSprite(sprite: PixelSpriteView) {
    setSpriteError(false);
    try {
      const spritePixels = await decodeSprite(sprite.spriteUrl);
      updateLayer(activeLayerId, {
        spriteUrl: sprite.spriteUrl,
        pixels: spritePixels,
        offsetX: 0,
        offsetY: 0,
      });
    } catch {
      setSpriteError(true);
    }
  }

  function nudge(dx: number, dy: number) {
    if (!activeLayer.pixels) {
      return;
    }
    updateLayer(activeLayerId, {
      offsetX: clampOffset(activeLayer.offsetX + dx),
      offsetY: clampOffset(activeLayer.offsetY + dy),
    });
  }

  async function onImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setSpriteError(false);
    try {
      const base = await importPicture(file);
      update({ ...state, base }, { newStep: true });
    } catch {
      setSpriteError(true);
    }
  }

  const tabLabels: Record<TabId, string> = {
    vessels: copy.pixelTabVessels,
    fillings: copy.pixelTabFillings,
    toppings: copy.pixelTabToppings,
    stickers: copy.pixelTabStickers,
  };
  const toolLabels: Record<Tool, string> = {
    brush: copy.pixelToolBrush,
    eraser: copy.pixelToolEraser,
    fill: copy.pixelToolFill,
    eyedropper: copy.pixelToolEyedropper,
  };
  const label = (item: { labelZh: string; labelEn: string }) =>
    locale === "zh-CN" ? item.labelZh : item.labelEn;
  const lockedLabel = (item: {
    labelZh: string;
    labelEn: string;
    unlockHintZh?: string;
    unlockHintEn?: string;
  }) =>
    copy.pixelStickerLockedLabel
      .replace("{name}", label(item))
      .replace(
        "{hint}",
        (locale === "zh-CN" ? item.unlockHintZh : item.unlockHintEn) ?? copy.pixelStickerLocked,
      );

  const tabItems: Array<
    PixelSpriteView & { unlocked?: boolean; unlockHintZh?: string; unlockHintEn?: string }
  > =
    tab === "stickers"
      ? (manifest.data?.unlockedStickers ?? [])
      : (manifest.data?.categories.find((category) => category.id === tab)?.items ?? []);

  return (
    <section className="pixel-studio paper-panel" aria-label={copy.pixelStudioTitle}>
      <div className="blueprint-section-heading">
        <p className="eyebrow">{copy.pixelStudioEyebrow}</p>
        <span className="field-counter">{copy.pixelStudioZeroToken}</span>
      </div>
      <h2 className="pixel-studio-title">{copy.pixelStudioTitle}</h2>

      <div className="pixel-studio-body">
        <div className="pixel-studio-stickers">
          <div className="pixel-tabs" role="tablist" aria-label={copy.pixelLayerTabsLabel}>
            {TABS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`pixel-tab${tab === id ? " is-active" : ""}`}
                onClick={() => setTab(id)}
              >
                {tabLabels[id]}
              </button>
            ))}
          </div>
          {manifest.isError && (
            <p className="hint" role="status">
              {copy.pixelManifestFailed}
            </p>
          )}
          {tab === "stickers" && manifest.isSuccess && tabItems.length === 0 && (
            <p className="hint pixel-stickers-empty">{copy.pixelStickersEmpty}</p>
          )}
          <div className="pixel-sticker-grid" role="tabpanel" aria-label={tabLabels[tab]}>
            {tabItems.map((item) => {
              const locked = item.unlocked === false;
              const selected = activeLayer.spriteUrl === item.spriteUrl;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`pixel-sticker${selected ? " is-selected" : ""}${locked ? " is-locked" : ""}`}
                  aria-pressed={selected}
                  aria-label={locked ? lockedLabel(item) : label(item)}
                  title={locked ? lockedLabel(item) : label(item)}
                  disabled={disabled || locked}
                  onClick={() => void placeSprite(item)}
                >
                  <img src={item.spriteUrl} alt="" width={32} height={32} />
                </button>
              );
            })}
          </div>
          <div className="pixel-layer-controls" aria-label={copy.pixelLayerControlsLabel} role="group">
            <span className="hint">
              {copy.pixelLayerOffset
                .replace("{x}", String(activeLayer.offsetX))
                .replace("{y}", String(activeLayer.offsetY))}
            </span>
            <button type="button" className="btn btn-small" onClick={() => nudge(0, -1)} disabled={disabled || !activeLayer.pixels} aria-label={copy.pixelNudgeUp}>
              ↑
            </button>
            <button type="button" className="btn btn-small" onClick={() => nudge(0, 1)} disabled={disabled || !activeLayer.pixels} aria-label={copy.pixelNudgeDown}>
              ↓
            </button>
            <button type="button" className="btn btn-small" onClick={() => nudge(-1, 0)} disabled={disabled || !activeLayer.pixels} aria-label={copy.pixelNudgeLeft}>
              ←
            </button>
            <button type="button" className="btn btn-small" onClick={() => nudge(1, 0)} disabled={disabled || !activeLayer.pixels} aria-label={copy.pixelNudgeRight}>
              →
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => updateLayer(activeLayerId, emptyLayer())}
              disabled={disabled || !activeLayer.pixels}
            >
              {copy.pixelClearLayer}
            </button>
          </div>
        </div>

        <div className="pixel-studio-canvas-column">
          <div className="pixel-toolbar" role="toolbar" aria-label={copy.pixelToolbarLabel}>
            {(Object.keys(toolLabels) as Tool[]).map((id) => (
              <button
                key={id}
                type="button"
                className={`btn btn-small pixel-tool${tool === id ? " is-active" : ""}`}
                aria-pressed={tool === id}
                onClick={() => setTool(id)}
                disabled={disabled}
              >
                {toolLabels[id]}
              </button>
            ))}
            <label className="pixel-mirror">
              <input
                type="checkbox"
                checked={mirror}
                onChange={(event) => setMirror(event.target.checked)}
                disabled={disabled}
              />
              {copy.pixelMirror}
            </label>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => setHistory((current) => undo(current))}
              disabled={disabled || history.past.length === 0}
            >
              {copy.pixelUndo}
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => setHistory((current) => redo(current))}
              disabled={disabled || history.future.length === 0}
            >
              {copy.pixelRedo}
            </button>
          </div>

          <div
            className="pixel-canvas"
            role="img"
            aria-label={copy.pixelCanvasLabel}
            data-tool={tool}
            onPointerLeave={() => {
              strokeActive.current = false;
            }}
          >
            {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, index) => {
              const x = index % GRID_SIZE;
              const y = Math.floor(index / GRID_SIZE);
              const fill = cssColorAt(pixels, index);
              return (
                <div
                  key={index}
                  className="pixel-cell"
                  data-x={x}
                  data-y={y}
                  data-color={fill ?? ""}
                  style={fill ? { background: fill } : undefined}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    strokeActive.current = true;
                    paintAt(x, y, true);
                  }}
                  onPointerEnter={() => {
                    if (strokeActive.current && (tool === "brush" || tool === "eraser")) {
                      paintAt(x, y, false);
                    }
                  }}
                />
              );
            })}
          </div>

          <div className="pixel-palette" role="group" aria-label={copy.pixelPaletteLabel}>
            {palette.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className={`pixel-swatch${color.toUpperCase() === swatch.toUpperCase() ? " is-selected" : ""}`}
                style={{ background: swatch }}
                aria-label={swatch}
                aria-pressed={color.toUpperCase() === swatch.toUpperCase()}
                onClick={() => {
                  setColor(swatch);
                  if (tool === "eraser" || tool === "eyedropper") {
                    setTool("brush");
                  }
                }}
                disabled={disabled}
              />
            ))}
            <label className="pixel-custom-color">
              {copy.pixelCustomColor}
              <input
                type="color"
                value={color.toLowerCase()}
                onChange={(event) => setColor(event.target.value.toUpperCase())}
                disabled={disabled}
              />
            </label>
          </div>

          <div className="pixel-canvas-actions">
            <button
              type="button"
              className="btn btn-small"
              onClick={() => fileInput.current?.click()}
              disabled={disabled}
            >
              {copy.pixelImportPicture}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              aria-label={copy.pixelImportPicture}
              onChange={(event) => void onImport(event)}
            />
            <button
              type="button"
              className="btn btn-small"
              onClick={() => update({ ...state, paint: emptyStudio().paint }, { newStep: true })}
              disabled={disabled || state.paint.every((cell) => cell === undefined)}
            >
              {copy.pixelClearPaint}
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => update(emptyStudio(), { newStep: true })}
              disabled={disabled || !visible}
            >
              {copy.pixelClearAll}
            </button>
          </div>
          {spriteError && (
            <p className="error" role="alert">
              {copy.pixelImageFailed}
            </p>
          )}
          {!visible && <p className="hint">{copy.pixelIconEmpty}</p>}
        </div>

        <div className="pixel-previews" aria-label={copy.pixelPreviewsLabel} role="group">
          <figure>
            <img src={previewUrl} alt={copy.pixelPreview1x} width={16} height={16} className="pixelated" />
            <figcaption>{copy.pixelPreview1x}</figcaption>
          </figure>
          <figure>
            <img src={previewUrl} alt={copy.pixelPreview3x} width={48} height={48} className="pixelated" />
            <figcaption>{copy.pixelPreview3x}</figcaption>
          </figure>
          <figure>
            <span className="pixel-inventory-slot">
              <img src={previewUrl} alt={copy.pixelPreviewSlot} width={64} height={64} className="pixelated" />
            </span>
            <figcaption>{copy.pixelPreviewSlot}</figcaption>
          </figure>
        </div>
      </div>
      <p className="hint">
        {copy.pixelLayerOrderHint.replace(
          "{layers}",
          STICKER_LAYERS.map((id) => copy.pixelLayerNames[id]).join(" → "),
        )}
      </p>
    </section>
  );
}
