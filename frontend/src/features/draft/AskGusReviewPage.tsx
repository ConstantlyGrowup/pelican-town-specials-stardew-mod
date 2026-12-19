import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { apiClient, getCsrfToken } from "../../api/client";
import { isSupportedPhoto, uploadImage } from "../../api/uploadImage";
import { DishVisuals } from "../../components/DishVisuals";
import { PreviewOptionToggle } from "../../components/PreviewOptionToggle";
import { GameObjectIcon } from "../../components/ui/GameAssetIcon";
import { PixelModal } from "../../components/ui/PixelModal";
import type { components } from "../../api/generated/schema";
import { useCopy } from "../../i18n/locale";
import { FishingWaitingSection, type GenerationOutcome } from "../fishing/FishingWaitingSection";
import { GenerationError } from "../generation/GenerationError";
import { GenerationProgress } from "../generation/GenerationProgress";
import { GenerationTimingBadge } from "../generation/GenerationTimingBadge";
import { TrialUsageBadge } from "../generation/TrialUsageBadge";
import { useGeneration } from "../generation/useGeneration";
import { ParchmentSkeleton } from "../../components/ui/ParchmentSkeleton";
import { useCheckAchievements } from "../achievements/useAchievementWatcher";

type DraftView = components["schemas"]["DraftView"];

/**
 * Ask Gus review page. A REVIEWABLE draft offers exactly three operations:
 * accept (archive), full regeneration, and reject (discard). The blueprint
 * entry lives in the homepage create flow only. There are no partial visual
 * regeneration actions. A full regeneration keeps the previous REVIEWABLE
 * result on screen; failure restores it with an inline error and a retry entry.
 */
// The transient action error stores a catalog key so a live message
// re-localizes when the user switches the UI language (M7-T25-I18N-001).
type ReviewMessageKey =
  | "uploadHint"
  | "uploadFailed"
  | "archiveFailed"
  | "discardFailed"
  | "providerPreferenceFailed";

export function AskGusReviewPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const copy = useCopy();
  const navigate = useNavigate();
  const { state: createChoice, pathname } = useLocation();
  const initialPreview = createChoice?.generatePreview === true;
  // Tech Pack T4D: /create hands over with autoStart so Gus starts right away.
  const autoStart = createChoice?.autoStart === true;
  const autoStartedDraftRef = useRef<string | null>(null);
  const [startPreview, setStartPreview] = useState(initialPreview);
  const queryClient = useQueryClient();
  const checkAchievements = useCheckAchievements();
  const [busy, setBusy] = useState(false);
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const [actionError, setActionError] = useState<ReviewMessageKey | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  // M13 Task 59: the optional instruction for the next full regeneration. It
  // is restored from the latest FAILED attempt (refresh / failed round) and
  // cleared when a round starts without one.
  const [regenerationInstructions, setRegenerationInstructions] = useState("");
  const [regenerationPreview, setRegenerationPreview] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  const query = useQuery({
    queryKey: ["draft", draftId],
    queryFn: async (): Promise<DraftView> => {
      const { data, error } = await apiClient.GET("/api/v1/drafts/{draft_id}", {
        params: { path: { draft_id: draftId ?? "" } },
      });
      if (error || !data) {
        throw new Error("load failed");
      }
      return data;
    },
    enabled: Boolean(draftId),
  });

  const generation = useGeneration({
    draftId: draftId ?? "",
    running:
      query.data?.status === "GENERATING" ||
      query.data?.status === "REGENERATING",
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["draft", draftId] });
    },
  });

  // Restore a failed round's instruction after a refresh or page nav: the
  // persisted attempt snapshot is the only source that survives a remount.
  // The restore happens only while the page is idle so a user's in-progress
  // typing or a running round is never overwritten.
  const savedInstructions = generation.regenerationInstructions;
  const restoredRoundRef = useRef(false);
  const startedRoundDraftRef = useRef<string | null>(null);
  useEffect(() => {
    if (restoredRoundRef.current) {
      return;
    }
    if (
      draftId &&
      savedInstructions &&
      (generation.phase === "idle" ||
        generation.phase === "error" ||
        generation.phase === "cancelled") &&
      generation.attemptId
    ) {
      setRegenerationInstructions(savedInstructions);
      restoredRoundRef.current = true;
    }
  }, [draftId, savedInstructions, generation.phase, generation.attemptId]);

  useEffect(() => {
    if (
      generation.phase === "success" &&
      startedRoundDraftRef.current === (draftId ?? null)
    ) {
      // A completed round has consumed its one-shot instruction. Leaving it
      // in the controlled textarea would silently reuse it on the next
      // explicit full regeneration.
      setRegenerationInstructions("");
      setRegenerationPreview(false);
      startedRoundDraftRef.current = null;
      restoredRoundRef.current = true;
    }
  }, [draftId, generation.phase]);

  // A failed round rolls the draft back server-side (FAILED / previous result):
  // refetch it so the status chip and the retry entries match.
  const failedAttempt = generation.phase === "error" ? (generation.attemptId ?? "unknown") : null;
  useEffect(() => {
    if (failedAttempt && draftId) {
      void queryClient.invalidateQueries({ queryKey: ["draft", draftId] });
    }
  }, [failedAttempt, draftId, queryClient]);

  // Start the generation the create page asked for, exactly once: the ref
  // guards StrictMode's double effects, and replacing the history entry drops
  // the autoStart flag so a refresh never starts (or bills) a second round.
  const loadedStatus = query.data?.status;
  useEffect(() => {
    if (!autoStart || !draftId || loadedStatus !== "DRAFT" || generation.phase !== "idle") {
      return;
    }
    if (autoStartedDraftRef.current === draftId) {
      return;
    }
    autoStartedDraftRef.current = draftId;
    navigate(pathname, { replace: true, state: { generatePreview: initialPreview } });
    generation.begin(undefined, initialPreview);
  }, [autoStart, draftId, loadedStatus, generation, initialPreview, navigate, pathname]);

  function onRegenerate() {
    const instructions = regenerationInstructions.trim();
    startedRoundDraftRef.current = draftId ?? null;
    generation.restart(instructions || undefined, regenerationPreview);
    // This round owns its instruction from now on: do not re-restore an old
    // failed attempt's wording when the new round finishes.
    restoredRoundRef.current = true;
  }

  async function setPersonalPreference(): Promise<boolean> {
    setPreferenceBusy(true);
    setActionError(null);
    const { data, error } = await apiClient.PUT(
      "/api/v1/settings/provider/trial/preference",
      { body: { mode: "PERSONAL" } },
    );
    setPreferenceBusy(false);
    if (error || !data) {
      setActionError("providerPreferenceFailed");
      return false;
    }
    return true;
  }

  function retryCurrentRound() {
    const instructions =
      regenerationInstructions.trim() ||
      generation.regenerationInstructions.trim();
    // Keep the same checkpoint after a recoverable provider failure. The
    // explicit full-regenerate action below remains the restart=true path.
    startedRoundDraftRef.current = draftId ?? null;
    generation.begin(
      instructions || undefined,
      generation.generatePreview ?? initialPreview,
    );
    restoredRoundRef.current = true;
  }

  async function onTakeoverPersonal() {
    if (await setPersonalPreference()) {
      retryCurrentRound();
    }
  }

  async function onConfigurePersonal() {
    if (await setPersonalPreference()) {
      navigate("/settings");
    }
  }

  /** Retry a failed round with the same wording (empty keeps old behavior). */
  function onRetry() {
    if (generation.phase === "error" || generation.phase === "cancelled") {
      retryCurrentRound();
      return;
    }
    generation.begin(undefined, initialPreview);
  }

  async function onArchive() {
    setBusy(true);
    setActionError(null);
    const { data, error } = await apiClient.POST(
      "/api/v1/drafts/{draft_id}/archive",
      {
        params: {
          path: { draft_id: draftId ?? "" },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
      },
    );
    setBusy(false);
    if (error || !data) {
      setActionError("archiveFailed");
      return;
    }
    void checkAchievements();
    navigate(`/cookbook/${data.dishId}`);
  }

  async function onConfirmDiscard() {
    setConfirmingDiscard(false);
    setBusy(true);
    setActionError(null);
    const headers: Record<string, string> = {};
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      headers["X-PTS-CSRF"] = csrfToken;
    }
    const response = await fetch(
      `/api/v1/drafts/${encodeURIComponent(draftId ?? "")}/discard`,
      { method: "POST", credentials: "same-origin", headers },
    );
    setBusy(false);
    if (!response.ok) {
      setActionError("discardFailed");
      return;
    }
    navigate("/");
  }

  if (query.isLoading) {
    return (
      <ParchmentSkeleton title={copy.askGusReviewTitle} />
    );
  }

  if (query.isError || !query.data) {
    return (
      <main>
        <h1>{copy.draftNotFound}</h1>
      </main>
    );
  }

  const draft = query.data;
  const streaming = generation.phase === "streaming";
  // Initial generation is reachable from DRAFT/READY; a FAILED draft uses the
  // normal default begin path so the backend can resume a compatible checkpoint
  // or start a new INITIAL attempt. A terminal ARCHIVED/DISCARDED draft offers
  // no generation entry.
  const canGenerate =
    draft.status === "DRAFT" ||
    draft.status === "READY" ||
    draft.status === "FAILED";
  const canRetry = canGenerate || draft.status === "REVIEWABLE";
  // A stream that already settled outranks a draft snapshot that has not been
  // refetched yet (T4D: otherwise a failed round still reads as "running").
  const streamSettled =
    generation.phase === "error" || generation.phase === "success" || generation.phase === "cancelled";
  const running =
    (draft.status === "GENERATING" || draft.status === "REGENERATING") && !streamSettled;
  const terminal = draft.status === "ARCHIVED" || draft.status === "DISCARDED";
  const visualName = draft.presentation?.displayName ?? copy.draftTitle;
  // Tech Pack T4D: "Gus is looking" only while a round really runs; an idle,
  // never-started draft gets a clear start card instead.
  const activelyGenerating = streaming || running;
  const autoStartPending = autoStart && autoStartedDraftRef.current !== draftId && draft.status === "DRAFT";
  const waitingForResult = !draft.presentation && !terminal && activelyGenerating;
  const idleUnstarted =
    !terminal &&
    !activelyGenerating &&
    !autoStartPending &&
    canGenerate &&
    generation.phase !== "error";
  // T3B: the new dish counts as served once the stream succeeded (the draft
  // refetch may lag a moment) or, after a refresh, once the draft is reviewable.
  const generationOutcome: GenerationOutcome = activelyGenerating
    ? "running"
    : generation.phase === "success" || (generation.phase === "idle" && draft.status === "REVIEWABLE")
      ? "success"
      : generation.phase === "error"
        ? "error"
        : generation.phase === "cancelled"
          ? "cancelled"
          : "idle";

  // Tech Pack T7A: a failure with no earlier dish becomes Gus's kitchen notice
  // inside the result panel; a failed regeneration keeps the old dish in view
  // and shows a slim banner above it.
  const failure = generation.phase === "error" ? generation.error : null;
  const errorInPanel = Boolean(failure) && !draft.presentation;
  const canReplace = draft.mode === "ASK_GUS" && !activelyGenerating &&
    (draft.status === "DRAFT" || draft.status === "FAILED" || draft.status === "REVIEWABLE");
  const choosePhoto = () => photoInput.current?.click();
  const errorActions = {
    onReplacePhoto: canReplace ? choosePhoto : undefined,
    onRetry: canRetry ? onRetry : undefined,
    onTakeover: canRetry ? onTakeoverPersonal : undefined,
    onConfigure: canRetry ? onConfigurePersonal : undefined,
    onDiscard: () => setConfirmingDiscard(true),
    actionPending: busy || preferenceBusy,
  };

  async function replacePhoto(file?: File) {
    if (!file || !draftId || !canReplace || busy || preferenceBusy) return;
    if (!isSupportedPhoto(file)) {
      setActionError("uploadHint");
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const asset = await uploadImage(file);
      const { data, error } = await apiClient.POST("/api/v1/drafts/{draft_id}/replace-photo", {
        params: { path: { draft_id: draftId } },
        body: { originalImageAssetId: asset.assetId },
      });
      if (error || !data) {
        setActionError("uploadFailed");
        return;
      }
      // A late refetch of the failed round must not overwrite the new source.
      const queryKey = ["draft", draftId];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, data);
      void queryClient.invalidateQueries({ queryKey: ["drafts"] });
      setRegenerationInstructions("");
      restoredRoundRef.current = true;
      startedRoundDraftRef.current = draftId;
      const preview = generation.generatePreview ??
        (draft.status === "REVIEWABLE" ? regenerationPreview : startPreview);
      generation.restart(undefined, preview);
    } catch {
      setActionError("uploadFailed");
    } finally {
      setBusy(false);
    }
  }

  function onStart() {
    if (generation.phase === "cancelled") {
      retryCurrentRound();
      return;
    }
    generation.begin(undefined, startPreview);
  }

  // Tech Pack T9B: Gus's progress sits beside the river in the waiting hub,
  // which is on the page for exactly as long as a round runs.
  const progressPanel = streaming ? (
    <GenerationProgress
      variant="panel"
      currentStage={generation.currentStage}
      succeededStages={generation.succeededStages}
      skippedStages={generation.skippedStages}
      totalStages={generation.totalStages}
      preparingLabel={copy.preparingNewResult}
      onCancel={generation.cancel}
    />
  ) : running ? (
    <div className="status-banner status-warning">
      <p>{copy.generationInProgress}</p>
      <div className="status-banner__actions">
        <button
          className="btn"
          type="button"
          onClick={() => void queryClient.invalidateQueries({ queryKey: ["draft", draftId] })}
        >
          {copy.refreshDraft}
        </button>
        <button className="btn" type="button" onClick={() => void generation.cancel()}>
          {copy.cancelGeneration}
        </button>
      </div>
    </div>
  ) : undefined;

  return (
    <main className="gus-page">
      <input
        ref={photoInput}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void replacePhoto(file);
        }}
      />
      <div className="page-header gus-page-header">
        <div>
          <h1>{copy.askGusReviewTitle}</h1>
        </div>
        <div className="gus-status-cluster">
          <img src="/assets/ui/gus-portrait-2.png" alt={copy.gusName} />
          <div className="draft-status-line">
            <span>{copy.modeLabel}</span>
            <strong>{copy.askGus}</strong>
            <span>{copy.statusLabel}</span>
            <strong>{copy.draftStatusLabels[draft.status] ?? draft.status}</strong>
          </div>
        </div>
      </div>

      {failure && !errorInPanel && (
        <div ref={errorRef}>
          <GenerationError error={failure} variant="banner" {...errorActions} />
        </div>
      )}
      {generation.phase === "cancelled" && (
        <p className="status-banner status-warning">{copy.generationCancelled}</p>
      )}

      <FishingWaitingSection
        generationOutcome={generationOutcome}
        progressPanel={progressPanel}
        onShowResult={() =>
          (generation.phase === "error" ? errorRef : resultRef).current?.scrollIntoView?.({
            behavior: "smooth",
            block: "start",
          })
        }
        onRetryGeneration={canRetry ? onRetry : undefined}
      />

      {actionError && <div role="alert" className="status-banner status-error">{copy[actionError]}</div>}
      <div className="gus-layout" ref={resultRef}>
        <section className="gus-preview" aria-label={copy.previewResourceAria.replace("{name}", visualName)}>
          <DishVisuals
            name={visualName}
            originalId={draft.source.originalImageAssetId}
            previewId={draft.visuals?.previewAssetId}
            iconId={draft.visuals?.icon16AssetId}
            frameClass="gus-preview__main"
          />
        </section>

      <section
        className={`paper-panel gus-result-panel${waitingForResult ? " is-waiting" : ""}${idleUnstarted ? " is-unstarted" : ""}${errorInPanel ? " has-error" : ""}`}
      >
        {failure && errorInPanel ? (
          <div ref={errorRef}>
            <GenerationError error={failure} variant="card" {...errorActions} />
          </div>
        ) : (
          <div className="gus-result-heading">
            <img src="/assets/ui/gus-portrait-1.png" alt={copy.gusPortraitAlt} />
          </div>
        )}
        {draft.presentation && (
          <>
            <h2 className="result-title">{draft.presentation.displayName}</h2>
            <div className="gus-comment">
              <p>{draft.presentation.description}</p>
              {draft.presentation.gusComment && <p>{draft.presentation.gusComment}</p>}
            </div>
          </>
        )}
        <GenerationTimingBadge
          timing={generation.timing}
          variant={
            generation.timing &&
            draft.provenance?.generationSource === "CANONICAL_REUSED"
              ? "gus"
              : "neutral"
          }
        />
        <TrialUsageBadge fact={generation.trialUsage} />
        {draft.provenance?.generationSource === "CACHE_REUSED" && (
          <p className="sample-draft-badge">{copy.sampleDraftBadge}</p>
        )}
        {idleUnstarted && (
          <div className="gus-start-card" role="region" aria-labelledby="gus-start-title">
            <img src="/assets/ui/gus-portrait-2.png" alt="" />
            <h2 id="gus-start-title">
              {draft.status === "FAILED" ? copy.gusStartRetryTitle : copy.gusStartTitle}
            </h2>
            <p>{draft.status === "FAILED" ? copy.gusStartRetryMessage : copy.gusStartMessage}</p>
            {draft.status !== "FAILED" && (
              <PreviewOptionToggle checked={startPreview} onChange={setStartPreview} disabled={busy} />
            )}
            <button className="btn btn-primary gus-start-card__button" type="button" onClick={onStart} disabled={busy}>
              {draft.status === "FAILED" ? copy.retryGeneration : copy.startGeneration}
            </button>
            {canReplace && draft.status === "FAILED" && (
              <button className="btn" type="button" onClick={choosePhoto} disabled={busy || preferenceBusy}>
                {copy.replacePhoto}
              </button>
            )}
          </div>
        )}
        {waitingForResult && (
          <div className="gus-waiting-note" role="status" aria-live="polite">
            <img src="/assets/ui/gus-portrait-1.png" alt={copy.gusName} />
            <div>
              <h2>{copy.gusWaitingTitle}</h2>
              <p>{copy.gusWaitingMessage}</p>
              <p>{copy.gusWaitingDetail}</p>
            </div>
          </div>
        )}
        {draft.gameplay && (
          <ul className="ingredient-list">
            {draft.gameplay.ingredients.map((ingredient) => (
              <li key={ingredient.itemId} className="ingredient-row">
                <span className="ingredient-row__content">
                  <GameObjectIcon itemId={ingredient.itemId} size={32} />
                  <span>{ingredient.displayName}</span>
                </span>
                <strong>× {ingredient.quantity}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>

      {terminal && (
        <p className="status-banner status-warning">
          {copy.draftTerminalStatusLine
            .replace("{title}", copy.draftTitle)
            .replace(
              "{status}",
              copy.draftStatusLabels[draft.status] ?? draft.status,
            )}
        </p>
      )}

      {draft.status === "REVIEWABLE" && (
        <div className="card gus-actions">
          <details className="gus-regenerate-instructions more-options">
            <summary>{copy.regenerationInstructionsLabel}</summary>
            <textarea
              id="regeneration-instructions"
              aria-label={copy.regenerationInstructionsLabel}
              value={regenerationInstructions}
              maxLength={500}
              rows={2}
              placeholder={copy.regenerationInstructionsPlaceholder}
              onChange={(event) =>
                setRegenerationInstructions(event.target.value)
              }
              disabled={busy || streaming}
            />
          </details>
          <PreviewOptionToggle
            checked={regenerationPreview}
            onChange={setRegenerationPreview}
            disabled={busy || streaming}
          />
          <div className="gus-actions__row">
            <button
              className="btn btn-primary"
              type="button"
              onClick={onArchive}
              disabled={busy || streaming}
            >
              {copy.archiveDish}
            </button>
            <button className="btn" type="button" onClick={onRegenerate} disabled={streaming || busy}>
              {copy.fullRegenerate}
            </button>
            <button
              className="btn"
              type="button"
              onClick={() => setConfirmingDiscard(true)}
              disabled={busy || streaming}
            >
              {copy.rejectDraft}
            </button>
          </div>
        </div>
      )}

      {confirmingDiscard && (
        <PixelModal
          title={copy.rejectDraftTitle}
          description={copy.discardDraftConfirm}
          onClose={() => setConfirmingDiscard(false)}
          footer={
            <>
              <button className="btn btn-danger" type="button" onClick={() => void onConfirmDiscard()}>
                {copy.rejectDraft}
              </button>
              <button className="btn" type="button" onClick={() => setConfirmingDiscard(false)}>
                {copy.cancelDelete}
              </button>
            </>
          }
        >
          <p>{copy.rejectDraftMessage}</p>
        </PixelModal>
      )}
    </main>
  );
}
