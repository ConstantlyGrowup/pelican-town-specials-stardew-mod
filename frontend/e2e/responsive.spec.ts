import { expect, test } from "@playwright/test";
import { installTask21Routes } from "./support/task21-fixtures";

const widths = [320, 390, 768, 1024, 1440] as const;
const pages = [
  ["home", "/"],
  ["create", "/create"],
  ["blueprint start", "/create?mode=blueprint"],
  ["fish collection", "/cookbook?tab=fishing"],
  ["Gus draft", "/drafts/ask-gus"],
  ["blueprint draft", "/drafts/blueprint"],
  ["cookbook", "/cookbook"],
  ["cookbook detail", "/cookbook/dish-1"],
  ["settings", "/settings"],
  ["pack menu", "/pack-menu"],
  ["bring in game", "/bring-in-game/export-1"],
] as const;

test.describe("Task68 responsive product surfaces", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    await installTask21Routes(page);
  });

  for (const width of widths) {
    test(`product routes fit a ${width}px viewport`, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height: 900 });

      for (const [name, path] of pages) {
        await page.goto(path, { waitUntil: "networkidle" });
        await expect(page.locator("h1")).toHaveCount(1);

        const dimensions = await page.evaluate(() => ({
          document: document.documentElement.scrollWidth,
          viewport: document.documentElement.clientWidth,
          body: document.body.scrollWidth,
        }));
        expect.soft(dimensions.document, `${name}: document overflow at ${width}px`).toBeLessThanOrEqual(
          dimensions.viewport,
        );
        expect.soft(dimensions.body, `${name}: body overflow at ${width}px`).toBeLessThanOrEqual(
          dimensions.viewport,
        );

        if (width <= 390 && name === "home") {
          const heroWidth = await page.locator(".home-portal-grid a:first-child").evaluate(
            (element) => element.getBoundingClientRect().width,
          );
          expect.soft(heroWidth, "home portals needs readable mobile width").toBeGreaterThan(220);

          const title = await page.locator("#my-drafts-title").boundingBox();
          const toolbar = await page.locator(".draft-toolbar").boundingBox();
          expect.soft(toolbar?.y ?? 0, "draft toolbar must follow heading").toBeGreaterThanOrEqual(
            (title?.y ?? 0) + (title?.height ?? 0),
          );

          const firstCard = page.locator(".draft-card").first();
          const cardMain = await firstCard.locator(".draft-card-main").boundingBox();
          const cardAction = await firstCard.locator("button").boundingBox();
          expect.soft(cardAction?.x ?? 0, "draft action must sit beside the content").toBeGreaterThanOrEqual(
            (cardMain?.x ?? 0) + (cardMain?.width ?? 0),
          );
        }
        if (width <= 390 && name === "create") {
          const formWidth = await page.locator(".photo-tray").evaluate(
            (element) => element.getBoundingClientRect().width,
          );
          expect.soft(formWidth, "create form needs readable mobile width").toBeGreaterThan(220);
        }
        if (width <= 390 && name === "blueprint draft") {
          const title = await page.locator(".blueprint-page-header h1").boundingBox();
          const badge = await page.locator(".blueprint-revision-badge").boundingBox();
          expect.soft(badge?.y ?? 0, "blueprint status must follow heading").toBeGreaterThanOrEqual(
            (title?.y ?? 0) + (title?.height ?? 0),
          );
        }

        if (width === 320 || width === 768) {
          await page.screenshot({
            path: testInfo.outputPath(`responsive-${width}-${name.replaceAll(" ", "-")}.png`),
            fullPage: true,
          });
        }
      }
    });
  }

  test("English interface remains usable on a narrow phone", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto("/settings", { waitUntil: "networkidle" });
    await page.getByRole("radio", { name: /English/ }).click();

    for (const [name, path] of pages) {
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page.locator("h1")).toHaveCount(1);
      const dimensions = await page.evaluate(() => ({
        document: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
      }));
      expect.soft(dimensions.document, `${name}: English overflow at 320px`).toBeLessThanOrEqual(
        dimensions.viewport,
      );
    }
  });
});
