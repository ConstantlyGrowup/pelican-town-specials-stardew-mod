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
import { focusCameFromKeyboard, installInputModalityTracker } from "./inputModality";

// Listen from the start, so the first Tab of the session is already known.
installInputModalityTracker();

type GamePixelTooltipProps = {
  /** Headline in the pixel font (the part's name). */
  title: string;
  className?: string;
  /** Extra lines: layer, category or how to unlock. */
  lines?: ReactNode[];
  /** Exactly one focusable element (usually a button). */
  children: ReactElement<{ "aria-describedby"?: string }>;
};

type Position = { left: number; top: number; below: boolean };

/**
 * Stardew-style wooden parchment hover card (Tech Pack T5A). It replaces the
 * browser's grey `title` box: it opens with no delay on a real pointer hover
 * or a keyboard focus, is linked to the trigger with `aria-describedby`, and
 * renders in a portal so scrolling panels never clip it. A focus moved by a
 * script or a mouse click (e.g. a modal opening) never pops it (Tech Pack T7C).
 */
export function GamePixelTooltip({ title, lines = [], children, className }: GamePixelTooltipProps) {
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
    function positionTip() {
      const anchor = anchorRef.current?.getBoundingClientRect();
      const tip = tipRef.current?.getBoundingClientRect();
      if (!anchor || !tip) return;
      const below = anchor.top - tip.height - 10 < 8;
      const idealTop = below ? anchor.bottom + 10 : anchor.top - tip.height - 10;
      const idealLeft = anchor.left + (anchor.width - tip.width) / 2;
      setPosition({
        top: Math.max(8, Math.min(idealTop, window.innerHeight - tip.height - 8)),
        left: Math.max(8, Math.min(idealLeft, window.innerWidth - tip.width - 8)),
        below,
      });
    }
    positionTip();
    window.addEventListener("resize", positionTip);
    window.addEventListener("scroll", positionTip, true);
    return () => {
      window.removeEventListener("resize", positionTip);
      window.removeEventListener("scroll", positionTip, true);
    };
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
      onFocus={() => {
        if (focusCameFromKeyboard()) setOpen(true);
      }}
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
            className={`game-tooltip${className ? " " + className : ""}${position?.below ? " is-below" : ""}`}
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
