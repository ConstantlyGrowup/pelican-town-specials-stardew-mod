import { useEffect, useState } from "react";

/** The window controls the desktop launcher exposes as `window.pywebview.api` (Tech Pack T5A). */
export type DesktopShellApi = {
  minimize: () => Promise<void>;
  toggle_maximize: () => Promise<boolean>;
  close: () => Promise<void>;
  is_maximized: () => Promise<boolean>;
  get_shell_info: () => Promise<{ shell: string; frameless: boolean; platform: string }>;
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
