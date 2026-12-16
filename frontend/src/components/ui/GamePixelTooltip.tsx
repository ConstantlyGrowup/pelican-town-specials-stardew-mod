import {
  cloneElement,
  isValidElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type GamePixelTooltipProps = {
  /** Headline in the pixel font (the part's name). */
  title: string;
  /** Extra lines: layer, category or how to unlock. */
  lines?: ReactNode[];
  /** Exactly one focusable element (usually a button). */
  children: ReactElement<{ "aria-describedby"?: string }>;
};

type Position = { left: number; top: number; below: boolean };

/**
 * Stardew-style wooden parchment hover card (Tech Pack T5A). It replaces the
 * browser's grey `title` box: it opens with no delay on hover or keyboard
 * focus, is linked to the trigger with `aria-describedby`, and renders in a
 * portal so scrolling panels never clip it.
 */
export function GamePixelTooltip({ title, lines = [], children }: GamePixelTooltipProps) {
  const id = useId();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const anchor = anchorRef.current?.getBoundingClientRect();
    const tip = tipRef.current?.getBoundingClientRect();
    if (!anchor) {
      return;
    }
    const tipWidth = tip?.width ?? 0;
    const tipHeight = tip?.height ?? 0;
    const left = Math.min(
      Math.max(8, anchor.left + anchor.width / 2 - tipWidth / 2),
      Math.max(8, window.innerWidth - tipWidth - 8),
    );
    const below = anchor.top - tipHeight - 10 < 8;
    const top = below ? anchor.bottom + 10 : anchor.top - tipHeight - 10;
    setPosition({ left, top, below });
  }, [open]);

  const trigger = isValidElement(children)
    ? cloneElement(children, { "aria-describedby": open ? id : undefined })
    : children;

  return (
    <span
      ref={anchorRef}
      className="game-tooltip-anchor"
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      {trigger}
      {open &&
        createPortal(
          <span
            ref={tipRef}
            id={id}
            role="tooltip"
            className={`game-tooltip${position?.below ? " is-below" : ""}`}
            style={
              position
                ? { left: position.left, top: position.top }
                : { left: -9999, top: -9999 }
            }
          >
            <strong className="game-tooltip__title">{title}</strong>
            {lines.map((line, index) => (
              <span key={index} className="game-tooltip__line">
                {line}
              </span>
            ))}
          </span>,
          document.body,
        )}
    </span>
  );
}
