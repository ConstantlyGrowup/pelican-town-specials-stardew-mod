import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GamePixelTooltip } from "./GamePixelTooltip";

describe("GamePixelTooltip (Tech Pack T5A)", () => {
  it("opens at once on keyboard focus, describes its trigger and closes on Escape", () => {
    render(
      <GamePixelTooltip title="橡木圆托盘" lines={["图层：器皿", "点击放上画布"]}>
        <button type="button">托盘</button>
      </GamePixelTooltip>,
    );
    const trigger = screen.getByRole("button", { name: "托盘" });
    expect(screen.queryByRole("tooltip")).toBeNull();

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
});
