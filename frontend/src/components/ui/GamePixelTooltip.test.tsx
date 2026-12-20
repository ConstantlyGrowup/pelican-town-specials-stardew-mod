import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { GamePixelTooltip } from "./GamePixelTooltip";
import { resetInputModality } from "./inputModality";

beforeEach(() => resetInputModality());

describe("GamePixelTooltip (Tech Pack T5A)", () => {
  it("opens at once on keyboard focus, describes its trigger and closes on Escape", () => {
    render(
      <GamePixelTooltip title="橡木圆托盘" lines={["图层：器皿", "点击放上画布"]}>
        <button type="button">托盘</button>
      </GamePixelTooltip>,
    );
    const trigger = screen.getByRole("button", { name: "托盘" });
    expect(screen.queryByRole("tooltip")).toBeNull();

    // Keyboard focus = a Tab keypress followed by focus (Tech Pack T7C).
    fireEvent.keyDown(document.body, { key: "Tab" });
    fireEvent.focus(trigger);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("橡木圆托盘图层：器皿点击放上画布");
    expect(tooltip).toHaveClass("game-tooltip");
    expect(trigger).toHaveAttribute("aria-describedby", tooltip.id);
    // Rendered in a portal on <body>, outside any scrolling panel.
    expect(tooltip.parentElement).toBe(document.body);
    expect(trigger).not.toHaveAttribute("title");

    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(trigger).not.toHaveAttribute("aria-describedby");
  });

  it("ignores a focus moved by a script or a mouse click (Tech Pack T7C)", () => {
    render(
      <GamePixelTooltip title="关闭">
        <button type="button">×</button>
      </GamePixelTooltip>,
    );
    const trigger = screen.getByRole("button", { name: "×" });

    act(() => trigger.focus());
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => trigger.blur());

    fireEvent.keyDown(document.body, { key: "Tab" });
    fireEvent.pointerDown(trigger);
    act(() => trigger.focus());
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(trigger).not.toHaveAttribute("aria-describedby");
  });

  it("opens on a real pointer hover and closes on leave", () => {
    render(
      <GamePixelTooltip title="关闭">
        <button type="button">×</button>
      </GamePixelTooltip>,
    );
    const anchor = screen.getByRole("button", { name: "×" }).parentElement as HTMLElement;

    fireEvent.pointerEnter(anchor);
    expect(screen.getByRole("tooltip")).toHaveTextContent("关闭");
    fireEvent.pointerLeave(anchor);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
