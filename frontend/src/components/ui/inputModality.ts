/**
 * Remembers whether the user's last interaction was the keyboard or a pointer
 * (Tech Pack T7C). Hover cards use it to open on keyboard focus only: a focus
 * moved by a script (a modal's initial focus) or by a mouse click never pops
 * a tooltip on its own.
 */
type Modality = "keyboard" | "pointer" | null;

let lastModality: Modality = null;
let installed = false;

function onKeyDown(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  lastModality = "keyboard";
}

function onPointer() {
  lastModality = "pointer";
}

export function installInputModalityTracker(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("pointerdown", onPointer, true);
  document.addEventListener("mousedown", onPointer, true);
  document.addEventListener("touchstart", onPointer, { capture: true, passive: true });
}

/** True only when the focus that just happened was driven by the keyboard. */
export function focusCameFromKeyboard(): boolean {
  return lastModality === "keyboard";
}

/** Test helper: forget the last interaction. */
export function resetInputModality(): void {
  lastModality = null;
}
