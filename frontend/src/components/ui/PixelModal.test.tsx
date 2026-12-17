import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { catalogs } from "../../i18n/copy";
import { resetInputModality } from "./inputModality";
import { PixelModal } from "./PixelModal";

const closeLabel = catalogs["zh-CN"].pickClose;

function Harness({ body = "button" }: { body?: "button" | "search" | "text" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {open && (
        <PixelModal
          title="选择分类"
          onClose={() => setOpen(false)}
          footer={<button type="button">确定</button>}
        >
          {body === "button" && <button type="button">第一项</button>}
          {body === "search" && <input aria-label="搜索" />}
          {body === "text" && <p>确认删除吗？</p>}
        </PixelModal>
      )}
    </>
  );
}

function openWithMouse() {
  const opener = screen.getByRole("button", { name: "open" });
  fireEvent.pointerDown(opener);
  fireEvent.mouseDown(opener);
  act(() => opener.focus());
  fireEvent.click(opener);
}

beforeEach(() => resetInputModality());

describe("PixelModal", () => {
  it("closes on Escape and restores focus to the opener", () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "open" });
    opener.focus();
    fireEvent.click(opener);

    expect(screen.getByRole("dialog", { name: "选择分类" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(opener);
  });

  it("never pops the close hint just because the modal opened (Tech Pack T7C)", () => {
    render(<Harness body="search" />);
    openWithMouse();

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // Initial focus lands in the body (the search box), not on the close button.
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "搜索" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("focuses the dialog itself when its body has nothing to focus", () => {
    render(<Harness body="text" />);
    openWithMouse();

    expect(document.activeElement).toBe(screen.getByRole("dialog"));
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: closeLabel }));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens on the keyboard without the close hint either", () => {
    render(<Harness body="button" />);
    const opener = screen.getByRole("button", { name: "open" });
    act(() => opener.focus());
    fireEvent.keyDown(opener, { key: "Enter" });
    fireEvent.click(opener);

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "第一项" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("shows the close hint only on a real hover, and hides it on leave", () => {
    render(<Harness body="search" />);
    openWithMouse();
    const close = screen.getByRole("button", { name: closeLabel });

    fireEvent.pointerEnter(close.parentElement as HTMLElement);
    expect(screen.getByRole("tooltip")).toHaveTextContent(closeLabel);
    fireEvent.pointerLeave(close.parentElement as HTMLElement);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("still lets the keyboard reach the close button with its hint", () => {
    render(<Harness body="text" />);
    openWithMouse();
    const close = screen.getByRole("button", { name: closeLabel });

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Tab" });
    act(() => close.focus());

    expect(screen.getByRole("tooltip")).toHaveTextContent(closeLabel);
    fireEvent.keyDown(close, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the close action labelled for screen readers", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "open" }));
    expect(
      screen.getByRole("button", { name: catalogs["zh-CN"].pickClose }),
    ).toBeInTheDocument();
  });
});
