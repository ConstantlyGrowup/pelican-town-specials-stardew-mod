import { Outlet } from "react-router-dom";
import { AchievementToastHost } from "../../features/achievements/AchievementToastHost";
import { useCopy } from "../../i18n/locale";
import { WindowResizeEdges } from "../desktop/WindowResizeEdges";
import { DesktopTitlebar } from "./DesktopTitlebar";

export function AppShell() {
  const copy = useCopy();

  return (
    <div className="app-shell" data-theme="warm">
      <a className="skip-link" href="#main-content">
        {copy.skipToMainContent}
      </a>
      <DesktopTitlebar />
      <div id="main-content" className="app-main" tabIndex={-1}>
        <Outlet />
      </div>
      <AchievementToastHost />
      <WindowResizeEdges />
    </div>
  );
}
