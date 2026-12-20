import { expect, test } from "@playwright/test";
import { installTask21Routes } from "./support/task21-fixtures";

test.describe("Task21 keyboard and semantic smoke", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    await installTask21Routes(page);
  });

  test("skip link enters main and every core page has one h1", async ({ page }) => {
    for (const path of ["/", "/create", "/cookbook", "/settings", "/not-found"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.locator(".eyebrow, .page-subtitle")).toHaveCount(0);
    }
    await page.goto("/", { waitUntil: "networkidle" });
    await page.keyboard.press("Tab");
    await expect(page.locator(".skip-link")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();
  });

  test("create and settings controls expose labels", async ({ page }) => {
    await page.goto("/create", { waitUntil: "networkidle" });
    await expect(page.getByLabel("放一张菜品照片")).toBeAttached();
    const note = page.getByRole("button", { name: /给 Gus 留句话/ });
    await expect(note).toHaveAttribute("aria-expanded", "false");
    await note.press("Enter");
    await expect(page.getByRole("textbox", { name: "给 Gus 留句话" })).toBeVisible();

    await page.goto("/settings", { waitUntil: "networkidle" });
    const chat = page.getByRole("region", { name: "对话与识图" });
    const image = page.getByRole("region", { name: "图像生成" });
    for (const label of ["对话服务地址", "识图模型", "对话模型", "对话密钥"]) {
      await expect(chat.getByLabel(label)).toBeAttached();
    }
    for (const label of ["生图服务地址", "生图模型", "生图密钥"]) {
      await expect(image.getByLabel(label)).toBeAttached();
    }
  });

  test("home discard uses a named modal with Escape close", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "放弃草稿" }).first().click();
    const dialog = page.getByRole("dialog", { name: "放弃这份草稿？" });
    await expect(dialog).toBeVisible();
    // Tech Pack T7C: focus starts on the dialog, never on the header's close
    // button, so its "close" hover card does not pop up on its own.
    await expect(dialog).toBeFocused();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await page.keyboard.press("Tab");
    await expect(dialog.locator("button").first()).toBeFocused();
    await expect(page.getByRole("tooltip")).toContainText("关闭");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("generation stage output has no fabricated percentage", async ({ page }) => {
    await page.goto("/drafts/ask-gus", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "问问 Gus 审核" })).toBeVisible();
    await expect(page.locator("text=生成进度")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/\b\d+%\b/);
  });
});
