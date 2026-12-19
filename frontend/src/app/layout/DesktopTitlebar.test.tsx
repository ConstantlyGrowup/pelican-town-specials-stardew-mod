import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { catalogs, LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { AppProviders } from "../providers";
import { DesktopTitlebar } from "./DesktopTitlebar";

const copy = catalogs["zh-CN"];
// No handlers: the title bar must not poll anything (unhandled requests fail the test).
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  delete (window as Window & { pywebview?: unknown }).pywebview;
  document.documentElement.classList.remove("is-desktop-shell");
});
afterAll(() => server.close());

function renderTitlebar() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocaleProvider>
        <MemoryRouter initialEntries={["/create"]}>
          <DesktopTitlebar />
        </MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

function fakeShell() {
  return {
    minimize: vi.fn(async () => undefined),
    toggle_maximize: vi.fn(async () => true),
    close: vi.fn(async () => undefined),
    is_maximized: vi.fn(async () => false),
    get_shell_info: vi.fn(async () => ({ shell: "desktop", frameless: true, platform: "win32" })),
    start_resize: vi.fn(async () => true),
  };
}

describe("DesktopTitlebar (Tech Packs T5A, T6A)", () => {
  it("holds the brand, six tabs and the language switch, without the channel status", async () => {
    const { container } = renderTitlebar();

    const nav = screen.getByRole("navigation", { name: copy.primaryNavigation });
    const tabs = Array.from(nav.querySelectorAll("a")).map((link) => link.textContent);
    expect(tabs).toEqual(["首页", "开始创作", "收集品", "菜单工坊", "钓鱼小憩", "设置"]);
    expect(screen.getByRole("link", { name: "开始创作" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: copy.productName })).toBeVisible();
    expect(container.querySelector(".provider-dots, .provider-dot")).toBeNull();
    expect(screen.queryByText("通道")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(7);

    // Only blank spacers drag the window; every control stays clickable.
    const dragRegions = container.querySelectorAll(".pywebview-drag-region");
    expect(dragRegions.length).toBeGreaterThan(0);
    dragRegions.forEach((region) => {
      expect(region.querySelector("a, button")).toBeNull();
      expect(region).toHaveAttribute("aria-hidden", "true");
    });
    // In a normal browser there are no window buttons.
    expect(screen.queryByRole("group", { name: copy.windowControlsLabel })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: copy.languageSwitchLabel }));
    expect(await screen.findByRole("link", { name: "Home" })).toBeVisible();
  });

  it("shows the window buttons when pywebview fills its api object after the first render", () => {
    // pywebview injects `api: {}` first and adds the methods to that same object later.
    const api = {};
    (window as Window & { pywebview?: unknown }).pywebview = { api };
    renderTitlebar();
    expect(screen.queryByRole("group", { name: copy.windowControlsLabel })).toBeNull();
    act(() => {
      Object.assign(api, fakeShell());
      window.dispatchEvent(new Event("pywebviewready"));
    });
    expect(screen.getByRole("group", { name: copy.windowControlsLabel })).toBeVisible();
  });

  it("shows ─ □ × inside the desktop shell and drives the native window", async () => {
    const shell = fakeShell();
    const { container } = renderTitlebar();
    act(() => {
      (window as Window & { pywebview?: unknown }).pywebview = { api: shell };
      window.dispatchEvent(new Event("pywebviewready"));
    });

    const controls = await screen.findByRole("group", { name: copy.windowControlsLabel });
    expect(controls).toBeVisible();
    expect(controls.querySelectorAll("button")).toHaveLength(3);
    expect(container.querySelector(".provider-dots")).toBeNull();
    expect(document.documentElement).toHaveClass("is-desktop-shell");

    fireEvent.click(screen.getByRole("button", { name: copy.windowMinimize }));
    expect(shell.minimize).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: copy.windowMaximize }));
    expect(await screen.findByRole("button", { name: copy.windowRestore })).toBeVisible();
    fireEvent.doubleClick(container.querySelector(".pywebview-drag-region") as Element);
    await waitFor(() => expect(shell.toggle_maximize).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: copy.windowClose }));
    expect(shell.close).toHaveBeenCalledTimes(1);
  });
});

describe("AppProviders boot gate", () => {
  it("shows the parchment loading screen until the session bootstrap settles", async () => {
    let finish: () => void = () => undefined;
    const boot = new Promise<void>((resolve) => {
      finish = resolve;
    });
    render(
      <AppProviders boot={boot}>
        <p>app ready</p>
      </AppProviders>,
    );

    expect(screen.getByRole("status")).toHaveTextContent(copy.appLoadingMessage);
    expect(screen.queryByText("app ready")).toBeNull();
    await act(async () => {
      finish();
      await boot;
    });
    expect(await screen.findByText("app ready")).toBeVisible();
  });

  it("still opens the app when the bootstrap fails", async () => {
    const boot = Promise.reject(new Error("offline"));
    boot.catch(() => undefined);
    render(
      <AppProviders boot={boot}>
        <p>app ready</p>
      </AppProviders>,
    );
    expect(await screen.findByText("app ready")).toBeVisible();
  });
});


it("opens the illustrated guide beside the language control and returns focus", () => {
  renderTitlebar();
  const open = screen.getByRole("button", { name: "游玩与装 Mod 手册" });
  fireEvent.pointerEnter(open);
  expect(screen.getByRole("tooltip")).toHaveTextContent("游玩与装 Mod 手册");
  fireEvent.pointerLeave(open);
  open.focus();
  fireEvent.click(open);
  expect(screen.getByRole("heading", { name: "问问 Gus" })).toBeVisible();
  expect(screen.queryByRole("tooltip")).toBeNull();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(open).toHaveFocus();
});
