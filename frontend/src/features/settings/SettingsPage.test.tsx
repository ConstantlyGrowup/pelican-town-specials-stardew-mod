import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogs } from "../../i18n/copy";
import { LocaleProvider } from "../../i18n/locale";
import { SettingsPage } from "./SettingsPage";

const copy = catalogs["zh-CN"];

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

const keyStatus = {
  apiKeyConfigured: true,
  apiKeySource: "ENVIRONMENT",
};

const trialStatusAvailable = {
  available: true,
  enabled: false,
  claimedAttempts: 0,
  limit: 2,
  remaining: 2,
  providerPreference: "TRIAL_FIRST",
};

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  window.localStorage.clear();
  document.documentElement.lang = "";
});
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <SettingsPage />
    </QueryClientProvider>,
  );
}

function renderPageWithLocale() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <SettingsPage />
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe("settings page", () => {
  beforeEach(() => {
    server.use(
      http.get("/api/v1/settings/provider", () => HttpResponse.json(settingsView)),
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json(trialStatusAvailable),
      ),
    );
  });

  it("loads and displays non-secret provider settings without echoing the key", async () => {
    renderPage();

    await screen.findByDisplayValue("https://yibuapi.com/v1");
    expect(screen.getByLabelText(copy.imageBaseUrlLabel)).toHaveValue("https://images.example.test/v1");
    for (const label of [copy.chatApiKeyLabel, copy.imageApiKeyLabel]) {
      const input = screen.getByLabelText(label);
      expect(input).toHaveValue("");
      expect(input).toHaveAccessibleDescription(copy.apiKeyNotConfigured);
    }
  });

  it("collapses advanced values, then reopens them on a validation error", async () => {
    const put = vi.fn(() => HttpResponse.json(settingsView));
    server.use(http.put("/api/v1/settings/provider", put));
    renderPage();
    await screen.findByDisplayValue(settingsView.chatBaseUrl);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("AI 服务与偏好");
    expect(screen.getAllByText("模型已就绪")).toHaveLength(2);
    const timeout = screen.getByLabelText(copy.chatTimeoutLabel);
    expect(timeout).not.toBeVisible();
    expect(screen.getByLabelText(copy.imageTimeoutLabel)).not.toBeVisible();
    expect(screen.getByLabelText(copy.maxRetriesLabel)).not.toBeVisible();
    const drawer = screen.getByText("高级连接参数");
    fireEvent.click(drawer);
    fireEvent.change(timeout, { target: { value: "2" } });
    fireEvent.click(drawer);
    fireEvent.click(screen.getByRole("button", { name: copy.saveSettings }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(timeout).toBeVisible();
    expect(put).not.toHaveBeenCalled();
    fireEvent.change(timeout, { target: { value: "95" } });
    fireEvent.click(drawer);
    fireEvent.click(screen.getByRole("button", { name: copy.saveSettings }));
    await waitFor(() => expect(put).toHaveBeenCalledOnce());
  });

  it("validates the form and rejects an invalid base URL without PUT", async () => {
    const putSpy = vi.fn(() => HttpResponse.json(settingsView));
    server.use(http.put("/api/v1/settings/provider", putSpy));
    renderPage();

    await screen.findByDisplayValue("https://yibuapi.com/v1");
    const urlInput = screen.getByLabelText(copy.chatBaseUrlLabel);
    fireEvent.change(urlInput, { target: { value: "not-a-url" } });
    fireEvent.click(screen.getByRole("button", { name: copy.saveSettings }));

    expect(putSpy).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toBeVisible();
  });

  it("saves settings via PUT and shows a success message", async () => {
    server.use(
      http.put("/api/v1/settings/provider", () => HttpResponse.json(settingsView)),
    );
    renderPage();

    await screen.findByDisplayValue("https://yibuapi.com/v1");
    fireEvent.click(screen.getByRole("button", { name: copy.saveSettings }));

    expect(await screen.findByText(copy.settingsSaved)).toBeVisible();
  });

  it("saves the API key and clears the password input value immediately", async () => {
    server.use(
      http.put("/api/v1/settings/provider/keys/chat", () => HttpResponse.json(keyStatus)),
    );
    renderPage();

    await screen.findByDisplayValue("https://yibuapi.com/v1");
    const keyInput = screen.getByLabelText(copy.chatApiKeyLabel);
    fireEvent.change(keyInput, { target: { value: "sk-sentinel-value" } });

    fireEvent.click(screen.getByRole("button", { name: copy.saveChatApiKey }));

    expect(await screen.findByText(copy.settingsSaved)).toBeVisible();
    expect(keyInput).toHaveValue("");
    expect(keyInput).toHaveAccessibleDescription(copy.apiKeyConfigured);
    expect(screen.getByLabelText(copy.imageApiKeyLabel))
      .toHaveAccessibleDescription(copy.apiKeyNotConfigured);
  });

  it("deletes only the selected channel key", async () => {
    server.use(
      http.get("/api/v1/settings/provider", () => HttpResponse.json({
        ...settingsView, chatApiKeyConfigured: true, imageApiKeyConfigured: true,
      })),
      http.delete("/api/v1/settings/provider/keys/image", () =>
        HttpResponse.json({ apiKeyConfigured: false, apiKeySource: "NONE" }),
      ),
    );
    renderPage();

    await screen.findByDisplayValue("https://yibuapi.com/v1");
    fireEvent.click(screen.getByRole("button", { name: copy.deleteImageApiKey }));

    expect(await screen.findByText(copy.settingsSaved)).toBeVisible();
    expect(screen.getByLabelText(copy.chatApiKeyLabel))
      .toHaveAccessibleDescription(copy.apiKeyConfigured);
    expect(screen.getByLabelText(copy.imageApiKeyLabel))
      .toHaveAccessibleDescription(copy.apiKeyNotConfigured);
  });

  it("copies a stored chat key on image-key save without putting it into the form", async () => {
    const reuse = vi.fn(() => HttpResponse.json(keyStatus));
    server.use(
      http.get("/api/v1/settings/provider", () => HttpResponse.json({
        ...settingsView, chatApiKeyConfigured: true,
      })),
      http.post("/api/v1/settings/provider/keys/image/reuse-chat", reuse),
    );
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    const chatKey = screen.getByLabelText(copy.chatApiKeyLabel);
    await waitFor(() => expect(chatKey).toHaveAccessibleDescription(copy.apiKeyConfigured));
    fireEvent.click(screen.getByRole("button", { name: copy.reuseChatSettings }));
    const imageKey = screen.getByLabelText(copy.imageApiKeyLabel);
    expect(imageKey).toHaveValue("");
    expect(chatKey).toHaveValue("");
    expect(reuse).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: copy.saveImageApiKey }));

    await waitFor(() => expect(imageKey).toHaveAccessibleDescription(copy.apiKeyConfigured));
    expect(reuse).toHaveBeenCalledTimes(1);
    expect(imageKey).toHaveValue("");
  });

  it("lets an explicit image key replace the pending stored-key reuse", async () => {
    const saveImageKey = vi.fn(async ({ request }: { request: Request }) => {
      expect(await request.json()).toEqual({ apiKey: "fixture-image-replacement" });
      return HttpResponse.json(keyStatus);
    });
    const reuse = vi.fn(() => HttpResponse.json(keyStatus));
    server.use(
      http.get("/api/v1/settings/provider", () => HttpResponse.json({
        ...settingsView, chatApiKeyConfigured: true,
      })),
      http.put("/api/v1/settings/provider/keys/image", saveImageKey),
      http.post("/api/v1/settings/provider/keys/image/reuse-chat", reuse),
    );
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");
    await waitFor(() => {
      expect(screen.getByLabelText(copy.chatApiKeyLabel)).toHaveAccessibleDescription(copy.apiKeyConfigured);
    });
    fireEvent.click(screen.getByRole("button", { name: copy.reuseChatSettings }));
    fireEvent.change(screen.getByLabelText(copy.imageApiKeyLabel), {
      target: { value: "fixture-image-replacement" },
    });
    fireEvent.click(screen.getByRole("button", { name: copy.saveImageApiKey }));

    expect(await screen.findByText(copy.settingsSaved)).toBeVisible();
    expect(saveImageKey).toHaveBeenCalledTimes(1);
    expect(reuse).not.toHaveBeenCalled();
  });
});

describe("settings onboarding samples (T5B)", () => {
  beforeEach(() => {
    server.use(
      http.get("/api/v1/settings/provider", () => HttpResponse.json(settingsView)),
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json({ ...trialStatusAvailable, limit: 1, remaining: 1, claimedAttempts: 0 }),
      ),
    );
  });

  it("shows the single real trial as remaining / limit", async () => {
    renderPageWithLocale();
    expect(await screen.findByTestId("trial-quota")).toHaveTextContent("剩余 1 / 1 次真实免费试用");
  });

  it("no longer renders the official samples section", async () => {
    renderPageWithLocale();
    await screen.findByTestId("trial-quota");
    expect(screen.queryByRole("heading", { name: copy.samplesSectionTitle })).toBeNull();
    expect(screen.queryByRole("button", { name: copy.samplesRestoreButton })).toBeNull();
  });
});

describe("settings language toggle", () => {
  beforeEach(() => {
    server.use(
      http.get("/api/v1/settings/provider", () => HttpResponse.json(settingsView)),
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json(trialStatusAvailable),
      ),
    );
  });

  it("renders the language radiogroup with selected state and aria labels", async () => {
    renderPageWithLocale();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    const group = screen.getByRole("radiogroup", { name: copy.languageSectionTitle });
    const chinese = screen.getByRole("radio", { name: copy.languageChineseLabel });
    const english = screen.getByRole("radio", { name: copy.languageEnglishLabel });
    expect(group).toBeInTheDocument();
    expect(chinese).toHaveAttribute("aria-checked", "true");
    expect(english).toHaveAttribute("aria-checked", "false");
  });

  it("switches the current page copy immediately when English is chosen", async () => {
    renderPageWithLocale();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    fireEvent.click(screen.getByRole("radio", { name: copy.languageEnglishLabel }));

    const en = catalogs["en-US"];
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("AI Services & Preferences");
    expect(screen.getByRole("radio", { name: en.languageEnglishLabel })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(document.documentElement.lang).toBe("en-US");
    expect(window.localStorage.getItem("pts-locale")).toBe("en-US");
  });

  it("moves the selection with arrow keys and keeps it within the group", async () => {
    renderPageWithLocale();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    const group = screen.getByRole("radiogroup", { name: copy.languageSectionTitle });
    fireEvent.keyDown(group, { key: "ArrowRight" });

    const en = catalogs["en-US"];
    expect(screen.getByRole("radio", { name: en.languageEnglishLabel })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    // ArrowRight past the last option wraps back to the first.
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: copy.languageChineseLabel })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("moves focus to the newly selected radio on arrow-key navigation (roving tabIndex)", async () => {
    renderPageWithLocale();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    const group = screen.getByRole("radiogroup", { name: copy.languageSectionTitle });
    const chinese = screen.getByRole("radio", { name: copy.languageChineseLabel });
    const english = screen.getByRole("radio", { name: copy.languageEnglishLabel });
    // Only the selected radio is reachable by tab; the rest are skipped.
    expect(chinese).toHaveAttribute("tabindex", "0");
    expect(english).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(group, { key: "ArrowRight" });

    expect(english).toHaveAttribute("aria-checked", "true");
    expect(english).toHaveAttribute("tabindex", "0");
    expect(chinese).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(english);
  });
});

describe("settings trial panel", () => {
  beforeEach(() => {
    server.use(
      http.get("/api/v1/settings/provider", () => HttpResponse.json(settingsView)),
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json(trialStatusAvailable),
      ),
    );
  });

  it("shows the enable button when the trial is available and off", async () => {
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    expect(screen.getByRole("button", { name: copy.trialEnableButton })).toBeVisible();
  });

  it("enables the trial and shows the remaining-quota status plus exit", async () => {
    server.use(
      http.post("/api/v1/settings/provider/trial", () =>
        HttpResponse.json({
          available: true,
          enabled: true,
          claimedAttempts: 0,
          limit: 2,
          remaining: 2,
        }),
      ),
    );
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    fireEvent.click(screen.getByRole("button", { name: copy.trialEnableButton }));

    expect(await screen.findByText("试用模式已开启，还可生成 2 次")).toBeVisible();
    expect(screen.getByRole("button", { name: copy.trialExitButton })).toBeVisible();
  });

  it("shows the exhausted hint when the quota is used up", async () => {
    server.use(
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json({
          available: true,
          enabled: true,
          claimedAttempts: 2,
          limit: 2,
          remaining: 0,
        }),
      ),
    );
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    expect(screen.getByText(copy.trialLimitReached)).toBeVisible();
    expect(screen.getByRole("button", { name: copy.trialExitButton })).toBeVisible();
  });

  it("shows the unavailable hint when the trial resource is missing", async () => {
    server.use(
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json({
          available: false,
          enabled: false,
          claimedAttempts: 0,
          limit: 2,
          remaining: 2,
        }),
      ),
    );
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    expect(screen.getByText(copy.trialUnavailable)).toBeVisible();
    expect(screen.queryByRole("button", { name: copy.trialEnableButton })).toBeNull();
  });

  it("exits the trial via DELETE and restores the enable button", async () => {
    server.use(
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json({
          available: true,
          enabled: true,
          claimedAttempts: 1,
          limit: 2,
          remaining: 1,
        }),
      ),
      http.delete("/api/v1/settings/provider/trial", () =>
        HttpResponse.json({
          available: true,
          enabled: false,
          claimedAttempts: 1,
          limit: 2,
          remaining: 1,
        }),
      ),
    );
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    fireEvent.click(screen.getByRole("button", { name: copy.trialExitButton }));

    expect(
      await screen.findByRole("button", { name: copy.trialEnableButton }),
    ).toBeVisible();
  });
});

describe("settings trial panel (configured user, R-09)", () => {
  beforeEach(() => {
    server.use(
      http.get("/api/v1/settings/provider", () =>
        HttpResponse.json({
          ...settingsView, chatApiKeyConfigured: true, imageApiKeyConfigured: true,
        }),
      ),
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json(trialStatusAvailable),
      ),
    );
  });

  it("shows the priority status and no opt-in button while trial quota remains", async () => {
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    expect(screen.getByText(copy.trialConfiguredPriorityStatus.replace("{remaining}", "2"))).toBeVisible();
    expect(screen.queryByRole("button", { name: copy.trialEnableButton })).toBeNull();
  });

  it("shows the exhausted status when the trial quota is used up", async () => {
    server.use(
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json({
          available: true,
          enabled: false,
          claimedAttempts: 2,
          limit: 2,
          remaining: 0,
        }),
      ),
    );
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    expect(screen.getByText(copy.trialConfiguredExhausted)).toBeVisible();
    expect(screen.queryByRole("button", { name: copy.trialEnableButton })).toBeNull();
  });

  it("shows the personal-service status before enabled trial state", async () => {
    server.use(
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json({
          ...trialStatusAvailable,
          enabled: true,
          remaining: 1,
          providerPreference: "PERSONAL",
        }),
      ),
    );
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    expect(
      screen.getByText(copy.personalPreferenceConfiguredStatus),
    ).toBeVisible();
    expect(
      screen.queryByText(copy.trialEnabledStatus.replace("{remaining}", "1")),
    ).toBeNull();
    expect(
      screen.queryByText(
        copy.trialConfiguredPriorityStatus.replace("{remaining}", "1"),
      ),
    ).toBeNull();
  });

  it("shows the current preference and switches both ways through the PUT API", async () => {
    const preferencePut = vi.fn(async ({ request }: { request: Request }) => {
      const body = (await request.json()) as { mode: string };
      return HttpResponse.json({
        ...trialStatusAvailable,
        providerPreference: body.mode,
      });
    });
    server.use(http.put("/api/v1/settings/provider/trial/preference", preferencePut));
    renderPage();

    await screen.findByDisplayValue("https://yibuapi.com/v1");
    const group = screen.getByRole("radiogroup", { name: copy.trialPreferenceTitle });
    const trialFirst = screen.getByRole("radio", { name: copy.trialFirstPreference });
    const personal = screen.getByRole("radio", { name: copy.personalPreference });
    expect(group).toBeVisible();
    expect(trialFirst).toHaveAttribute("aria-checked", "true");
    expect(personal).toHaveAttribute("aria-checked", "false");

    fireEvent.click(personal);
    await waitFor(() => expect(preferencePut).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("radio", { name: copy.personalPreference })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(preferencePut.mock.calls[0][0].request).toBeInstanceOf(Request);

    fireEvent.click(screen.getByRole("radio", { name: copy.trialFirstPreference }));
    await waitFor(() => expect(preferencePut).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("radio", { name: copy.trialFirstPreference })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});

describe("settings trial panel (personal preference without a key)", () => {
  beforeEach(() => {
    server.use(
      http.get("/api/v1/settings/provider", () => HttpResponse.json(settingsView)),
      http.get("/api/v1/settings/provider/trial", () =>
        HttpResponse.json({
          ...trialStatusAvailable,
          available: false,
          providerPreference: "PERSONAL",
        }),
      ),
    );
  });

  it("asks for personal configuration before unavailable-trial messaging", async () => {
    renderPage();
    await screen.findByDisplayValue("https://yibuapi.com/v1");

    expect(
      screen.getByText(copy.personalPreferenceNeedsConfigurationStatus),
    ).toBeVisible();
    expect(screen.queryByText(copy.trialUnavailable)).toBeNull();
    expect(screen.queryByText(copy.trialLimitReached)).toBeNull();
  });
});
