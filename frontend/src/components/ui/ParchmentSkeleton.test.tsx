import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { catalogs } from "../../i18n/copy";
import { ParchmentSkeleton } from "./ParchmentSkeleton";

const copy = catalogs["zh-CN"];

describe("ParchmentSkeleton (Tech Pack T5A)", () => {
  it("keeps the page title and announces loading behind a parchment shimmer", () => {
    const { container } = render(<ParchmentSkeleton title="菜单工坊" rows={2} />);

    expect(screen.getByRole("heading", { level: 1, name: "菜单工坊" })).toBeVisible();
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent(copy.loading);
    expect(container.querySelectorAll(".parchment-skeleton__line")).toHaveLength(3);
  });

  it("renders just the card inside a section", () => {
    const { container } = render(<ParchmentSkeleton inline />);

    expect(container.querySelector("main")).toBeNull();
    expect(screen.getByRole("status")).toHaveClass("parchment-skeleton");
  });
});
