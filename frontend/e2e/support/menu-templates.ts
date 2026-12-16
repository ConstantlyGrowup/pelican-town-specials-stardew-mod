import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";

const templatesRoot = resolve(process.cwd(), "..", "resources", "menu-templates");
const ids = ["tavern-oak", "star9ucks-chalk", "kutea-scroll", "pelican-picnic"];
const templates = {
  canvasWidth: 1200,
  canvasHeight: 1600,
  defaultTemplateId: "tavern-oak",
  templates: ids.map((templateId) => ({
    templateId,
    labelZh: templateId === "kutea-scroll" ? "苦茶竹简茶卷" : templateId,
    labelEn: templateId,
    primaryTextColor: "#2E1D12",
    secondaryTextColor: "#563826",
    cardBackgroundColor: "#FFFDF7",
    headerSafeRect: { x: 256, y: 56, width: 688, height: 76 },
    bodySafeRect: { x: 80, y: 200, width: 1040, height: 1300 },
    paperUrl: `/api/v1/menu-templates/${templateId}/paper`,
    thumbUrl: `/api/v1/menu-templates/${templateId}/thumb`,
  })),
};

export async function installMenuTemplates(page: Page) {
  await page.route("/api/v1/menu-templates", (route) => route.fulfill({ json: templates }));
  await page.route("/api/v1/menu-templates/*/*", (route) => {
    const [templateId, kind] = new URL(route.request().url()).pathname.split("/").slice(-2);
    return route.fulfill({
      status: 200,
      contentType: "image/png",
      body: readFileSync(resolve(templatesRoot, templateId, `${kind}.png`)),
    });
  });
}
