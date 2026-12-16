import { useEffect, useState } from "react";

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
  start_resize?: (edge: ResizeEdge) => Promise<boolean>;
};

type PywebviewWindow = Window & { pywebview?: { api?: Partial<DesktopShellApi> } };

/** The desktop shell API, or null in a normal browser (or before pywebview is ready). */
export function readDesktopShellApi(): DesktopShellApi | null {
  const api = (window as PywebviewWindow).pywebview?.api;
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

/** Follows pywebview's late injection: the bridge arrives with a `pywebviewready` event. */
export function useDesktopShell(): DesktopShellApi | null {
  const [api, setApi] = useState<DesktopShellApi | null>(readDesktopShellApi);
  useEffect(() => {
    const onReady = () => setApi(readDesktopShellApi());
    window.addEventListener("pywebviewready", onReady);
    onReady();
    return () => window.removeEventListener("pywebviewready", onReady);
  }, []);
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
