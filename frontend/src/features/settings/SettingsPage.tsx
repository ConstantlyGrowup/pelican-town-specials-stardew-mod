import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type KeyboardEvent } from "react";
import { useForm, useFormState } from "react-hook-form";
import { apiClient } from "../../api/client";
import type { components, paths } from "../../api/generated/schema";
import { useCopy, useLocale, useSetLocale } from "../../i18n/locale";
import type { Language } from "../../i18n/copy";
import {
  createProviderFormSchema,
  fromView,
  toUpdate,
  type ProviderSettingsValues,
} from "./providerForm";

type ProviderKeyStatus = components["schemas"]["ProviderKeyStatus"];
type ProviderChannel =
  paths["/api/v1/settings/provider/keys/{channel}"]["put"]["parameters"]["path"]["channel"];
type TrialStatus = components["schemas"]["TrialStatus"];
const PROVIDER_SETTINGS_QUERY = ["provider-settings"] as const;

// Transient status/error messages store a catalog key so a live message
// re-localizes when the user switches the UI language (M7-T25-I18N-001).
type SettingsMessageKey =
  | "settingsLoadFailed"
  | "settingsSaved"
  | "saveFailed"
  | "deleteFailed"
  | "trialEnableFailed"
  | "trialExitFailed"
  | "trialPreferenceFailed";

export function SettingsPage() {
  const copy = useCopy();
  const locale = useLocale();
  const setLocale = useSetLocale();
  const queryClient = useQueryClient();
  const radioRefs = useRef<(HTMLButtonElement | null)[]>([]);
  // Language names are shown in their own language regardless of the active
  // locale, so they come from the catalog like every other user-visible label.
  const localeOptions: Array<{ value: Language; label: string }> = [
    { value: "zh-CN", label: copy.languageChinese },
    { value: "en-US", label: copy.languageEnglish },
  ];
  const [saveMessage, setSaveMessage] = useState<SettingsMessageKey | null>(null);
  const [loadError, setLoadError] = useState<SettingsMessageKey | null>(null);
  const chatKeyInput = useRef<HTMLInputElement>(null);
  const imageKeyInput = useRef<HTMLInputElement>(null);
  const keyInputs = { chat: chatKeyInput, image: imageKeyInput };
  const [updatedKeyStatus, setUpdatedKeyStatus] = useState<
    Partial<Record<ProviderChannel, boolean>>
  >({});
  const [keyMessages, setKeyMessages] = useState<
    Partial<Record<ProviderChannel, SettingsMessageKey>>
  >({});
  const [keyBusy, setKeyBusy] = useState(false);
  const [reuseSavedChatKey, setReuseSavedChatKey] = useState(false);
  // `null` means "still loading or the trial status endpoint failed"; the
  // panel simply stays quiet so a transient network failure never crashes the
  // Settings page or masks the personal provider form.
  const [trialStatus, setTrialStatus] = useState<TrialStatus | null>(null);
  const [trialMessage, setTrialMessage] = useState<SettingsMessageKey | null>(null);
  const [preferenceBusy, setPreferenceBusy] = useState(false);

  const form = useForm<ProviderSettingsValues>({
    defaultValues: {
      chatBaseUrl: "",
      imageBaseUrl: "",
      visionModel: "",
      textModel: "",
      imageModel: "",
      chatTimeoutSeconds: 120,
      imageTimeoutSeconds: 300,
      maxAutomaticRetries: 2,
    },
  });
  const { register, handleSubmit, reset, setError, clearErrors, getValues, setValue } =
    form;
  const formState = useFormState({ control: form.control });

  const { data: providerSettings } = useQuery({
    queryKey: PROVIDER_SETTINGS_QUERY,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings/provider");
      if (error || !data) {
        setLoadError("settingsLoadFailed");
        throw new Error("load failed");
      }
      setLoadError(null);
      reset(fromView(data));
      return data;
    },
  });
  const chatKeyConfigured = updatedKeyStatus.chat ?? providerSettings?.chatApiKeyConfigured ?? false;
  const imageKeyConfigured = updatedKeyStatus.image ?? providerSettings?.imageApiKeyConfigured ?? false;
  const personalConfigured =
    chatKeyConfigured &&
    imageKeyConfigured &&
    Boolean(
      providerSettings?.visionModel.trim() &&
      providerSettings.textModel.trim() &&
      providerSettings.imageModel.trim(),
    );

  useQuery({
    queryKey: ["trial-status"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings/provider/trial");
      if (error || !data) {
        setTrialStatus(null);
        throw new Error("trial status load failed");
      }
      setTrialStatus(data);
      return data;
    },
  });

  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreResult, setRestoreResult] = useState<
    { dishes: number; menus: number } | "failed" | null
  >(null);

  // Tech Pack T5B: bring back the official Star9ucks & KuTea samples on request.
  async function onRestoreSamples() {
    setRestoreBusy(true);
    setRestoreResult(null);
    const { data, error } = await apiClient.POST("/api/v1/onboarding/restore-samples", {
      body: { language: locale },
    });
    setRestoreBusy(false);
    if (error || !data) {
      setRestoreResult("failed");
      return;
    }
    setRestoreResult({ dishes: data.restoredDishCount, menus: data.restoredMenuCount });
    void queryClient.invalidateQueries({ queryKey: ["cookbook"] });
    void queryClient.invalidateQueries({ queryKey: ["menus"] });
  }

  async function onEnableTrial() {
    const { data, error } = await apiClient.POST("/api/v1/settings/provider/trial");
    if (error || !data) {
      setTrialMessage("trialEnableFailed");
      return;
    }
    setTrialStatus(data);
    setTrialMessage(null);
  }

  async function onExitTrial() {
    const { data, error } = await apiClient.DELETE("/api/v1/settings/provider/trial");
    if (error || !data) {
      setTrialMessage("trialExitFailed");
      return;
    }
    setTrialStatus(data);
    setTrialMessage(null);
  }

  async function onSetPreference(mode: TrialStatus["providerPreference"]) {
    setPreferenceBusy(true);
    const { data, error } = await apiClient.PUT(
      "/api/v1/settings/provider/trial/preference",
      { body: { mode } },
    );
    setPreferenceBusy(false);
    if (error || !data) {
      setTrialMessage("trialPreferenceFailed");
      return;
    }
    setTrialStatus(data);
    setTrialMessage(null);
  }

  function onLocaleKeyDown(event: KeyboardEvent<HTMLElement>) {
    const currentIndex = localeOptions.findIndex((option) => option.value === locale);
    const lastIndex = localeOptions.length - 1;
    let nextIndex: number;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowUp":
        nextIndex = currentIndex <= 0 ? lastIndex : currentIndex - 1;
        break;
      case "ArrowRight":
      case "ArrowDown":
        nextIndex = currentIndex >= lastIndex ? 0 : currentIndex + 1;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = lastIndex;
        break;
      default:
        return;
    }
    event.preventDefault();
    setLocale(localeOptions[nextIndex].value);
    radioRefs.current[nextIndex]?.focus();
  }

  async function onSave(values: ProviderSettingsValues) {
    const parsed = createProviderFormSchema(copy).safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof ProviderSettingsValues | undefined;
        if (field) {
          setError(field, { type: "manual", message: issue.message });
        }
      }
      return;
    }
    clearErrors();
    const { data, error } = await apiClient.PUT("/api/v1/settings/provider", {
      body: toUpdate(parsed.data),
    });
    if (error || !data) {
      setSaveMessage("saveFailed");
      return;
    }
    reset(fromView(data));
    queryClient.setQueryData(PROVIDER_SETTINGS_QUERY, data);
    setUpdatedKeyStatus({});
    setSaveMessage("settingsSaved");
    // Saving personal provider params auto-exits trial mode (T30-TRIAL-004).
    await queryClient.invalidateQueries({ queryKey: ["trial-status"] });
  }

  function onReuseChatSettings() {
    setValue("imageBaseUrl", getValues("chatBaseUrl"), { shouldDirty: true });
    clearErrors("imageBaseUrl");
    const typedKey = chatKeyInput.current?.value.trim() ?? "";
    const useStoredKey = !typedKey && chatKeyConfigured;
    if (imageKeyInput.current && (typedKey || useStoredKey)) {
      imageKeyInput.current.value = typedKey;
    }
    setReuseSavedChatKey(useStoredKey);
    setKeyMessages((previous) => ({ ...previous, image: undefined }));
  }

  function updateKeyStatus(channel: ProviderChannel, status: ProviderKeyStatus) {
    setUpdatedKeyStatus((previous) => ({ ...previous, [channel]: status.apiKeyConfigured }));
    setKeyMessages((previous) => ({ ...previous, [channel]: "settingsSaved" }));
  }

  async function onSaveKey(channel: ProviderChannel) {
    const input = keyInputs[channel].current;
    const keyValue = input?.value ?? "";
    const copyStoredKey = channel === "image" && reuseSavedChatKey && !keyValue;
    if (keyBusy || (!keyValue.trim() && !copyStoredKey)) {
      return;
    }
    setKeyBusy(true);
    try {
      const { data, error } = copyStoredKey
        ? await apiClient.POST("/api/v1/settings/provider/keys/image/reuse-chat")
        : await apiClient.PUT("/api/v1/settings/provider/keys/{channel}", {
            params: { path: { channel } },
            body: { apiKey: keyValue },
          });
      if (error || !data) {
        setKeyMessages((previous) => ({ ...previous, [channel]: "saveFailed" }));
        return;
      }
      updateKeyStatus(channel, data);
      if (input && input.value === keyValue) {
        input.value = "";
      }
      if (channel === "image") {
        setReuseSavedChatKey(false);
      }
      await queryClient.invalidateQueries({ queryKey: ["trial-status"] });
    } catch {
      setKeyMessages((previous) => ({ ...previous, [channel]: "saveFailed" }));
    } finally {
      setKeyBusy(false);
    }
  }

  async function onDeleteKey(channel: ProviderChannel) {
    setKeyBusy(true);
    try {
      const { data, error } = await apiClient.DELETE("/api/v1/settings/provider/keys/{channel}", {
        params: { path: { channel } },
      });
      if (error || !data) {
        setKeyMessages((previous) => ({ ...previous, [channel]: "deleteFailed" }));
        return;
      }
      updateKeyStatus(channel, data);
      setReuseSavedChatKey(false);
    } catch {
      setKeyMessages((previous) => ({ ...previous, [channel]: "deleteFailed" }));
    } finally {
      setKeyBusy(false);
    }
  }

  const channels = [
    {
      channel: "chat",
      title: copy.chatChannelTitle,
      fields: [
        ["chatBaseUrl", copy.chatBaseUrlLabel, "url"],
        ["visionModel", copy.visionModelLabel, "text"],
        ["textModel", copy.textModelLabel, "text"],
        ["chatTimeoutSeconds", copy.chatTimeoutLabel, "number"],
      ],
      keyConfigured: chatKeyConfigured,
      keyLabel: copy.chatApiKeyLabel,
      saveLabel: copy.saveChatApiKey,
      deleteLabel: copy.deleteChatApiKey,
    },
    {
      channel: "image",
      title: copy.imageChannelTitle,
      fields: [
        ["imageBaseUrl", copy.imageBaseUrlLabel, "url"],
        ["imageModel", copy.imageModelLabel, "text"],
        ["imageTimeoutSeconds", copy.imageTimeoutLabel, "number"],
      ],
      keyConfigured: imageKeyConfigured,
      keyLabel: copy.imageApiKeyLabel,
      saveLabel: copy.saveImageApiKey,
      deleteLabel: copy.deleteImageApiKey,
    },
  ] as const;

  function renderField(name: keyof ProviderSettingsValues, label: string, type: string) {
    const error = formState.errors[name]?.message;
    return (
      <div className="field" key={name}>
        <label htmlFor={name}>{label}</label>
        <input
          id={name}
          type={type}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${name}-error` : undefined}
          {...register(name, { valueAsNumber: type === "number" })}
        />
        {error && <span id={`${name}-error`} className="error" role="alert">{error}</span>}
      </div>
    );
  }

  return (
    <main className="settings-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">{copy.eyebrowSettings}</p>
          <h1>{copy.settingsTitle}</h1>
          <p className="page-subtitle">{copy.settingsSubtitle}</p>
        </div>
        <span className="settings-mark" aria-hidden="true">⚙</span>
      </div>
      {loadError && <div className="status-banner status-error">{copy[loadError]}</div>}

      <form onSubmit={handleSubmit(onSave)} noValidate>
        {channels.map(({
          channel, title, fields, keyConfigured, keyLabel, saveLabel, deleteLabel,
        }) => {
          const keyId = `${channel}ApiKey`;
          const keyMessage = keyMessages[channel];
          const copyStoredKeyOnSave = channel === "image" && reuseSavedChatKey;
          return (
            <section
              key={channel}
              className="paper-panel settings-channel"
              aria-labelledby={`${channel}-channel-title`}
            >
              <div className="panel-section-heading">
                <h2 id={`${channel}-channel-title`}>{title}</h2>
              </div>
              {channel === "image" && (
                <button
                  className="btn btn-ghost settings-reuse-button"
                  type="button"
                  onClick={onReuseChatSettings}
                  disabled={keyBusy || formState.isSubmitting}
                >
                  {copy.reuseChatSettings}
                </button>
              )}
              <div className="settings-form">
                {fields.map(([name, label, type]) => renderField(name, label, type))}
              </div>
              <div className="field settings-key-field">
                <label htmlFor={keyId}>{keyLabel}</label>
                <span
                  id={`${keyId}-status`}
                  className={`settings-key-status${keyConfigured ? " is-configured" : ""}`}
                >
                  {keyConfigured ? copy.apiKeyConfigured : copy.apiKeyNotConfigured}
                </span>
                <input
                  id={keyId}
                  type="password"
                  ref={keyInputs[channel]}
                  placeholder={copy.apiKeyPlaceholder}
                  autoComplete="new-password"
                  aria-describedby={
                    `${keyId}-status${copyStoredKeyOnSave ? " image-key-reuse-status" : ""}`
                  }
                  onChange={() => {
                    if (channel === "image") setReuseSavedChatKey(false);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      if (!formState.isSubmitting) void onSaveKey(channel);
                    }
                  }}
                />
              </div>
              {copyStoredKeyOnSave && (
                <p id="image-key-reuse-status" role="status">{copy.reuseChatKeyPending}</p>
              )}
              {keyMessage && <p role="status">{copy[keyMessage]}</p>}
              <div className="settings-key-actions">
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => void onSaveKey(channel)}
                  disabled={keyBusy || formState.isSubmitting}
                >
                  {saveLabel}
                </button>
                <button
                  className="btn btn-danger"
                  type="button"
                  onClick={() => void onDeleteKey(channel)}
                  disabled={keyBusy || formState.isSubmitting}
                >
                  {deleteLabel}
                </button>
              </div>
            </section>
          );
        })}
        <div className="paper-panel settings-provider-actions">
          {renderField("maxAutomaticRetries", copy.maxRetriesLabel, "number")}
          {saveMessage && <p role="status">{copy[saveMessage]}</p>}
          <button
            className="btn btn-primary"
            type="submit"
            disabled={formState.isSubmitting || keyBusy}
          >
            {copy.saveSettings}
          </button>
        </div>
      </form>

      <section
        className="paper-panel settings-language-panel"
        aria-labelledby="language-section-title"
      >
        <div className="panel-section-heading">
          <div>
            <p className="eyebrow">{copy.eyebrowLanguage}</p>
            <h2 id="language-section-title">{copy.languageSectionTitle}</h2>
          </div>
          <span className="field-counter">{copy.localOnly}</span>
        </div>
        <p className="settings-language-description">{copy.languageSectionDescription}</p>
        <div
          className="language-toggle"
          role="radiogroup"
          aria-label={copy.languageSectionTitle}
          onKeyDown={onLocaleKeyDown}
        >
          {localeOptions.map((option, index) => {
            const selected = option.value === locale;
            const label =
              option.value === "zh-CN" ? copy.languageChineseLabel : copy.languageEnglishLabel;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={label}
                tabIndex={selected ? 0 : -1}
                className={`btn ${selected ? "btn-primary" : "btn-ghost"}`}
                onClick={() => setLocale(option.value)}
                ref={(element) => {
                  radioRefs.current[index] = element;
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </section>

      <section
        className="paper-panel settings-trial-panel"
        aria-labelledby="trial-section-title"
      >
        <div className="panel-section-heading">
          <div>
            <p className="eyebrow">{copy.eyebrowTrial}</p>
            <h2 id="trial-section-title">{copy.trialSectionTitle}</h2>
          </div>
          {trialStatus && <span className="field-counter">{copy.localOnly}</span>}
        </div>
        <p className="settings-trial-description">{copy.trialSectionDescription}</p>
        {trialStatus && (
          <>
            <p className="settings-trial-quota" data-testid="trial-quota">
              {copy.trialQuotaLine
                .replace("{remaining}", String(trialStatus.remaining))
                .replace("{limit}", String(trialStatus.limit))}
            </p>
            <div className="settings-provider-preference">
              <div>
                <h3>{copy.trialPreferenceTitle}</h3>
                <p>{copy.trialPreferenceDescription}</p>
              </div>
              <div
                className="language-toggle provider-preference-toggle"
                role="radiogroup"
                aria-label={copy.trialPreferenceTitle}
              >
                {([
                  ["TRIAL_FIRST", copy.trialFirstPreference],
                  ["PERSONAL", copy.personalPreference],
                ] as const).map(([mode, label]) => {
                  const selected =
                    (trialStatus.providerPreference ?? "TRIAL_FIRST") === mode;
                  return (
                    <button
                      key={mode}
                      className={`btn ${selected ? "btn-primary" : "btn-ghost"}`}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => void onSetPreference(mode)}
                      disabled={preferenceBusy || selected}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="settings-trial-controls">
              {(trialStatus.providerPreference ?? "TRIAL_FIRST") === "PERSONAL" ? (
                <p
                  className={`status-banner ${
                    personalConfigured ? "status-info" : "status-warning"
                  }`}
                  role="status"
                >
                  {personalConfigured
                    ? copy.personalPreferenceConfiguredStatus
                    : copy.personalPreferenceNeedsConfigurationStatus}
                </p>
              ) : !trialStatus.available ? (
              <p className="status-banner status-warning" role="status">
                {copy.trialUnavailable}
              </p>
            ) : trialStatus.enabled ? (
              <>
                <p className="status-banner status-error" role="status">
                  {trialStatus.remaining > 0
                    ? copy.trialEnabledStatus.replace(
                        "{remaining}",
                        String(trialStatus.remaining),
                      )
                    : copy.trialLimitReached}
                </p>
                <button className="btn btn-ghost" type="button" onClick={onExitTrial}>
                  {copy.trialExitButton}
                </button>
              </>
            ) : personalConfigured ? (
              <p className="status-banner status-info" role="status">
                {trialStatus.remaining > 0
                  ? copy.trialConfiguredPriorityStatus.replace(
                      "{remaining}",
                      String(trialStatus.remaining),
                    )
                  : copy.trialConfiguredExhausted}
              </p>
            ) : (
              <button className="btn btn-primary" type="button" onClick={onEnableTrial}>
                {copy.trialEnableButton}
              </button>
            )}
            </div>
          </>
        )}
        {trialMessage && <p role="status">{copy[trialMessage]}</p>}
      </section>

      <section
        className="paper-panel settings-samples-panel"
        aria-labelledby="samples-section-title"
      >
        <div className="panel-section-heading">
          <div>
            <p className="eyebrow">{copy.eyebrowSamples}</p>
            <h2 id="samples-section-title">{copy.samplesSectionTitle}</h2>
          </div>
        </div>
        <p>{copy.samplesSectionDescription}</p>
        <button
          className="btn"
          type="button"
          disabled={restoreBusy}
          onClick={() => void onRestoreSamples()}
        >
          {restoreBusy ? copy.samplesRestoring : copy.samplesRestoreButton}
        </button>
        {restoreResult && (
          <p className="status-banner status-info" role="status">
            {restoreResult === "failed"
              ? copy.samplesRestoreFailed
              : restoreResult.dishes + restoreResult.menus === 0
                ? copy.samplesNothingToRestore
                : copy.samplesRestored
                    .replace("{dishes}", String(restoreResult.dishes))
                    .replace("{menus}", String(restoreResult.menus))}
          </p>
        )}
      </section>
    </main>
  );
}
