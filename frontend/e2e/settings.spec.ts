import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Trial-entry E2E (Task 30).
 *
 * Covers the Settings trial panel's states with route interception:
 *   - available + disabled -> "不想配置，先试试效果" enable button
 *   - enabled + quota left -> "试用模式已开启，还可生成 X 次" + "退出试用"
 *   - enabled + exhausted  -> "你已经达到试用额度，请配置自己的服务"
 *   - missing key resource -> "试用功能暂时不可用，请配置自己的服务"
 *   - configured user (R-09) -> priority status, no opt-in button
 *
 * Every API call is intercepted with page.route; no backend process and no
 * model call is involved.
 */

const CSRF = "e2e-csrf-token";

type TrialStatus = {
  available: boolean;
  enabled: boolean;
  claimedAttempts: number;
  limit: number;
  remaining: number;
  providerPreference: "TRIAL_FIRST" | "PERSONAL";
};

function trialStatus(overrides: Partial<TrialStatus> = {}): TrialStatus {
  return {
    available: true,
    enabled: false,
    claimedAttempts: 0,
    limit: 2,
    remaining: 2,
    providerPreference: "TRIAL_FIRST",
    ...overrides,
  };
}

const settingsView = {
  providerKind: "OPENAI_COMPATIBLE",
  chatBaseUrl: "https://yibuapi.com/v1",
  imageBaseUrl: "https://images.example.test/v1",
  visionModel: "vision-model",
  textModel: "text-model",
  imageModel: "image-model",
  chatTimeoutSeconds: 120,
  imageTimeoutSeconds: 300,
  maxAutomaticRetries: 2,
  chatApiKeyConfigured: false,
  chatApiKeySource: "NONE",
  imageApiKeyConfigured: false,
  imageApiKeySource: "NONE",
};

async function installSettingsRoutes(
  page: Page,
  state: { trial: TrialStatus; configured?: boolean },
): Promise<void> {
  const configured = state.configured ?? false;
  let provider = {
    ...settingsView,
    chatApiKeyConfigured: configured,
    chatApiKeySource: configured ? "ENVIRONMENT" : "NONE",
    imageApiKeyConfigured: configured,
    imageApiKeySource: configured ? "ENVIRONMENT" : "NONE",
  };
  await page.route("/session/bootstrap", (route: Route) => {
    void route.fulfill({ status: 204, headers: { "X-PTS-CSRF": CSRF } });
  });
  await page.route("/session/status", (route: Route) => {
    void route.fulfill({ status: 200, headers: { "X-PTS-CSRF": CSRF }, body: "" });
  });
  await page.route("/app/heartbeat", (route: Route) => {
    void route.fulfill({ status: 204 });
  });
  await page.route("/api/v1/health", (route: Route) => {
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ status: "ok", app: "PelicanTownSpecials", apiVersion: "v1" }),
    });
  });
  await page.route("/api/v1/settings/provider", (route: Route) => {
    if (route.request().method() === "PUT") {
      provider = { ...provider, ...route.request().postDataJSON() };
    }
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(provider),
    });
  });
  await page.route("/api/v1/settings/provider/keys/*", (route: Route) => {
    const saved = route.request().method() === "PUT";
    const source = saved ? "ENVIRONMENT" : "NONE";
    provider = route.request().url().endsWith("/chat")
      ? { ...provider, chatApiKeyConfigured: saved, chatApiKeySource: source }
      : { ...provider, imageApiKeyConfigured: saved, imageApiKeySource: source };
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ apiKeyConfigured: saved, apiKeySource: source }),
    });
  });
  await page.route("/api/v1/settings/provider/trial", (route: Route) => {
    const method = route.request().method();
    if (method === "POST") {
      state.trial = trialStatus({ ...state.trial, enabled: true });
    } else if (method === "DELETE") {
      state.trial = trialStatus({ ...state.trial, enabled: false });
    }
    void route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(state.trial),
    });
  });
  await page.route("/api/v1/settings/provider/trial/preference", async (route: Route) => {
    const body = route.request().postDataJSON() as { mode?: TrialStatus["providerPreference"] };
    if (body.mode === "TRIAL_FIRST" || body.mode === "PERSONAL") {
      state.trial = trialStatus({ ...state.trial, providerPreference: body.mode });
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(state.trial),
    });
  });
}

test("copies the chat URL and typed key and lets the image channel save independent values", async ({ page }) => {
  await installSettingsRoutes(page, { trial: trialStatus() });
  await page.goto("/settings", { waitUntil: "networkidle" });

  const chat = page.getByRole("region", { name: "对话与识图" });
  const image = page.getByRole("region", { name: "图像生成" });
  await chat.getByLabel("对话服务地址").fill("https://talk.example.test/v1");
  await chat.getByLabel("对话密钥").fill("fixture-chat-key");
  await image.getByRole("button", { name: "沿用对话服务设置" }).click();

  const imageUrl = image.getByLabel("生图服务地址");
  const imageModel = image.getByLabel("生图模型");
  const imageTimeout = page.getByLabel("图像超时（秒）");
  await expect(imageTimeout).toBeHidden();
  await page.getByText("高级连接参数").click();
  await expect(imageTimeout).toBeVisible();
  const imageKey = image.getByLabel("生图密钥");
  await expect(imageUrl).toHaveValue("https://talk.example.test/v1");
  await expect(imageKey).toHaveValue("fixture-chat-key");
  await imageUrl.fill("https://draw.example.test/v2");
  await imageModel.fill("independent-image-model");
  await imageTimeout.fill("180");
  await imageKey.fill("fixture-image-key");

  const saveKey = page.waitForRequest((request) =>
    request.url().endsWith("/settings/provider/keys/image") && request.method() === "PUT"
  );
  await image.getByRole("button", { name: "保存生图密钥" }).click();
  expect((await saveKey).postDataJSON()).toEqual({ apiKey: "fixture-image-key" });
  await expect(imageKey).toHaveValue("");
  await expect(imageKey).toHaveAccessibleDescription("已配置");
  await expect(chat.getByLabel("对话密钥")).toHaveAccessibleDescription("未配置");

  const saveSettings = page.waitForRequest((request) =>
    request.url().endsWith("/settings/provider") && request.method() === "PUT"
  );
  await page.getByRole("button", { name: "保存设置" }).click();
  expect((await saveSettings).postDataJSON()).toMatchObject({
    chatBaseUrl: "https://talk.example.test/v1",
    imageBaseUrl: "https://draw.example.test/v2",
    imageModel: "independent-image-model",
    imageTimeoutSeconds: 180,
  });
  await expect(imageUrl).toHaveValue("https://draw.example.test/v2");
});

test.describe("settings trial entry", () => {
  test("enables the trial, shows the quota status, then exits", async ({ page }) => {
    const state = { trial: trialStatus() };
    await installSettingsRoutes(page, state);

    await page.goto("/settings", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "试用模式" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "不想配置，先试试效果" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "不想配置，先试试效果" }).click();
    await expect(page.getByText("试用模式已开启，还可生成 2 次")).toBeVisible();
    await expect(page.getByRole("button", { name: "退出试用" })).toBeVisible();

    await page.getByRole("button", { name: "退出试用" }).click();
    await expect(
      page.getByRole("button", { name: "不想配置，先试试效果" }),
    ).toBeVisible();
  });

  test("shows the exhausted hint when the trial quota is used up", async ({ page }) => {
    const state = {
      trial: trialStatus({ enabled: true, claimedAttempts: 2, remaining: 0 }),
    };
    await installSettingsRoutes(page, state);

    await page.goto("/settings", { waitUntil: "networkidle" });

    await expect(page.getByText("你已经达到试用额度，请配置自己的服务")).toBeVisible();
    await expect(page.getByRole("button", { name: "退出试用" })).toBeVisible();
  });

  test("shows the unavailable hint when the trial key resource is missing", async ({ page }) => {
    const state = { trial: trialStatus({ available: false }) };
    await installSettingsRoutes(page, state);

    await page.goto("/settings", { waitUntil: "networkidle" });

    await expect(
      page.getByText("试用功能暂时不可用，请配置自己的服务"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "不想配置，先试试效果" }),
    ).toHaveCount(0);
  });

  test("configured user sees the priority status and no opt-in button", async ({ page }) => {
    const state = { trial: trialStatus(), configured: true };
    await installSettingsRoutes(page, state);

    await page.goto("/settings", { waitUntil: "networkidle" });

    await expect(
      page.getByText("个人服务已设置，将优先使用 2 次试用额度"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "不想配置，先试试效果" }),
    ).toHaveCount(0);
  });

  test("shows and switches the persisted generation preference both ways", async ({ page }) => {
    const state = { trial: trialStatus({ available: false }) };
    await installSettingsRoutes(page, state);

    await page.goto("/settings", { waitUntil: "networkidle" });
    const group = page.getByRole("radiogroup", { name: "生成服务偏好" });
    await expect(group).toBeVisible();
    await expect(
      group.getByRole("radio", { name: "优先使用公共试用" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(
      page.getByText("试用功能暂时不可用，请配置自己的服务"),
    ).toBeVisible();

    await group.getByRole("radio", { name: "使用我的服务" }).click();
    await expect(
      group.getByRole("radio", { name: "使用我的服务" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText("已选择个人服务，请完成上方配置")).toBeVisible();
    await expect(
      page.getByText("试用功能暂时不可用，请配置自己的服务"),
    ).toHaveCount(0);

    await group.getByRole("radio", { name: "优先使用公共试用" }).click();
    await expect(
      group.getByRole("radio", { name: "优先使用公共试用" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(
      page.getByText("试用功能暂时不可用，请配置自己的服务"),
    ).toBeVisible();
    expect(state.trial.providerPreference).toBe("TRIAL_FIRST");
  });
});
