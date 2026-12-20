import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { catalogs } from "../i18n/copy";
import { LocaleProvider } from "../i18n/locale";
import { DishVisuals } from "./DishVisuals";

const copy = catalogs["zh-CN"];

function renderGallery(props: Partial<Parameters<typeof DishVisuals>[0]> = {}) {
  return render(
    <LocaleProvider>
      <DishVisuals name="南瓜汤" originalId="o-1" previewId="p-1" iconId="i-1" frameClass="frame" {...props} />
    </LocaleProvider>,
  );
}

function thumb(label: string) {
  return screen.getByRole("button", { name: label });
}

function mainImage() {
  return document.querySelector(".dish-visuals__primary img");
}

describe("DishVisuals gallery", () => {
  it("opens a three-picture dish on the attribute preview and switches on click", () => {
    renderGallery();

    expect(thumb(copy.galleryPreview)).toHaveAttribute("aria-pressed", "true");
    expect(thumb(copy.galleryPreview)).toHaveClass("is-active");
    expect(mainImage()).toHaveAttribute("src", "/api/v1/assets/p-1");

    fireEvent.click(thumb(copy.galleryOriginal));
    expect(mainImage()).toHaveAttribute("src", "/api/v1/assets/o-1");
    expect(thumb(copy.galleryOriginal)).toHaveAttribute("aria-pressed", "true");
    expect(thumb(copy.galleryPreview)).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(thumb(copy.galleryIcon));
    const icon = screen.getByRole("img", { name: "南瓜汤像素图标" });
    expect(icon).toHaveAttribute("src", "/api/v1/assets/i-1");
    expect(icon).toHaveAttribute("width", "160");
  });

  it("offers only the photo and icon for a two-picture dish, photo first", () => {
    renderGallery({ previewId: null });

    expect(screen.queryByRole("button", { name: copy.galleryPreview })).toBeNull();
    expect(thumb(copy.galleryOriginal)).toHaveAttribute("aria-pressed", "true");
    expect(mainImage()).toHaveAttribute("src", "/api/v1/assets/o-1");
    fireEvent.click(thumb(copy.galleryIcon));
    expect(mainImage()).toHaveAttribute("src", "/api/v1/assets/i-1");
  });

  it("resets to the best view when the pictures change", () => {
    const view = renderGallery();
    fireEvent.click(thumb(copy.galleryIcon));

    view.rerender(
      <LocaleProvider>
        <DishVisuals name="南瓜汤" originalId="o-2" previewId="p-2" iconId="i-2" frameClass="frame" />
      </LocaleProvider>,
    );

    expect(thumb(copy.galleryPreview)).toHaveAttribute("aria-pressed", "true");
    expect(mainImage()).toHaveAttribute("src", "/api/v1/assets/p-2");
  });

  it("shows no strip for a single picture", () => {
    renderGallery({ previewId: null, iconId: null });
    expect(screen.queryByRole("group", { name: copy.galleryLabel })).toBeNull();
    expect(mainImage()).toHaveAttribute("src", "/api/v1/assets/o-1");
  });
});
