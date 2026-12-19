import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LOCALE_STORAGE_KEY } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { AppGuideModal } from "./AppGuideModal";

afterEach(() => window.localStorage.removeItem(LOCALE_STORAGE_KEY));

it("pages through all seven illustrations with three steps each, without an auto-tooltip", () => {
  const close = vi.fn();
  render(<AppGuideModal onClose={close} />);
  const dialog = within(screen.getByRole("dialog"));
  expect(screen.queryByRole("tooltip")).toBeNull();
  const back = dialog.getByRole("button", { name: "上一页" });
  const next = dialog.getByRole("button", { name: "下一页" });
  expect(back).toBeDisabled();
  const topics = ["问问 Gus", "料理蓝图", "菜单工坊", "收集品", "钓鱼小憩", "准备游戏前置", "一键导入进游戏"];
  topics.forEach((topic, index) => {
    expect(dialog.getByRole("heading", { name: topic })).toBeVisible();
    const image = dialog.getByRole("img");
    expect(image).toHaveAttribute("src", expect.stringContaining("guide-0" + (index + 1)));
    expect(image).toHaveAttribute("width", "720");
    expect(image).toHaveAttribute("height", "400");
    expect(dialog.getAllByRole("listitem")).toHaveLength(3);
    expect(dialog.getByRole("button", { current: "page" })).toHaveTextContent(String(index + 1));
    if (index < 6) fireEvent.click(next);
  });
  expect(next).toBeDisabled();
  fireEvent.keyDown(document, { key: "ArrowLeft" });
  expect(dialog.getByRole("link", { name: /SMAPI/ })).toHaveAttribute("href", "https://smapi.io/");
  expect(dialog.getByRole("link", { name: /Content Patcher/ })).toHaveAttribute(
    "href", "https://www.nexusmods.com/stardewvalley/mods/1915",
  );
  fireEvent.keyDown(document, { key: "ArrowRight" });
  expect(dialog.getByRole("heading", { name: topics[6] })).toBeVisible();
  expect(dialog.getByRole("link", { name: /Steam/ })).toHaveAttribute(
    "href", expect.stringContaining("zh.stardewvalleywiki.com"),
  );
  fireEvent.click(dialog.getByRole("button", { name: /料理蓝图/ }));
  fireEvent.click(back);
  expect(dialog.getByRole("heading", { name: topics[0] })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(close).toHaveBeenCalledOnce();
});

it("opens directly on the English setup chapter", () => {
  window.localStorage.setItem(LOCALE_STORAGE_KEY, "en-US");
  render(<LocaleProvider><AppGuideModal initialPage={6} onClose={vi.fn()} /></LocaleProvider>);
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("6 / 7");
  expect(within(dialog).getByRole("button", { current: "page" })).toHaveFocus();
  fireEvent.keyDown(document, { key: "ArrowRight" });
  expect(dialog).toHaveTextContent("7 / 7");
  expect(within(dialog).getByRole("link", { name: /Steam/ })).toHaveAttribute(
    "href", "https://stardewvalleywiki.com/Modding:Installing_SMAPI_on_Windows",
  );
  expect(within(dialog).getByRole("button", { current: "page" })).toHaveFocus();
  fireEvent.keyDown(document, { key: "ArrowLeft" });
  expect(dialog).toHaveTextContent("Content Patcher");
  expect(dialog).not.toHaveTextContent(/[\u4e00-\u9fff]/);
});
