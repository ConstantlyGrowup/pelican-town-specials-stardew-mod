import { GamePixelTooltip } from "../../components/ui/GamePixelTooltip";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { assetUrl } from "../../api/client";
import { useCopy } from "../../i18n/locale";
import { itemBlurb, itemPrice, itemTitle, itemsOnPage, menuAuthor, type MenuDraft, type MenuTemplateView } from "./menuDraft";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  MENU_FONT_STACK,
  SIGNATURE_FONT_SIZE,
  SIGNATURE_PADDING,
  cardLayout,
  cardTypography,
  classicRowLayout,
  effectiveMode,
  headerTypography,
  imageAssetId,
  layoutBlocks,
  pixelIconRect,
  signatureRect,
  toFreeform,
  type FreeformBox,
  type Rect,
} from "./menuLayout";

/** Where a dragged card would land: on another card, or at the end of a page. */
export type DropTarget = { blockId: string | null; pageIndex: number };

type MenuCanvasProps = {
  draft: MenuDraft;
  template: MenuTemplateView;
  pageIndex: number;
  /** The page new dishes are added to; highlighted when several pages show. */
  active?: boolean;
  selectedBlockId: string | null;
  dropTarget: DropTarget | null;
  onSelect: (blockId: string) => void;
  onActivate?: () => void;
  onRemove: (blockId: string) => void;
  /** FREEFORM only: a card was dragged or resized (normalized to the body rect). */
  onMoveBlock: (blockId: string, box: Required<{ [K in keyof FreeformBox]: number }>) => void;
  onDragOver: (target: DropTarget | null) => void;
  onDrop: (blockId: string, target: DropTarget) => void;
};

const FALLBACK_SCALE = 0.42;
const DRAG_THRESHOLD = 5;

function px(rect: Rect): CSSProperties {
  return { left: rect.x, top: rect.y, width: rect.width, height: rect.height };
}

type Gesture = {
  blockId: string;
  kind: "move" | "resize" | "reorder";
  startX: number;
  startY: number;
  rect: Rect;
  dragging: boolean;
};

/** Find the card or page under the pointer, across every rendered page. */
export function dropTargetAt(clientX: number, clientY: number, draggedId: string): DropTarget | null {
  const stack = typeof document.elementsFromPoint === "function" ? document.elementsFromPoint(clientX, clientY) : [];
  for (const element of stack) {
    const card = element.closest<HTMLElement>("[data-block-id]");
    if (card && card.dataset.blockId !== draggedId) {
      return { blockId: card.dataset.blockId ?? null, pageIndex: Number(card.dataset.pageIndex ?? 0) };
    }
    const page = element.closest<HTMLElement>("[data-menu-page]");
    if (page) {
      return { blockId: null, pageIndex: Number(page.dataset.menuPage ?? 0) };
    }
  }
  return null;
}

/**
 * WYSIWYG menu paper for one page. Everything is laid out at the native
 * 1200×1600 size and scaled down with a CSS transform, so on-screen positions
 * match the exported poster exactly.
 */
export function MenuCanvas({
  draft,
  template,
  pageIndex,
  active = false,
  selectedBlockId,
  dropTarget,
  onSelect,
  onActivate,
  onRemove,
  onMoveBlock,
  onDragOver,
  onDrop,
}: MenuCanvasProps) {
  const copy = useCopy();
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(FALLBACK_SCALE);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [preview, setPreview] = useState<{ blockId: string; rect: Rect } | null>(null);

  // Right size from the first frame: turning a page mounts new canvases.
  useLayoutEffect(() => {
    const width = frameRef.current?.clientWidth ?? 0;
    if (width > 0) setScale(width / CANVAS_WIDTH);
  }, []);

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
  const items = itemsOnPage(draft, pageIndex);
  const rects = layoutBlocks(draft.layoutPreset, items, body);
  const freeform = draft.layoutPreset === "FREEFORM";
  const classic = draft.layoutPreset === "CLASSIC_LIST";

  useEffect(() => {
    if (!gesture) {
      return;
    }
    const current = gesture;
    function rectFor(event: PointerEvent): Rect {
      const dx = (event.clientX - current.startX) / scale;
      const dy = (event.clientY - current.startY) / scale;
      const start = current.rect;
      if (current.kind === "move") {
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
    function moved(event: PointerEvent): boolean {
      return Math.hypot(event.clientX - current.startX, event.clientY - current.startY) >= DRAG_THRESHOLD;
    }
    function onMove(event: PointerEvent) {
      if (current.kind === "reorder") {
        if (!current.dragging && !moved(event)) return;
        current.dragging = true;
        onDragOver(dropTargetAt(event.clientX, event.clientY, current.blockId));
        return;
      }
      setPreview({ blockId: current.blockId, rect: rectFor(event) });
    }
    function onUp(event: PointerEvent) {
      if (current.kind === "reorder") {
        if (current.dragging || moved(event)) {
          const target = dropTargetAt(event.clientX, event.clientY, current.blockId);
          if (target) onDrop(current.blockId, target);
        }
        onDragOver(null);
      } else if (moved(event)) {
        onMoveBlock(current.blockId, toFreeform(rectFor(event), body));
      }
      setGesture(null);
      setPreview(null);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [gesture, scale, body, onMoveBlock, onDragOver, onDrop]);

  function startGesture(event: ReactPointerEvent, blockId: string, rect: Rect, kind: Gesture["kind"]) {
    onSelect(blockId);
    onActivate?.();
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setGesture({ blockId, kind, startX: event.clientX, startY: event.clientY, rect, dragging: false });
  }

  const header = template.headerSafeRect;
  const { titleSize, subtitleSize } = headerTypography(header, Boolean(draft.subtitle));
  const pageDropping = dropTarget?.blockId === null && dropTarget.pageIndex === pageIndex;

  return (
    <div
      className={`menu-canvas-frame${active ? " is-active-page" : ""}${pageDropping ? " is-drop-target" : ""}`}
      ref={frameRef}
      data-menu-page={pageIndex}
      style={{ aspectRatio: `${CANVAS_WIDTH} / ${CANVAS_HEIGHT}` }}
      onPointerDown={() => onActivate?.()}
    >
      <div
        className="menu-canvas"
        role="region"
        aria-label={copy.menuCanvasPageLabel.replace("{page}", String(pageIndex + 1))}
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
              style={{ fontSize: subtitleSize, color: template.secondaryTextColor }}
            >
              {draft.subtitle}
            </div>
          )}
        </div>

        <div className="menu-canvas__signature" style={px(signatureRect(body))}>
          <span
            style={{
              padding: `0 ${SIGNATURE_PADDING}px`,
              color: template.secondaryTextColor,
              backgroundColor: template.cardBackgroundColor,
              fontSize: SIGNATURE_FONT_SIZE,
            }}
          >
            {`— ${menuAuthor(draft)} —`}
          </span>
        </div>

        {items.length === 0 && (
          <div className="menu-canvas__empty" style={px(body)}>
            {copy.menuCanvasEmpty}
          </div>
        )}

        {items.map((item, index) => {
          const rect = preview?.blockId === item.blockId ? preview.rect : rects[index];
          const selected = item.blockId === selectedBlockId;
          const dropping = dropTarget?.blockId === item.blockId;
          const relative = (inner: Rect): CSSProperties => ({
            left: inner.x - rect.x,
            top: inner.y - rect.y,
            width: inner.width,
            height: inner.height,
          });
          const title = itemTitle(item) || copy.menuDishMissing;
          const titleButton = (className: string, style: CSSProperties) => (
            <button
              className={className}
              style={style}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                onSelect(item.blockId);
                onActivate?.();
              }}
            >
              {title}
            </button>
          );
          const remove = (
            <GamePixelTooltip title={copy.menuRemoveDish.replace("{name}", title)}>
              <button
                type="button"
                className="menu-card__remove"
                aria-label={copy.menuRemoveDish.replace("{name}", title)}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onRemove(item.blockId);
                }}
              >
                ×
              </button>
            </GamePixelTooltip>
          );
          const className = `menu-card${classic ? " is-classic" : ""}${selected ? " is-selected" : ""}${
            freeform ? " is-freeform" : ""
          }${dropping ? " is-drop-target" : ""}${item.dish ? "" : " is-missing"}`;

          if (classic) {
            const row = classicRowLayout(rect);
            return (
              <div
                key={item.blockId}
                className={className}
                data-block-id={item.blockId}
                data-page-index={pageIndex}
                style={px(rect)}
                onPointerDown={(event) => startGesture(event, item.blockId, rect, "reorder")}
              >
                {titleButton("menu-row__title", { ...relative(row.title), fontSize: row.fontSize })}
                <div
                  className="menu-row__leader"
                  style={{ ...relative(row.leader), borderColor: template.secondaryTextColor }}
                  aria-hidden="true"
                />
                <div className="menu-row__price" style={{ ...relative(row.price), fontSize: row.fontSize }}>
                  {itemPrice(item)}
                </div>
                {remove}
              </div>
            );
          }

          const mode = effectiveMode(item.displayMode, item.dish);
          const withImage = mode !== null && mode !== "NONE";
          const layout = cardLayout(rect, withImage, title);
          const type = cardTypography(layout, item.hideBlurb ? "" : itemBlurb(item));
          const url = assetUrl(imageAssetId(mode, item.dish));
          const iconRect = pixelIconRect(layout.image);
          return (
            <div
              key={item.blockId}
              className={className}
              data-block-id={item.blockId}
              data-page-index={pageIndex}
              style={{
                ...px(rect),
                backgroundColor: template.cardBackgroundColor,
                borderColor: template.secondaryTextColor,
              }}
              onPointerDown={(event) => startGesture(event, item.blockId, rect, freeform ? "move" : "reorder")}
            >
              {withImage && (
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
              )}
              {titleButton("menu-card__title", { ...relative(layout.title), fontSize: type.titleSize })}
              <div
                className={`menu-card__price${layout.horizontal && withImage ? "" : " is-right"}`}
                style={{ ...relative(layout.price), fontSize: type.priceSize }}
              >
                {itemPrice(item)}
              </div>
              {!item.hideBlurb && (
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
              )}
              {remove}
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
