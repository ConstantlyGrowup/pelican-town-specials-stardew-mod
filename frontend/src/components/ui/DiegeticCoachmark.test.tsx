import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DiegeticCoachmark } from "./DiegeticCoachmark";

afterEach(() => localStorage.clear());

it.each(["close", "paint"])("remembers a first %s even after remounting", async (action) => {
  const props = { id: "blueprint-canvas", message: "Pick a brush" };
  const view = render(<DiegeticCoachmark {...props} />);
  expect(screen.getByText(props.message)).toBeVisible();
  expect(localStorage.getItem("pts-coachmark-seen-blueprint-canvas")).toBeNull();
  if (action === "close") fireEvent.click(screen.getByRole("button", { name: /关闭/ }));
  else {
    view.rerender(<DiegeticCoachmark {...props} dismissed />);
    // An immediate undo, before the fade completes, must not reopen it.
    view.rerender(<DiegeticCoachmark {...props} />);
  }
  await waitFor(() => expect(screen.queryByText(props.message)).toBeNull());
  expect(localStorage.getItem("pts-coachmark-seen-blueprint-canvas")).toBeTruthy();
  view.unmount();
  render(<DiegeticCoachmark {...props} />);
  expect(screen.queryByText(props.message)).toBeNull();
  render(<DiegeticCoachmark {...props} id="menu-canvas" />);
  expect(screen.getByText(props.message)).toBeVisible();
});

it("skips the hint when a canvas opens with items", () => {
  render(<DiegeticCoachmark id="menu-canvas" message="Add a dish" dismissed />);
  expect(screen.queryByText("Add a dish")).toBeNull();
  expect(localStorage.getItem("pts-coachmark-seen-menu-canvas")).toBeTruthy();
});
