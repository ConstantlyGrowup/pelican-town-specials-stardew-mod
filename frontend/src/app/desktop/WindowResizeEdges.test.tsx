import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WindowResizeEdges } from "./WindowResizeEdges";

type ShellWindow = Window & { pywebview?: unknown };

function installShell(options: { maximized?: boolean; withResize?: boolean } = {}) {
  const shell = {
    minimize: vi.fn(async () => undefined),
    toggle_maximize: vi.fn(async () => true),
    close: vi.fn(async () => undefined),
    is_maximized: vi.fn(async () => options.maximized === true),
    get_shell_info: vi.fn(async () => ({ shell: "desktop", frameless: true, platform: "win32" })),
    ...(options.withResize === false ? {} : { start_resize: vi.fn(async (edge: string) => edge.length > 0) }),
  };
  (window as ShellWindow).pywebview = { api: shell };
  return shell;
}

afterEach(() => {
  delete (window as ShellWindow).pywebview;
  document.documentElement.classList.remove("is-desktop-shell");
});

describe("WindowResizeEdges (Tech Pack T6A)", () => {
  it("renders nothing in a normal browser", () => {
    const { container } = render(<WindowResizeEdges />);
    expect(container.querySelector(".window-resize-edge")).toBeNull();
  });

  it("renders nothing when the shell cannot resize", () => {
    installShell({ withResize: false });
    const { container } = render(<WindowResizeEdges />);
    expect(container.querySelector(".window-resize-edge")).toBeNull();
  });

  it("puts eight transparent edges in the desktop shell and hands the drag to Windows", async () => {
    const shell = installShell();
    const { container } = render(<WindowResizeEdges />);

    const edges = Array.from(container.querySelectorAll<HTMLElement>(".window-resize-edge"));
    expect(edges.map((edge) => edge.dataset.edge).sort()).toEqual(
      ["bottom", "bottom-left", "bottom-right", "left", "right", "top", "top-left", "top-right"],
    );
    expect(container.querySelector(".window-resize-edges")).toHaveAttribute("aria-hidden", "true");

    for (const edge of edges) {
      fireEvent.pointerDown(edge, { button: 0 });
    }
    expect(shell.start_resize?.mock.calls.map(([edge]) => edge)).toEqual(
      edges.map((edge) => edge.dataset.edge),
    );

    // Only the primary button starts a resize.
    fireEvent.pointerDown(edges[0] as HTMLElement, { button: 2 });
    expect(shell.start_resize).toHaveBeenCalledTimes(8);
  });

  it("hides the edges while the window is maximized", async () => {
    installShell({ maximized: true });
    const { container } = render(<WindowResizeEdges />);
    await waitFor(() => expect(container.querySelector(".window-resize-edge")).toBeNull());
  });

  it("follows pywebview's late injection", async () => {
    const { container } = render(<WindowResizeEdges />);
    expect(container.querySelector(".window-resize-edge")).toBeNull();
    act(() => {
      installShell();
      window.dispatchEvent(new Event("pywebviewready"));
    });
    expect(container.querySelectorAll(".window-resize-edge")).toHaveLength(8);
  });
});
