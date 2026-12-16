/**
 * Crisp 16×16 line icons for the pixel studio toolbar (Tech Pack T5A). Drawn
 * on a whole-pixel grid with square caps so they stay sharp at 1×.
 */
export type ToolIconName =
  | "select"
  | "brush"
  | "eraser"
  | "fill"
  | "eyedropper"
  | "mirror"
  | "undo"
  | "redo"
  | "clearPaint"
  | "clearAll";

const PATHS: Record<ToolIconName, string> = {
  // Arrow cursor with a move cross-hair.
  select: "M3 2v10l3-3 2 5 2-1-2-5h4z",
  // Brush: handle plus a round tip.
  brush: "M13 2l-6 6M8 8l-3 1-2 4 4-2 1-3",
  // Eraser block.
  eraser: "M9 3l4 4-6 6H4l-2-2zM6 6l4 4M7 13h7",
  // Paint bucket with a drip.
  fill: "M3 8l5-5 5 5-5 5zM3 8h10M14 10v3",
  // Pipette.
  eyedropper: "M12 2l2 2-2 2-1-1-6 6H3v-2l6-6-1-1z",
  // Mirror: two halves around a dashed axis.
  mirror: "M8 2v2M8 6v2M8 10v2M8 14v0M6 4L2 8l4 4zM10 4l4 4-4 4z",
  undo: "M6 4L3 7l3 3M3 7h7a3 3 0 010 6H8",
  redo: "M10 4l3 3-3 3M13 7H6a3 3 0 000 6h2",
  // Broom: clear painted pixels only.
  clearPaint: "M11 2L7 7M4 7h6l2 7H2zM5 10v4M8 10v4",
  // Bin: clear everything.
  clearAll: "M3 4h10M6 4V2h4v2M4 4l1 10h6l1-10M7 7v4M9 7v4",
};

export function ToolIcon({ name }: { name: ToolIconName }) {
  return (
    <svg className="tool-icon" viewBox="0 0 16 16" width={16} height={16} aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
