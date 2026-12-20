import type { PointerEvent } from "react";
import { RESIZE_EDGES, useDesktopShell, useWindowMaximized, type ResizeEdge } from "./desktopShell";

/**
 * Eight transparent strips along the frameless window's edges (Tech Pack T6A).
 * Pressing one hands the drag to Windows' native resize loop through
 * `start_resize`, so the window needs no padded frame. Rendered only inside
 * the desktop shell and never while the window is maximized.
 */
export function WindowResizeEdges() {
  const shell = useDesktopShell();
  const [maximized] = useWindowMaximized(shell);
  const startResize = shell?.start_resize;
  if (!shell || typeof startResize !== "function" || maximized) return null;

  function onPointerDown(edge: ResizeEdge, event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    void startResize?.call(shell, edge);
  }

  return (
    <div className="window-resize-edges" aria-hidden="true">
      {RESIZE_EDGES.map((edge) => (
        <div
          key={edge}
          className={`window-resize-edge window-resize-edge--${edge}`}
          data-edge={edge}
          onPointerDown={(event) => onPointerDown(edge, event)}
        />
      ))}
    </div>
  );
}
