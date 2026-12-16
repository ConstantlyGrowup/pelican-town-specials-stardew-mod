import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiClient, assetUrl } from "../../api/client";
import { uploadImage } from "../../api/uploadImage";
import type { components } from "../../api/generated/schema";
import { PreviewOptionToggle } from "../../components/PreviewOptionToggle";
import { ToolIcon } from "../draft/pixelStudio/toolIcons";
import { SpecificIcon } from "../../components/ui/GameAssetIcon";
import { useCopy, useLocale } from "../../i18n/locale";

type DraftMode = components["schemas"]["DraftMode"];
type PrecachedSampleView = components["schemas"]["PrecachedSampleView"];

/** The short "Gus recognises it" beat before a 0-Token sample opens. */
export const SAMPLE_REVEAL_MS = 1200;

// The transient upload/create error stores a catalog key so a live message
// re-localizes when the user switches the UI language (M7-T25-I18N-001).
type CreateMessageKey = "uploadHint" | "uploadFailed" | "createFailed" | "sampleFailed";

export function CreateDishPage() {
  const copy = useCopy();
  const locale = useLocale();
  const navigate = useNavigate();
  const [assetId, setAssetId] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const mode: DraftMode = params.get("mode") === "blueprint" ? "BLUEPRINT" : "ASK_GUS";
  const [noteOpen, setNoteOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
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

  async function upload(file?: File) {
    if (!file || busy || revealing) return;
    if (file.size > 20 * 1024 * 1024 ||
        !(file.type ? /^image\/(jpe?g|png|webp)$/i.test(file.type) : /\.(jpe?g|png|webp)$/i.test(file.name))) {
      setError("uploadHint");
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
  const locked = busy || revealing !== null;
  const canSubmit = !locked && (!needsPhoto || assetId !== null);
  const submitLabel = mode === "ASK_GUS" ? copy.createSubmitAskGus : copy.createSubmitBlueprint;

  async function onCreate() {
    if (needsPhoto && !assetId) {
      return;
    }
    setBusy(true);
    setError(null);
    const trimmedContext = needsPhoto ? contextText.trim() : "";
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

  const submit = (
    <button className="btn btn-primary" type="button" onClick={onCreate} disabled={!canSubmit}
      aria-label={busy ? copy.creating : submitLabel}>
      {busy ? copy.creating : submitLabel} →
    </button>
  );
  const photoLabel = needsPhoto ? copy.uploadLabel : copy.uploadOptionalLabel;

  return (
    <main className="create-page">
      <header className="creation-heading">
        <h1>{copy.createTitle}</h1>
        <div className="scene-switch" role="group" aria-label={copy.modeGroupLabel}>
          <button type="button" aria-pressed={needsPhoto} disabled={locked}
            onClick={() => { setParams({ mode: "gus" }, { replace: true }); setError(null); }}>
            <img src="/assets/ui/gus-portrait-2.png" width={44} height={44} alt="" />
            {copy.createAskGus}
          </button>
          <button type="button" aria-pressed={!needsPhoto} disabled={locked}
            onClick={() => { setParams({ mode: "blueprint" }, { replace: true }); setError(null); }}>
            <SpecificIcon name="blueprint" size={36} />
            {copy.createBlueprint}
          </button>
        </div>
      </header>

      <section className={needsPhoto ? "paper-panel gus-tray" : "blueprint-start"}>
        {!needsPhoto && (
          <div className="paper-panel blueprint-start__draw">
            <ToolIcon name="brush" />
            {submit}
          </div>
        )}
        <label
          className="photo-tray"
          data-dragging={dragging}
          onDragOver={(event) => {
            event.preventDefault();
            if (!locked) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void upload(event.dataTransfer.files[0]);
          }}
        >
          <input
            className="visually-hidden"
            aria-label={photoLabel}
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/webp,.png,.jpg,.jpeg,.webp"
            disabled={locked}
            onChange={(event) => {
              void upload(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
          {assetId ? (
            <img src={assetUrl(assetId) ?? undefined} alt={copy.uploadedImageAlt} />
          ) : (
            <svg aria-hidden="true" width="72" height="56" viewBox="0 0 18 14" shapeRendering="crispEdges">
              <path fill="#623621" d="M1 3h4V2h1V1h6v1h1v1h4v1h1v8h-1v1H1v-1H0V4h1Z" />
              <path fill="#f3b551" d="M1 4h5V3h1V2h4v1h1v1h5v8H1Z" />
              <path fill="#bc6237" d="M1 7h16v4H1Z" />
              <path fill="#ffecad" d="M2 4h3v1H2Zm11 0h3v1h-3Z" />
              <path fill="#623621" d="M7 4h4v1h1v1h1v4h-1v1h-1v1H7v-1H6v-1H5V6h1V5h1Z" />
              <path fill="#73a7ac" d="M7 6h1V5h2v1h1v1h1v2h-1v1h-1v1H8v-1H7V9H6V7h1Z" />
              <path fill="#305477" d="M8 7h3v2h-1v1H8Z" />
              <path fill="#fffbe1" d="M7 7h1V6h1v2H7Z" />
            </svg>
          )}
          <strong>{busy ? copy.uploading : assetId ? copy.replacePhoto : photoLabel}</strong>
        </label>
        {needsPhoto && (
          <>
            <div className="tray-actions">
              <PreviewOptionToggle checked={generatePreview} onChange={setGeneratePreview} disabled={locked} />
              <button type="button" className="btn btn-ghost" aria-expanded={noteOpen}
                onClick={() => setNoteOpen(!noteOpen)}>
                {noteOpen ? "−" : "+"} {copy.contextTextLabel}
              </button>
              {submit}
            </div>
            {noteOpen && (
              <textarea
                rows={2}
                className="gus-note"
                aria-label={copy.contextTextLabel}
                value={contextText}
                maxLength={500}
                placeholder={copy.contextTextPlaceholder}
                onChange={(event) => setContextText(event.target.value)}
              />
            )}
          </>
        )}
      </section>
      {error && <div className="status-banner status-error" role="alert">{copy[error]}</div>}
      {needsPhoto && samples.data && samples.data.length > 0 && (
        <section className="paper-panel sample-strip" aria-labelledby="sample-strip-title">
          <div className="sample-strip__heading">
            <h2 id="sample-strip-title">{copy.sampleStripTitle}</h2>
            <span className="status-chip">{copy.zeroToken}</span>
          </div>
          <ul className="sample-strip__list">
            {samples.data.map((sample) => (
              <li key={sample.sampleId}>
                <button
                  type="button"
                  className="sample-card"
                  disabled={locked}
                  aria-label={copy.sampleTryLabel.replace("{name}", sample.displayName)}
                  onClick={() => void onTrySample(sample)}
                >
                  <img src={sample.photoUrl} alt="" loading="lazy" />
                  <span className="sample-card__body">
                    <strong>{sample.displayName}</strong>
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
    </main>
  );
}
