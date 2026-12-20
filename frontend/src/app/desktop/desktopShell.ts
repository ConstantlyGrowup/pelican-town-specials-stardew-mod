import { useEffect, useState, useSyncExternalStore } from "react";

/** The eight window edges the desktop shell can resize from (Tech Pack T6A). */
export type ResizeEdge =
  | "left"
  | "right"
  | "top"
  | "bottom"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export const RESIZE_EDGES: readonly ResizeEdge[] = [
  "top",
  "bottom",
  "left",
  "right",
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

/** The window controls the desktop launcher exposes as `window.pywebview.api` (Tech Packs T5A, T6A). */
export type DesktopShellApi = {
  minimize: () => Promise<void>;
  toggle_maximize: () => Promise<boolean>;
  close: () => Promise<void>;
  is_maximized: () => Promise<boolean>;
  get_shell_info: () => Promise<{ shell: string; frameless: boolean; platform: string }>;
  pick_stardew_directory?: () => Promise<string | null>;
  start_resize?: (edge: ResizeEdge) => Promise<boolean>;
};

type PywebviewWindow = Window & { pywebview?: { api?: Partial<DesktopShellApi> } };

function bridge() {
  return (window as PywebviewWindow).pywebview?.api;
}

/** The desktop shell API, or null in a normal browser (or before pywebview is ready). */
export function readDesktopShellApi(): DesktopShellApi | null {
  const api = bridge();
  if (
    api &&
    typeof api.minimize === "function" &&
    typeof api.toggle_maximize === "function" &&
    typeof api.close === "function"
  ) {
    return api as DesktopShellApi;
  }
  return null;
}

function onBridgeReady(notify: () => void) {
  window.addEventListener("pywebviewready", notify);
  return () => window.removeEventListener("pywebviewready", notify);
}

function readStardewPicker() {
  return bridge()?.pick_stardew_directory;
}

// pywebview adds its methods to an `api` object that already exists. Each hook
// therefore watches the methods it needs: the object's identity never changes.
export function useStardewPicker() {
  return useSyncExternalStore(onBridgeReady, readStardewPicker);
}

export function useDesktopShell(): DesktopShellApi | null {
  const api = useSyncExternalStore(onBridgeReady, readDesktopShellApi);
  useEffect(() => {
    document.documentElement.classList.toggle("is-desktop-shell", api !== null);
  }, [api]);
  return api;
}

/** Whether the desktop window is maximized; re-read whenever the page is resized. */
export function useWindowMaximized(shell: DesktopShellApi | null): [boolean, (value: boolean) => void] {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!shell || typeof shell.is_maximized !== "function") return;
    let active = true;
    const refresh = () => {
      shell.is_maximized().then(
        (value) => {
          if (active) setMaximized(value === true);
        },
        () => undefined,
      );
    };
    refresh();
    window.addEventListener("resize", refresh);
    return () => {
      active = false;
      window.removeEventListener("resize", refresh);
    };
  }, [shell]);
  return [maximized, setMaximized];
}
