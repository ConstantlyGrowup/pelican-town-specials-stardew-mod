import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient, assetUrl } from "../../api/client";
import { uploadImage } from "../../api/uploadImage";
import type { components } from "../../api/generated/schema";
import { PreviewOptionToggle } from "../../components/PreviewOptionToggle";
import { SpecificIcon } from "../../components/ui/GameAssetIcon";
import { useCopy, useLocale } from "../../i18n/locale";

type DraftMode = components["schemas"]["DraftMode"];
type PrecachedSampleView = components["schemas"]["PrecachedSampleView"];

/** The short "Gus recognises it" beat before a 0-Token sample opens. */
export const SAMPLE_REVEAL_MS = 1200;

// The transient upload/create error stores a catalog key so a live message
// re-localizes when the user switches the UI language (M7-T25-I18N-001).
type CreateMessageKey = "uploadFailed" | "createFailed" | "sampleFailed";

export function CreateDishPage() {
  const copy = useCopy();
  const locale = useLocale();
  const navigate = useNavigate();
  const [assetId, setAssetId] = useState<string | null>(null);
  const [mode, setMode] = useState<DraftMode>("ASK_GUS");
  const [generatePreview, setGeneratePreview] = useState(false);
  const [contextText, setContextText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CreateMessageKey | null>(null);
  const [revealing, setRevealing] = useState<PrecachedSampleView | null>(null);

  const samples = useQuery({
    queryKey: ["precached-samples", locale],
    queryFn: async (): Promise<PrecachedSampleView[]> => {
      const { data, error: loadError } = await apiClient.GET("/api/v1/onboarding/precached-samples", {
        params: { query: { language: locale } },
      });
      if (loadError || !data) throw new Error("samples unavailable");
      return data.items;
    },
    staleTime: Infinity,
  });

  // Tech Pack T5B: a pre-baked real dish, 0 provider calls and no trial use.
  async function onTrySample(sample: PrecachedSampleView) {
    setRevealing(sample);
    setError(null);
    const pause = new Promise((resolve) => window.setTimeout(resolve, SAMPLE_REVEAL_MS));
    const { data, error: sampleError } = await apiClient.POST(
      "/api/v1/onboarding/precached-samples/{sample_id}/create-draft",
      {
        params: { path: { sample_id: sample.sampleId } },
        body: { language: locale, generatePreview },
      },
    );
    await pause;
    if (sampleError || !data) {
      setRevealing(null);
      setError("sampleFailed");
      return;
    }
    navigate(`/drafts/${data.draftId}`);
  }

  async function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const asset = await uploadImage(file);
      setAssetId(asset.assetId);
    } catch {
      setError("uploadFailed");
    } finally {
      setBusy(false);
    }
  }

  // Tech Pack T4D: a blueprint may start without a photo (pixel icon only).
  const needsPhoto = mode === "ASK_GUS";
  const canSubmit = !busy && (!needsPhoto || assetId !== null);
  const submitLabel = mode === "ASK_GUS" ? copy.createSubmitAskGus : copy.createSubmitBlueprint;

  async function onCreate() {
    if (needsPhoto && !assetId) {
      return;
    }
    setBusy(true);
    setError(null);
    const trimmedContext = contextText.trim();
    const { data, error: createError } = await apiClient.POST("/api/v1/drafts", {
      body: {
        mode,
        language: locale,
        source: {
          originalImageAssetId: assetId ?? null,
          contextText: trimmedContext ? trimmedContext : undefined,
        },
      },
    });
    setBusy(false);
    if (createError || !data) {
      setError("createFailed");
      return;
    }
    // Ask Gus starts generating as soon as the draft page opens.
    navigate(
      `/drafts/${data.draftId}`,
      mode === "ASK_GUS" ? { state: { generatePreview, autoStart: true } } : undefined,
    );
  }

  return (
    <main className="create-page">
      <div className="page-header">
        <div>
          <p className="eyebrow">{copy.eyebrowNewRecipe}</p>
          <h1>{copy.createTitle}</h1>
        </div>
        <p className="page-subtitle">{copy.createSubtitle}</p>
      </div>
      {samples.data && samples.data.length > 0 && (
        <section className="paper-panel sample-strip" aria-labelledby="sample-strip-title">
          <div className="sample-strip__heading">
            <h2 id="sample-strip-title">{copy.sampleStripTitle}</h2>
            <p className="hint">{copy.sampleStripHint}</p>
          </div>
          <ul className="sample-strip__list">
            {samples.data.map((sample) => (
              <li key={sample.sampleId}>
                <button
                  type="button"
                  className="sample-card"
                  disabled={busy || revealing !== null}
                  aria-label={copy.sampleTryLabel.replace("{name}", sample.displayName)}
                  onClick={() => void onTrySample(sample)}
                >
                  <img src={sample.photoUrl} alt="" loading="lazy" />
                  <span className="sample-card__body">
                    <strong>{sample.displayName}</strong>
                    <small>{sample.categoryLabel}</small>
                    <span className="sample-card__cta">{copy.sampleTryButton}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {revealing && (
        <div className="sample-reveal" role="status" aria-live="polite">
          <div className="sample-reveal__card">
            <img src="/assets/ui/gus-portrait-2.png" alt="" />
            <span className="sample-reveal__badge">{copy.sampleRevealBadge}</span>
            <strong>{revealing.displayName}</strong>
            <span>{copy.sampleRevealMessage}</span>
          </div>
        </div>
      )}
      <section className="paper-panel upload-layout">
        <div>
          <div className={`upload-slot${assetId ? " has-image" : ""}`}>
            {assetId && assetUrl(assetId) ? (
              <img src={assetUrl(assetId) ?? undefined} alt={copy.uploadedImageAlt} />
            ) : (
              <div className="upload-placeholder">
                <span className="upload-placeholder__mark" aria-hidden="true">+</span>
                <strong>{mode === "BLUEPRINT" ? copy.uploadOptionalLabel : copy.uploadLabel}</strong>
                <small>{copy.uploadHint}</small>
              </div>
            )}
            <label className="btn btn-secondary upload-action" htmlFor="dishPhoto">
              {busy ? copy.uploading : assetId ? copy.replacePhoto : copy.selectImage}
            </label>
          </div>
          <input
            id="dishPhoto"
            className="visually-hidden"
            aria-label={copy.uploadLabel}
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/webp,.png,.jpg,.jpeg,.webp"
            onChange={onFileChange}
          />
          {assetId && <p className="status-banner status-success" role="status">{copy.uploadComplete}</p>}
        </div>

        <div className="upload-form">
          <div className="page-header page-header-compact">
            <div>
              <p className="eyebrow">{copy.eyebrowChoosePath}</p>
              <h2>{copy.choosePathTitle}</h2>
            </div>
            <span className="field-counter" data-testid="source-badge">
              {assetId ? copy.sourceReady : mode === "BLUEPRINT" ? copy.pixelOnlyReady : copy.waitingForPhoto}
            </span>
          </div>
          <div className="mode-choice-row" role="group" aria-label={copy.modeGroupLabel}>
            <button
              type="button"
              className="mode-choice"
              aria-pressed={mode === "ASK_GUS"}
              aria-label={copy.createAskGus}
              onClick={() => setMode("ASK_GUS")}
            >
              <span className="mode-choice__icon mode-choice__icon--portrait" aria-hidden="true">
                <img src="/assets/ui/gus-portrait-2.png" alt="" />
              </span>
              <span>
                <strong>{copy.createAskGus}</strong>
                <small>{copy.askGusChoiceText}</small>
              </span>
            </button>
            <button
              type="button"
              className="mode-choice blueprint-choice"
              aria-pressed={mode === "BLUEPRINT"}
              aria-label={copy.createBlueprint}
              onClick={() => setMode("BLUEPRINT")}
            >
              <span className="mode-choice__icon" aria-hidden="true">
                <SpecificIcon name="blueprint" size={28} />
              </span>
              <span>
                <strong>{copy.createBlueprint}</strong>
                <small>{copy.blueprintChoiceText}</small>
              </span>
            </button>
          </div>
          {mode === "BLUEPRINT" && (
            <div className="status-banner status-warning">
              <span className="status-icon" aria-hidden="true">!</span>
              <span>{copy.blueprintFromOriginalOnly}</span>
            </div>
          )}
          {mode === "BLUEPRINT" && !assetId && (
            <p className="hint pixel-only-hint">{copy.blueprintPixelOnlyHint}</p>
          )}
          {mode === "ASK_GUS" && (
            <PreviewOptionToggle
              checked={generatePreview}
              onChange={setGeneratePreview}
              disabled={busy}
            />
          )}

          <div className="field">
            <label htmlFor="contextText">{copy.contextTextLabel}</label>
            <textarea
              id="contextText"
              value={contextText}
              maxLength={500}
              placeholder={copy.contextTextPlaceholder}
              onChange={(event) => setContextText(event.target.value)}
            />
            <span className="field-counter">{contextText.length} / 500</span>
          </div>

          {error && <div className="status-banner status-error">{copy[error]}</div>}
          <div className="action-row">
            <button
              className="btn btn-primary"
              type="button"
              onClick={onCreate}
              disabled={!canSubmit}
              aria-label={busy ? copy.creating : submitLabel}
            >
              {busy ? copy.creating : submitLabel} →
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
