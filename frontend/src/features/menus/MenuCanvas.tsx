import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { assetUrl } from "../../api/client";
import { useCopy } from "../../i18n/locale";
import { itemBlurb, itemPrice, itemTitle, type MenuDraft, type MenuTemplateView } from "./menuDraft";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  MENU_FONT_STACK,
  cardLayout,
  cardTypography,
  effectiveMode,
  imageAssetId,
  layoutBlocks,
  pixelIconRect,
  toFreeform,
  type FreeformBox,
  type Rect,
} from "./menuLayout";

type MenuCanvasProps = {
  draft: MenuDraft;
  template: MenuTemplateView;
  selectedBlockId: string | null;
  onSelect: (blockId: string) => void;
  /** FREEFORM only: a card was dragged or resized (normalized to the body rect). */
  onMoveBlock: (blockId: string, box: Required<{ [K in keyof FreeformBox]: number }>) => void;
};

const FALLBACK_SCALE = 0.42;

function px(rect: Rect): CSSProperties {
  return { left: rect.x, top: rect.y, width: rect.width, height: rect.height };
}

type Gesture = {
  blockId: string;
  kind: "move" | "resize";
  startX: number;
  startY: number;
  rect: Rect;
};

/**
 * WYSIWYG menu paper. Everything is laid out at the native 1200×1600 size and
 * scaled down with a CSS transform, so on-screen positions match the exported
 * poster exactly.
 */
export function MenuCanvas({ draft, template, selectedBlockId, onSelect, onMoveBlock }: MenuCanvasProps) {
  const copy = useCopy();
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(FALLBACK_SCALE);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [preview, setPreview] = useState<{ blockId: string; rect: Rect } | null>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width > 0) {
        setScale(width / CANVAS_WIDTH);
      }
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const body = template.bodySafeRect;
  const rects = layoutBlocks(draft.layoutPreset, draft.items, body);
  const freeform = draft.layoutPreset === "FREEFORM";

  useEffect(() => {
    if (!gesture) {
      return;
    }
    const active = gesture;
    function rectFor(event: PointerEvent): Rect {
      const dx = (event.clientX - active.startX) / scale;
      const dy = (event.clientY - active.startY) / scale;
      const start = active.rect;
      if (active.kind === "move") {
        return {
          ...start,
          x: Math.min(Math.max(body.x, start.x + dx), body.x + body.width - start.width),
          y: Math.min(Math.max(body.y, start.y + dy), body.y + body.height - start.height),
        };
      }
      return {
        ...start,
        width: Math.min(Math.max(body.width * 0.12, start.width + dx), body.x + body.width - start.x),
        height: Math.min(Math.max(body.height * 0.12, start.height + dy), body.y + body.height - start.y),
      };
    }
    function onMove(event: PointerEvent) {
      setPreview({ blockId: active.blockId, rect: rectFor(event) });
    }
    function onUp(event: PointerEvent) {
      onMoveBlock(active.blockId, toFreeform(rectFor(event), body));
      setGesture(null);
      setPreview(null);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [gesture, scale, body, onMoveBlock]);

  function startGesture(event: ReactPointerEvent, blockId: string, rect: Rect, kind: Gesture["kind"]) {
    onSelect(blockId);
    if (!freeform || event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setGesture({ blockId, kind, startX: event.clientX, startY: event.clientY, rect });
  }

  const header = template.headerSafeRect;
  const titleSize = Math.min(56, Math.round(header.height * (draft.subtitle ? 0.5 : 0.7)));

  return (
    <div
      className="menu-canvas-frame"
      ref={frameRef}
      style={{ aspectRatio: `${CANVAS_WIDTH} / ${CANVAS_HEIGHT}` }}
    >
      <div
        className="menu-canvas"
        role="region"
        aria-label={copy.menuCanvasLabel}
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          transform: `scale(${scale})`,
          backgroundImage: `url(${template.paperUrl})`,
          fontFamily: MENU_FONT_STACK,
          color: template.primaryTextColor,
        }}
      >
        <div className="menu-canvas__header" style={px(header)}>
          <div className="menu-canvas__title" style={{ fontSize: titleSize }}>
            {draft.title}
          </div>
          {draft.subtitle && (
            <div
              className="menu-canvas__subtitle"
              style={{ fontSize: Math.round(titleSize * 0.5), color: template.secondaryTextColor }}
            >
              {draft.subtitle}
            </div>
          )}
        </div>

        {draft.items.length === 0 && (
          <div className="menu-canvas__empty" style={px(body)}>
            {copy.menuCanvasEmpty}
          </div>
        )}

        {draft.items.map((item, index) => {
          const rect = preview?.blockId === item.blockId ? preview.rect : rects[index];
          const layout = cardLayout(rect);
          const type = cardTypography(layout);
          const mode = effectiveMode(item.displayMode, item.dish);
          const url = assetUrl(imageAssetId(mode, item.dish));
          const iconRect = pixelIconRect(layout.image);
          const relative = (inner: Rect): CSSProperties => ({
            left: inner.x - rect.x,
            top: inner.y - rect.y,
            width: inner.width,
            height: inner.height,
          });
          const selected = item.blockId === selectedBlockId;
          return (
            <div
              key={item.blockId}
              className={`menu-card${selected ? " is-selected" : ""}${freeform ? " is-freeform" : ""}${
                item.dish ? "" : " is-missing"
              }`}
              data-block-id={item.blockId}
              style={{
                ...px(rect),
                backgroundColor: template.cardBackgroundColor,
                borderColor: template.secondaryTextColor,
              }}
              onPointerDown={(event) => startGesture(event, item.blockId, rect, "move")}
            >
              <div className={`menu-card__image is-${(mode ?? "none").toLowerCase()}`} style={relative(layout.image)}>
                {url && mode === "PIXEL_ICON" && (
                  <img
                    src={url}
                    alt=""
                    draggable={false}
                    style={{
                      position: "absolute",
                      left: iconRect.x - layout.image.x,
                      top: iconRect.y - layout.image.y,
                      width: iconRect.width,
                      height: iconRect.height,
                    }}
                  />
                )}
                {url && mode !== "PIXEL_ICON" && <img src={url} alt="" draggable={false} />}
              </div>
              <div className="menu-card__title" style={{ ...relative(layout.title), fontSize: type.titleSize }}>
                {itemTitle(item) || copy.menuDishMissing}
              </div>
              <div
                className={`menu-card__price${layout.horizontal ? "" : " is-right"}`}
                style={{ ...relative(layout.price), fontSize: type.priceSize }}
              >
                {itemPrice(item)}
              </div>
              <div
                className="menu-card__blurb"
                style={{
                  ...relative(layout.blurb),
                  fontSize: type.blurbSize,
                  color: template.secondaryTextColor,
                  WebkitLineClamp: type.blurbLines,
                }}
              >
                {itemBlurb(item)}
              </div>
              {freeform && selected && (
                <span
                  className="menu-card__resize"
                  aria-hidden="true"
                  onPointerDown={(event) => startGesture(event, item.blockId, rect, "resize")}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
