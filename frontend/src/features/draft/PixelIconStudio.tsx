import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";
import { DiegeticCoachmark } from "../../components/ui/DiegeticCoachmark";
import { GamePixelTooltip } from "../../components/ui/GamePixelTooltip";
import { useCopy, useLocale } from "../../i18n/locale";
import {
  GRID_SIZE,
  addInstance,
  applyDab,
  canAdd,
  commit,
  composite,
  cssColorAt,
  dabIndices,
  emptyStudio,
  encodePng,
  floodFill,
  hasVisiblePixel,
  hexAt,
  hitTestInstance,
  instanceBounds,
  moveInstance,
  orderedItems,
  pngDataUrl,
  redo,
  removeInstance,
  selectInstance,
  startHistory,
  toBase64,
  undo,
  type History,
  type PaintCell,
  type SpriteKind,
  type StudioState,
} from "./pixelStudio/pixelGrid";
import { decodeSprite } from "./pixelStudio/spriteDecoder";
import { ToolIcon, type ToolIconName } from "./pixelStudio/toolIcons";

type PixelStudioManifestView = components["schemas"]["PixelStudioManifestView"];
type PixelSpriteView = components["schemas"]["PixelSpriteView"];

export type PixelIconSnapshot = {
  /** Base64 PNG of the composited icon, or null when nothing is visible. */
  pngBase64: string | null;
  /** Distinguishes a cleared canvas from an initial icon still loading. */
  edited: boolean;
};

type Tool = "select" | "brush" | "eraser" | "fill" | "eyedropper";
type TabId = "vessels" | "fillings" | "toppings" | "stickers";

const TABS: readonly TabId[] = ["vessels", "fillings", "toppings", "stickers"];
const TAB_KIND: Record<TabId, SpriteKind> = {
  vessels: "vessel",
  fillings: "filling",
  toppings: "topping",
  // Fishing reward stickers are garnishes drawn on top of the dish.
  stickers: "sticker",
};

let instanceCounter = 0;
function newInstanceId(): string {
  instanceCounter += 1;
  return `part-${Date.now().toString(36)}-${instanceCounter}`;
}

type Drag = { instanceId: string; startX: number; startY: number; offsetX: number; offsetY: number; moved: boolean };

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}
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
  const [limitKind, setLimitKind] = useState<SpriteKind | null>(null);
  const [cursor, setCursor] = useState({ x: 0, y: 0 });
  const strokeActive = useRef(false);
  const drag = useRef<Drag | null>(null);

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

  const edited = history.past.length > 0;
  useEffect(() => {
    onChange({ pngBase64: visible ? toBase64(encodePng(pixels)) : null, edited });
  }, [pixels, visible, edited, onChange]);

  useEffect(() => {
    const endStroke = () => {
      strokeActive.current = false;
      drag.current = null;
    };
    window.addEventListener("pointerup", endStroke);
    return () => window.removeEventListener("pointerup", endStroke);
  }, []);

  // Delete / Backspace removes the selected part (never while typing).
  const selectedId = state.selectedInstanceId;
  useEffect(() => {
    if (!selectedId || disabled) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.key === "Delete" || event.key === "Backspace") && !isTyping(event.target)) {
        event.preventDefault();
        setHistory((current) => commit(current, removeInstance(current.present, selectedId)));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId, disabled]);

  const activeKind = TAB_KIND[tab];
  const placed = orderedItems(state.items);
  const selectedItem = state.items.find((item) => item.instanceId === selectedId) ?? null;
  const selectionBox = selectedItem ? instanceBounds(selectedItem) : null;
  const palette = manifest.data?.recommendedPalette.length
    ? manifest.data.recommendedPalette
    : FALLBACK_PALETTE;

  function update(next: StudioState, { newStep }: { newStep: boolean }) {
    setHistory((current) =>
      newStep ? commit(current, next) : { ...current, present: next },
    );
  }

  /** Select tool: grab the topmost part under the pointer and drag it by whole cells. */
  function selectAt(x: number, y: number) {
    const hit = hitTestInstance(state, x, y);
    update(selectInstance(state, hit), { newStep: false });
    const item = state.items.find((candidate) => candidate.instanceId === hit);
    drag.current = item
      ? { instanceId: item.instanceId, startX: x, startY: y, offsetX: item.offsetX, offsetY: item.offsetY, moved: false }
      : null;
  }

  function dragTo(x: number, y: number) {
    const current = drag.current;
    if (!current) {
      return;
    }
    const next = moveInstance(
      state,
      current.instanceId,
      current.offsetX + x - current.startX,
      current.offsetY + y - current.startY,
    );
    // The whole drag is one undo step.
    update(next, { newStep: !current.moved });
    current.moved = true;
  }

  function paintAt(x: number, y: number, newStep: boolean) {
    if (disabled) {
      return;
    }
    if (tool === "select") {
      if (newStep) selectAt(x, y);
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

  function onCanvasKey(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const { x, y } = cursor;
    switch (event.key) {
      case "ArrowLeft": setCursor({ x: Math.max(0, x - 1), y }); break;
      case "ArrowRight": setCursor({ x: Math.min(GRID_SIZE - 1, x + 1), y }); break;
      case "ArrowUp": setCursor({ x, y: Math.max(0, y - 1) }); break;
      case "ArrowDown": setCursor({ x, y: Math.min(GRID_SIZE - 1, y + 1) }); break;
      case "Enter":
      case " ":
        paintAt(x, y, true);
        drag.current = null;
        break;
      default: return;
    }
    event.preventDefault();
  }

  async function placeSprite(sprite: PixelSpriteView) {
    setSpriteError(false);
    if (!canAdd(state, activeKind)) {
      setLimitKind(activeKind);
      return;
    }
    setLimitKind(null);
    try {
      const spritePixels = await decodeSprite(sprite.spriteUrl);
      setHistory((current) =>
        commit(
          current,
          addInstance(current.present, {
            instanceId: newInstanceId(),
            kind: activeKind,
            spriteId: sprite.id,
            spriteUrl: sprite.spriteUrl,
            labelZh: sprite.labelZh,
            labelEn: sprite.labelEn,
            pixels: spritePixels,
            offsetX: 0,
            offsetY: 0,
          }),
        ),
      );
      // A freshly placed part is selected and ready to drag into place.
      setTool("select");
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
    select: copy.pixelToolSelect,
    brush: copy.pixelToolBrush,
    eraser: copy.pixelToolEraser,
    fill: copy.pixelToolFill,
    eyedropper: copy.pixelToolEyedropper,
  };
  const toolHints: Record<Tool, string> = {
    select: copy.pixelToolSelectHint,
    brush: copy.pixelToolBrushHint,
    eraser: copy.pixelToolEraserHint,
    fill: copy.pixelToolFillHint,
    eyedropper: copy.pixelToolEyedropperHint,
  };
  const label = (item: { labelZh: string; labelEn: string }) =>
    locale === "zh-CN" ? item.labelZh : item.labelEn;
  const unlockHint = (item: { unlockHintZh?: string; unlockHintEn?: string }) =>
    (locale === "zh-CN" ? item.unlockHintZh : item.unlockHintEn) ?? copy.pixelStickerLocked;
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
      <DiegeticCoachmark
        id="blueprint-canvas"
        message={copy.coachmarkBlueprint}
        dismissed={placed.length > 0 || state.paint.some((cell) => cell !== undefined)}
      />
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
              const selected = state.items.some((placedItem) => placedItem.spriteUrl === item.spriteUrl);
              return (
                <GamePixelTooltip
                  key={item.id}
                  title={label(item)}
                  lines={[
                    copy.pixelTooltipLayer.replace("{layer}", copy.pixelLayerNames[activeKind]),
                    locked ? copy.pixelTooltipLocked.replace("{hint}", unlockHint(item)) : copy.pixelTooltipPlace,
                  ]}
                >
                  <button
                    type="button"
                    className={`pixel-sticker${selected ? " is-selected" : ""}${locked ? " is-locked" : ""}`}
                    aria-pressed={selected}
                    aria-label={locked ? lockedLabel(item) : label(item)}
                    // A locked badge stays hoverable/focusable so its unlock hint is reachable.
                    aria-disabled={disabled || locked}
                    disabled={disabled}
                    onClick={() => {
                      if (!locked) void placeSprite(item);
                    }}
                  >
                    <img src={item.spriteUrl} alt="" width={32} height={32} />
                  </button>
                </GamePixelTooltip>
              );
            })}
          </div>
          {limitKind && (
            <p className="hint pixel-limit" role="status">
              {limitKind === "filling" ? copy.pixelLimitFillings : copy.pixelLimitGarnishes}
            </p>
          )}
        </div>

        <div className="pixel-studio-canvas-column">
          <div className="pixel-toolbar" role="toolbar" aria-label={copy.pixelToolbarLabel}>
            {(Object.keys(toolLabels) as Tool[]).map((id) => (
              <ToolButton
                key={id}
                icon={id}
                label={toolLabels[id]}
                hint={toolHints[id]}
                pressed={tool === id}
                onClick={() => setTool(id)}
                disabled={disabled}
              />
            ))}
            <span className="pixel-toolbar__divider" aria-hidden="true" />
            <ToolButton
              icon="mirror"
              label={copy.pixelMirror}
              hint={copy.pixelMirrorHint}
              pressed={mirror}
              onClick={() => setMirror((current) => !current)}
              disabled={disabled}
            />
            <ToolButton
              icon="undo"
              label={copy.pixelUndo}
              hint={copy.pixelUndoHint}
              onClick={() => setHistory((current) => undo(current))}
              disabled={disabled || history.past.length === 0}
            />
            <ToolButton
              icon="redo"
              label={copy.pixelRedo}
              hint={copy.pixelRedoHint}
              onClick={() => setHistory((current) => redo(current))}
              disabled={disabled || history.future.length === 0}
            />
            <span className="pixel-toolbar__divider" aria-hidden="true" />
            <ToolButton
              icon="clearPaint"
              label={copy.pixelClearPaint}
              hint={copy.pixelClearPaintHint}
              onClick={() => update({ ...state, paint: emptyStudio().paint }, { newStep: true })}
              disabled={disabled || state.paint.every((cell) => cell === undefined)}
            />
            <ToolButton
              icon="clearAll"
              label={copy.pixelClearAll}
              hint={copy.pixelClearAllHint}
              onClick={() => update(emptyStudio(), { newStep: true })}
              disabled={disabled || !visible}
            />
          </div>

          <div
            className="pixel-canvas"
            role="group"
            aria-label={copy.pixelCanvasLabel}
            aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Enter Space"
            tabIndex={disabled ? -1 : 0}
            data-tool={tool}
            onKeyDown={onCanvasKey}
            onPointerLeave={() => {
              strokeActive.current = false;
            }}
          >
            <span className="visually-hidden" aria-live="polite">
              {copy.pixelPosition.replace("{x}", String(cursor.x + 1)).replace("{y}", String(cursor.y + 1))}
            </span>
            {selectionBox && (
              <span
                className="pixel-selection"
                aria-hidden="true"
                style={{
                  left: `${(selectionBox.x / GRID_SIZE) * 100}%`,
                  top: `${(selectionBox.y / GRID_SIZE) * 100}%`,
                  width: `${(selectionBox.width / GRID_SIZE) * 100}%`,
                  height: `${(selectionBox.height / GRID_SIZE) * 100}%`,
                }}
              />
            )}
            {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, index) => {
              const x = index % GRID_SIZE;
              const y = Math.floor(index / GRID_SIZE);
              const fill = cssColorAt(pixels, index);
              return (
                <div
                  key={index}
                  className="pixel-cell"
                  data-cursor={x === cursor.x && y === cursor.y ? true : undefined}
                  data-x={x}
                  data-y={y}
                  data-color={fill ?? ""}
                  style={fill ? { background: fill } : undefined}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    setCursor({ x, y });
                    strokeActive.current = true;
                    paintAt(x, y, true);
                  }}
                  onPointerEnter={() => {
                    if (tool === "select") {
                      dragTo(x, y);
                    } else if (strokeActive.current && (tool === "brush" || tool === "eraser")) {
                      paintAt(x, y, false);
                    }
                  }}
                />
              );
            })}
          </div>

          {placed.length > 0 && (
            <ul className="pixel-placed" aria-label={copy.pixelPlacedLabel}>
              {placed.map((item) => (
                <li key={item.instanceId} className={item.instanceId === selectedId ? "is-selected" : undefined}>
                  <button
                    type="button"
                    className="pixel-placed__pick"
                    aria-pressed={item.instanceId === selectedId}
                    onClick={() => {
                      update(selectInstance(state, item.instanceId), { newStep: false });
                      setTool("select");
                    }}
                    disabled={disabled}
                  >
                    <img src={item.spriteUrl} alt="" width={20} height={20} />
                    <span>{label(item)}</span>
                  </button>
                  <GamePixelTooltip title={copy.pixelRemoveInstance.replace("{name}", label(item))}>
                    <button
                      type="button"
                      className="pixel-placed__remove"
                      aria-label={copy.pixelRemoveInstance.replace("{name}", label(item))}
                      onClick={() => update(removeInstance(state, item.instanceId), { newStep: true })}
                      disabled={disabled}
                    >
                      ×
                    </button>
                  </GamePixelTooltip>
                </li>
              ))}
            </ul>
          )}

          <div className="pixel-palette" role="group" aria-label={copy.pixelPaletteLabel}>
            {palette.map((swatch) => (
              <GamePixelTooltip key={swatch} title={swatch}>
                <button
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
              </GamePixelTooltip>
            ))}
            <GamePixelTooltip title={copy.pixelCustomColor} lines={[color]}>
              <input
                type="color"
                className="pixel-custom-color"
                aria-label={copy.pixelCustomColor}
                value={color.toLowerCase()}
                onChange={(event) => setColor(event.target.value.toUpperCase())}
                disabled={disabled}
              />
            </GamePixelTooltip>
          </div>

          {spriteError && (
            <p className="error" role="alert">
              {copy.pixelImageFailed}
            </p>
          )}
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
    </section>
  );
}

type ToolButtonProps = {
  icon: ToolIconName;
  label: string;
  hint: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
};

/** One square SVG tool with a game-style tooltip; `pressed` marks toggles and the active tool. */
function ToolButton({ icon, label, hint, pressed, disabled, onClick }: ToolButtonProps) {
  return (
    <GamePixelTooltip title={label} lines={[hint]}>
      <button
        type="button"
        className={`pixel-tool${pressed ? " is-active" : ""}`}
        aria-label={label}
        aria-pressed={pressed}
        onClick={onClick}
        disabled={disabled}
      >
        <ToolIcon name={icon} />
      </button>
    </GamePixelTooltip>
  );
}
