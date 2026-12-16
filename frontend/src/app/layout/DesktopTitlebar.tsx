import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { apiClient } from "../../api/client";
import appIconUrl from "../../assets/brand/app-icon.png";
import { useCopy, useLocale, useSetLocale } from "../../i18n/locale";
import { useDesktopShell, type DesktopShellApi } from "../desktop/desktopShell";

/**
 * The in-app title bar (Tech Pack T5A): brand, the five pill tabs, the two
 * provider channel dots, the language switch and — only inside the frameless
 * desktop window — minimize / maximize / close. Blank spacers carry the
 * `pywebview-drag-region` class so the window drags (and double-click
 * maximizes) from empty space while every button stays clickable.
 */
export function DesktopTitlebar() {
  const copy = useCopy();
  const shell = useDesktopShell();

  async function onToggleMaximize() {
    await shell?.toggle_maximize();
  }

  return (
    <header className="app-titlebar">
      <Link className="app-brand" to="/" aria-label={copy.productName}>
        <img className="brand-mark" src={appIconUrl} alt="" width={30} height={30} />
        <span>{copy.productName}</span>
      </Link>
      <div
        className="titlebar-drag pywebview-drag-region"
        aria-hidden="true"
        onDoubleClick={() => void onToggleMaximize()}
      />
      <nav className="app-nav-links" aria-label={copy.primaryNavigation}>
        <NavLink to="/" end>
          {copy.home}
        </NavLink>
        <NavLink to="/create">{copy.create}</NavLink>
        <NavLink to="/cookbook">{copy.cookbook}</NavLink>
        <NavLink to="/menus">{copy.menuStudioNav}</NavLink>
        <NavLink to="/settings">{copy.settings}</NavLink>
      </nav>
      <div
        className="titlebar-drag pywebview-drag-region"
        aria-hidden="true"
        onDoubleClick={() => void onToggleMaximize()}
      />
      <div className="titlebar-tools">
        <ProviderDots />
        <LanguageSwitch />
        {shell && <WindowControls shell={shell} />}
      </div>
    </header>
  );
}

function ProviderDots() {
  const copy = useCopy();
  const settings = useQuery({
    queryKey: ["provider-settings-status"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings/provider");
      if (error || !data) throw new Error("provider settings unavailable");
      return data;
    },
    staleTime: 30_000,
    retry: false,
  });
  const chat = settings.data?.chatApiKeyConfigured === true;
  const image = settings.data?.imageApiKeyConfigured === true;
  const state = (ready: boolean) => (ready ? copy.providerConfigured : copy.providerNotConfigured);
  const chatLabel = copy.providerChatDot.replace("{state}", state(chat));
  const imageLabel = copy.providerImageDot.replace("{state}", state(image));
  return (
    <Link className="provider-dots" to="/settings" aria-label={copy.providerDotsLabel.replace("{chat}", chatLabel).replace("{image}", imageLabel)}>
      <span className={`provider-dot${chat ? " is-ready" : ""}`} aria-hidden="true" />
      <span className={`provider-dot${image ? " is-ready" : ""}`} aria-hidden="true" />
      <span className="provider-dots__text" aria-hidden="true">
        {copy.providerDotsShort}
      </span>
    </Link>
  );
}

function LanguageSwitch() {
  const copy = useCopy();
  const locale = useLocale();
  const setLocale = useSetLocale();
  const next = locale === "zh-CN" ? "en-US" : "zh-CN";
  return (
    <button
      type="button"
      className="titlebar-chip"
      aria-label={copy.languageSwitchLabel}
      onClick={() => setLocale(next)}
    >
      {copy.languageSwitchShort}
    </button>
  );
}

function WindowControls({ shell }: { shell: DesktopShellApi }) {
  const copy = useCopy();
  const [maximized, setMaximized] = useState(false);

  async function onToggle() {
    setMaximized(await shell.toggle_maximize());
  }

  return (
    <div className="window-controls" role="group" aria-label={copy.windowControlsLabel}>
      <button type="button" className="window-control" aria-label={copy.windowMinimize} onClick={() => void shell.minimize()}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 6.5h8" />
        </svg>
      </button>
      <button
        type="button"
        className="window-control"
        aria-label={maximized ? copy.windowRestore : copy.windowMaximize}
        onClick={() => void onToggle()}
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          {maximized ? <path d="M3.5 4.5h5v5h-5zM5 4.5V3h4.5v4.5H8.5" /> : <path d="M2.5 2.5h7v7h-7z" />}
        </svg>
      </button>
      <button
        type="button"
        className="window-control window-control--close"
        aria-label={copy.windowClose}
        onClick={() => void shell.close()}
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 3l6 6M9 3l-6 6" />
        </svg>
      </button>
    </div>
  );
}
