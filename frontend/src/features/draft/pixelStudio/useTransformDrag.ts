import { useEffect, useState, type Dispatch, type PointerEvent as ReactPointerEvent, type SetStateAction } from "react";
import {
  GRID_SIZE,
  clampScale,
  commit,
  hitTestInstance,
  instanceBounds,
  normalizeRotation,
  selectInstance,
  snapRotation,
  transformVisibleInstance,
  type History,
  type SpriteInstance,
  type StudioState,
} from "./pixelGrid";

type Mode = "move" | "scale" | "rotate";
type Drag = {
  mode: Mode;
  pointerId: number;
  source: StudioState;
  item: SpriteInstance;
  tapId: string | null;
  cellSize: number;
  startX: number;
  startY: number;
  cx: number;
  cy: number;
};

function sample(drag: Drag, event: PointerEvent) {
  const { item, startX, startY, cx, cy, cellSize } = drag;
  if (drag.mode === "move") {
    return {
      offsetX: item.offsetX + Math.round((event.clientX - startX) / cellSize),
      offsetY: item.offsetY + Math.round((event.clientY - startY) / cellSize),
    };
  }
  const dx = event.clientX - cx;
  const dy = event.clientY - cy;
  if (drag.mode === "scale") {
    const distance = Math.max(1, Math.hypot(startX - cx, startY - cy));
    return { scale: clampScale((item.scale ?? 1) * Math.hypot(dx, dy) / distance) };
  }
  const radians = Math.atan2(dy, dx) - Math.atan2(startY - cy, startX - cx);
  const angle = (item.rotationDeg ?? 0) + radians * 180 / Math.PI;
  return { rotationDeg: event.altKey ? normalizeRotation(angle) : snapRotation(angle) };
}

/** Resample from the drag origin, keeping intermediate frames out of undo history. */
export function useTransformDrag(
  state: StudioState,
  setHistory: Dispatch<SetStateAction<History>>,
  disabled: boolean,
) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [preview, setPreview] = useState<StudioState | null>(null);

  function startDrag(event: ReactPointerEvent, mode: Mode, item: SpriteInstance) {
    event.preventDefault();
    event.stopPropagation();
    if (drag || disabled || event.button !== 0) return;
    const canvas = event.currentTarget.closest<HTMLElement>(".pixel-canvas");
    const bounds = instanceBounds(item);
    if (!canvas || !bounds) return;
    const source = state.selectedInstanceId === item.instanceId ? state : selectInstance(state, item.instanceId);
    if (source !== state) setHistory((history) => ({ ...history, present: source }));
    const rect = canvas.getBoundingClientRect();
    const cellSize = (rect.width - 2 * canvas.clientLeft) / GRID_SIZE;
    if (cellSize <= 0) return;
    const left = rect.left + canvas.clientLeft;
    const top = rect.top + canvas.clientTop;
    // Tapping the box picks the visible layer. Dragging always moves the
    // selected layer, including when it was chosen underneath another part.
    const tapId = mode === "move" && source === state
      ? hitTestInstance(state, Math.floor((event.clientX - left) / cellSize), Math.floor((event.clientY - top) / cellSize))
      : item.instanceId;
    // The canvas survives even when the handle moves away from the pointer.
    canvas.setPointerCapture?.(event.pointerId);
    canvas.focus({ preventScroll: true });
    setDrag({
      mode, pointerId: event.pointerId, source, item, tapId,
      cellSize, startX: event.clientX, startY: event.clientY,
      cx: left + (bounds.x + bounds.width / 2) * cellSize,
      cy: top + (bounds.y + bounds.height / 2) * cellSize,
    });
  }

  useEffect(() => {
    if (!drag) return;
    function cancel() {
      setPreview(null);
      setDrag(null);
    }
    if (disabled || state !== drag.source) {
      cancel();
      return;
    }
    const current = drag;
    let latest = current.source;
    let moved = false;
    function move(event: PointerEvent) {
      if (event.pointerId !== current.pointerId) return;
      const next = transformVisibleInstance(current.source, current.item.instanceId, sample(current, event));
      if (next === latest) return;
      moved = true;
      if (!next) return;
      latest = next;
      setPreview(next);
    }
    function end(event: PointerEvent) {
      if (event.pointerId !== current.pointerId) return;
      if (event.type === "pointerup") {
        setHistory((history) => {
          if (history.present !== current.source) return history;
          if (latest !== current.source) return commit(history, latest);
          if (moved || current.tapId === current.item.instanceId) return history;
          return { ...history, present: selectInstance(current.source, current.tapId) };
        });
      }
      cancel();
    }
    function key(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      cancel();
      setHistory((history) => ({ ...history, present: selectInstance(history.present, null) }));
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key);
    };
  }, [drag, state, disabled, setHistory]);

  return { startDrag, mode: drag?.mode, state: preview ?? state };
}
