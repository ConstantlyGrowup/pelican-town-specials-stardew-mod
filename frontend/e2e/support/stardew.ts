import type { Page } from "@playwright/test";

export const undiscovered = {
  detected: false, source: "NONE", gameDir: null, modsDir: null,
  gameExeFound: false, smapiInstalled: false,
  contentPatcherInstalled: false, contentPatcherVersion: null, contentPatcherOutdated: false,
};

export async function installStardewRoutes(page: Page) {
  await page.route("/api/v1/stardew/environment", (route) => route.fulfill({ json: undiscovered }));
  await page.route("/api/v1/exports/*/install-status", (route) => route.fulfill({ json: { installed: false } }));
  await page.route("/api/v1/achievements", (route) =>
    route.fulfill({ json: { unlockedCount: 0, totalCount: 9, achievements: [] } }),
  );
}
