import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { catalogs } from "../../i18n/copy";
import { GenerationProgress } from "./GenerationProgress";

const copy = catalogs["zh-CN"];

describe("GenerationProgress", () => {
  it("shows the preparing banner and the current stage label", () => {
    render(
      <GenerationProgress
        currentStage="DISH_ANALYSIS"
        succeededStages={["INPUT_VALIDATION"]}
        totalStages={9}
        preparingLabel={copy.preparingNewResult}
      />,
    );
    expect(screen.getByText(copy.preparingNewResult)).toBeVisible();
    expect(screen.getByText(copy.generationStageLabels.DISH_ANALYSIS)).toBeVisible();
  });

  it("shows a completed count derived only from real stage events", () => {
    render(
      <GenerationProgress
        currentStage="GAMEPLAY_DESIGN"
        succeededStages={["INPUT_VALIDATION", "DISH_ANALYSIS"]}
        totalStages={9}
      />,
    );
    const expected = copy.stagesCompleted
      .replace("{succeeded}", "2")
      .replace("{total}", "9");
    expect(screen.getByText(expected)).toBeVisible();
  });

  it("defaults to the banner layout with no portrait or percentage", () => {
    render(<GenerationProgress currentStage={null} succeededStages={["INPUT_VALIDATION"]} totalStages={4} />);
    const card = screen.getByRole("region", { name: copy.generationProgressHeading });
    expect(card).toHaveClass("card", "generation-card");
    expect(card).not.toHaveClass("generation-card--panel");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("has a compact panel layout whose percentage counts only finished stages", () => {
    const onCancel = vi.fn();
    const { rerender } = render(
      <GenerationProgress
        variant="panel"
        currentStage="DISH_ANALYSIS"
        succeededStages={["INPUT_VALIDATION"]}
        totalStages={8}
        preparingLabel={copy.preparingNewResult}
        onCancel={onCancel}
      />,
    );
    const card = screen.getByRole("region", { name: copy.generationProgressHeading });
    expect(card).toHaveClass("generation-card--panel");
    expect(card).not.toHaveClass("card");
    expect(screen.getByRole("img", { name: copy.gusName })).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "13");
    expect(screen.getByText("13%")).toBeVisible();
    expect(screen.getByText(copy.preparingNewResult)).toBeVisible();
    expect(screen.getByText(copy.generationStageLabels.DISH_ANALYSIS).closest("li")).toHaveAttribute(
      "aria-current",
      "step",
    );
    fireEvent.click(screen.getByRole("button", { name: copy.cancelGeneration }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    // No total yet: the bar stays, but no number is invented.
    rerender(<GenerationProgress variant="panel" currentStage={null} succeededStages={[]} totalStages={null} />);
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
    expect(screen.queryByText(/%$/)).toBeNull();
  });

  it("offers a cancel control when onCancel is provided", () => {
    const onCancel = vi.fn();
    render(
      <GenerationProgress
        currentStage="DISH_ANALYSIS"
        succeededStages={[]}
        totalStages={9}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByRole("button", { name: copy.cancelGeneration })).toBeVisible();
  });
});
