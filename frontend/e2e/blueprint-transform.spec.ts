import { expect, test, type Locator } from "@playwright/test";
import { installTask21Routes } from "./support/task21-fixtures";

async function bounds(locator: Locator) {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error("Expected a visible element");
  return { ...rect, cx: rect.x + rect.width / 2, cy: rect.y + rect.height / 2 };
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await installTask21Routes(page);
  await page.goto("/drafts/blueprint", { waitUntil: "networkidle" });
});

test("transform handles redraw a real sprite and undo one gesture at a time", async ({ page }, testInfo) => {
  await page.getByRole("button", { name: "① 绘制像素图标" }).click();
  await page.getByRole("button", { name: "象牙白瓷盘" }).click();
  const box = page.locator(".pixel-transform-box");
  const preview = page.locator(".pixel-previews img").first();
  const readout = box.locator(".pixel-transform-readout");
  const undo = page.getByRole("button", { name: "撤销", exact: true });
  await expect(box).toBeVisible();
  await expect(page.locator(".pixel-toolbar button")).toHaveCount(10);
  const initial = await preview.getAttribute("src");
  const start = await bounds(box);
  await box.locator('[data-handle="se"]').hover();
  await page.mouse.down();
  await page.mouse.move(start.cx + start.width / 4, start.cy + start.height / 4, { steps: 6 });
  await expect(readout).toHaveText("50%");
  await expect(preview).not.toHaveAttribute("src", initial!);
  await page.mouse.up();
  await expect(readout).toHaveCount(0);
  const scaled = await preview.getAttribute("src");
  expect((await bounds(box)).width).toBeLessThan(start.width);
  await undo.click();
  await expect(preview).toHaveAttribute("src", initial!);
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await expect(preview).toHaveAttribute("src", scaled!);

  const small = await bounds(box);
  await box.locator('[data-handle="rotate"]').hover();
  await page.mouse.down();
  await page.mouse.move(small.cx + 60, small.cy, { steps: 6 });
  await expect(readout).toHaveText("90°");
  const chip = await bounds(readout);
  const turn = await bounds(box);
  expect(chip.x + chip.width <= turn.x || chip.x >= turn.x + turn.width).toBeTruthy();
  await page.screenshot({ path: testInfo.outputPath("t7b-transform.png") });
  await page.mouse.up();
  const rotated = await preview.getAttribute("src");
  expect(rotated).not.toBe(scaled);
  await undo.click();
  await expect(preview).toHaveAttribute("src", scaled!);
  await page.keyboard.press("r");
  await expect(preview).toHaveAttribute("src", rotated!);
  await page.keyboard.press("Shift+r");
  await expect(preview).toHaveAttribute("src", scaled!);
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await page.locator(".pixel-placed__pick").click();

  // Reselecting the layer can scroll the viewport. Measure it again before dragging.
  await box.hover();
  const selected = await bounds(box);
  const surface = page.locator(".pixel-canvas");
  const canvas = await bounds(surface);
  await page.mouse.down();
  await expect(surface).toHaveAttribute("data-dragging", "move");
  await page.mouse.move(selected.cx, canvas.y + selected.height / 2, { steps: 5 });
  await page.mouse.up();
  const remove = box.locator(".pixel-transform-remove");
  await expect(box).toHaveAttribute("data-near-top", "true");
  expect((await bounds(remove)).y).toBeGreaterThan(canvas.y);
  await remove.click();
  await expect(box).toHaveCount(0);
  await undo.click();
  await expect(box).toBeVisible();
});

test("one-page picker and recovery sign stay usable across viewport sizes", async ({ page }, testInfo) => {
  const items = Array.from({ length: 17 }, (_, index) => ({ value: "标签" + (index + 1) }));
  await page.route("**/api/v1/meta/tags*", (route) => route.fulfill({ json: { items, total: items.length } }));
  await page.locator(".blueprint-advanced summary").click();
  const tags = page.getByRole("button", { name: "选择标签" });
  await tags.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".picker-option")).toHaveCount(17);
  await expect(dialog.locator(".picker-option").last()).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("button", { name: "关闭" })).toHaveCount(1);
  await expect(dialog.locator(".pixel-modal__footer, .pager")).toHaveCount(0);
  await dialog.getByRole("textbox").click();
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("t7b-tags.png") });
  await page.locator(".modal-backdrop").click({ position: { x: 4, y: 4 } });
  await expect(dialog).toHaveCount(0);

  const sign = page.locator(".pixel-help-sign");
  const guide = page.locator(".stardew-signpost");
  await page.locator("#edibility").fill("30");
  await sign.hover();
  await expect(guide.locator("b")).toHaveText(["+75", "+33"]);
  await page.screenshot({ path: testInfo.outputPath("t7b-guide.png") });
  await page.mouse.move(0, 0);
  await page.setViewportSize({ width: 320, height: 720 });
  await tags.focus();
  await page.keyboard.press("Tab");
  await expect(sign).toBeFocused();
  await expect(guide).toBeInViewport({ ratio: 1 });
  const tagButton = await bounds(tags);
  const tagValue = await bounds(page.locator("#tags"));
  expect(tagButton.y - tagValue.y - tagValue.height).toBeGreaterThanOrEqual(10);
  expect((await bounds(sign)).y - tagButton.y - tagButton.height).toBeGreaterThanOrEqual(16);
  await page.screenshot({ path: testInfo.outputPath("t7b-narrow.png") });
  await page.getByRole("button", { name: /Switch language/ }).click();
  await sign.hover();
  await expect(guide).toContainText("Edibility Guide");
  await expect(guide).toContainText("0 = inedible");
  await expect(guide).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("t7b-english.png") });
});
