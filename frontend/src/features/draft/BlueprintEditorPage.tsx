import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { useForm, useFormState } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { apiClient, assetUrl, getCsrfToken } from "../../api/client";
import { StardewDishTooltipCard } from "../../components/ui/StardewDishTooltipCard";
import { GamePixelTooltip } from "../../components/ui/GamePixelTooltip";
import { GameObjectIcon, GameUiIcon, SpecificIcon } from "../../components/ui/GameAssetIcon";
import { DishVisuals } from "../../components/DishVisuals";
import { PixelModal } from "../../components/ui/PixelModal";
import type { components } from "../../api/generated/schema";
import { useCopy, useLocale } from "../../i18n/locale";
import { metaDisplayLabel } from "../../i18n/metaLabels";
import {
  BUFF_ATTRIBUTE_KEYS,
  BUFF_ATTRIBUTE_RANGES,
  MAX_BLUEPRINT_INGREDIENTS,
  fromDraftView,
  hardGameplayIssues,
  recoveryForEdibility,
  newBuff,
  toPatchInput,
  type BlueprintFormValues,
  type BlueprintIngredientRow,
  type BuffAttributeKey,
  type HardIssue,
} from "./blueprintForm";
import { deriveInternalName, needsDefaults, withBlueprintDefaults } from "./blueprintDefaults";
import { PixelIconStudio, type PixelIconSnapshot } from "./PixelIconStudio";
import {
  CategoryPickerModal,
  IngredientPickerModal,
  TagPickerModal,
} from "./pickers";
import { GenerationError } from "../generation/GenerationError";
import { GenerationProgress } from "../generation/GenerationProgress";
import { GenerationTimingBadge } from "../generation/GenerationTimingBadge";
import { TrialUsageBadge } from "../generation/TrialUsageBadge";
import { useGeneration } from "../generation/useGeneration";
import { ParchmentSkeleton } from "../../components/ui/ParchmentSkeleton";
import { useCheckAchievements } from "../achievements/useAchievementWatcher";

type DraftView = components["schemas"]["DraftView"];
type IngredientCatalogItemView = components["schemas"]["IngredientCatalogItemView"];

export function BlueprintEditorPage() {
  const { draftId } = useParams<{ draftId: string }>();
  const copy = useCopy();
  const locale = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const checkAchievements = useCheckAchievements();
  const [ingredients, setIngredients] = useState<BlueprintIngredientRow[]>([]);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [ingredientPickerOpen, setIngredientPickerOpen] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [stale, setStale] = useState(false);
  // The transient action error stores a catalog key so a live message
  // re-localizes when the user switches the UI language (M7-T25-I18N-001).
  const [actionError, setActionError] = useState<
    | "saveFailed"
    | "archiveFailed"
    | "discardDraftFailed"
    | "providerPreferenceFailed"
    | "localVisualsFailed"
    | "localVisualsGameplayInvalid"
    | "localVisualsNeedIcon"
    | "hardValidationBlocking"
    | null
  >(null);
  const [icon, onIconChange] = useState<PixelIconSnapshot>({ pngBase64: null, edited: false });
  const iconBase64 = icon.pngBase64;
  const [busy, setBusy] = useState(false);
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  // Tech Pack T5A: ① draw the icon → ② confirm the dish. A fresh blueprint
  // opens on step 1; one already under way (saved fields, an icon or a
  // preview: a clone, a saved dish) opens on step 2.
  const [step, setStep] = useState<1 | 2>(1);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const steppedDraftRef = useRef<string | null>(null);
  // The internal name follows the dish name until the player edits it.
  const autoInternalNameRef = useRef(false);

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
      setStale(false);
      await queryClient.invalidateQueries({ queryKey: ["draft", draftId] });
    },
  });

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

  async function onTakeoverPersonal() {
    if (await setPersonalPreference()) {
      beginVisualGeneration();
    }
  }

  async function onConfigurePersonal() {
    if (await setPersonalPreference()) {
      navigate("/settings");
    }
  }

  const form = useForm<BlueprintFormValues>({
    defaultValues: {
      displayName: "",
      internalName: "",
      categoryLabel: "",
      description: "",
      tags: "",
      ingredients: [],
      edibility: 0,
      sellPrice: 0,
      isDrink: false,
      buff: null,
    },
  });
  const { setError, clearErrors } = form;
  const formState = useFormState({ control: form.control });

  useEffect(() => {
    if (!query.data) {
      return;
    }
    const loaded = fromDraftView(query.data);
    // A brand-new blueprint starts from valid defaults (T5A).
    const values = needsDefaults(loaded)
      ? withBlueprintDefaults(loaded, {
          name: copy.blueprintDefaultName,
          description: copy.blueprintDefaultDescription,
          ingredientNames: copy.blueprintDefaultIngredientNames,
        })
      : loaded;
    autoInternalNameRef.current = values.internalName === deriveInternalName(values.displayName);
    form.reset(values);
    setIngredients(values.ingredients);
    // Re-seed per draft/revision only, never on a language switch.
  }, [query.data?.draftId, query.data?.revision, form]);

  useEffect(() => {
    const loaded = query.data;
    if (!loaded || steppedDraftRef.current === loaded.draftId) {
      return;
    }
    steppedDraftRef.current = loaded.draftId;
    const underway =
      loaded.presentation !== null ||
      Boolean(loaded.visuals?.icon16AssetId) ||
      Boolean(loaded.visuals?.previewAssetId);
    setStep(underway ? 2 : 1);
  }, [query.data]);

  function addIngredient(
    item: IngredientCatalogItemView,
    catalogVersion: string,
  ) {
    if (ingredients.length >= MAX_BLUEPRINT_INGREDIENTS) {
      return;
    }
    if (ingredients.some((ingredient) => ingredient.itemId === item.itemId)) {
      return;
    }
    setIngredients((current) => [
      ...current,
      {
        itemId: item.itemId,
        displayName: item.displayNameZh || item.displayNameEn,
        quantity: 1,
        mappingReason: "catalog selection",
        catalogVersion: catalogVersion,
      },
    ]);
  }

  function updateQuantity(itemId: string, quantity: number) {
    setIngredients((current) =>
      current.map((ingredient) =>
        ingredient.itemId === itemId
          ? { ...ingredient, quantity: Math.max(1, Math.min(99, quantity)) }
          : ingredient,
      ),
    );
  }

  function removeIngredient(itemId: string) {
    setIngredients((current) =>
      current.filter((ingredient) => ingredient.itemId !== itemId),
    );
  }

  function removeCategory() {
    form.setValue("categoryLabel", "", { shouldDirty: true });
  }

  function toggleTag(value: string) {
    const current = (form.getValues("tags") ?? "")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    const next = current.includes(value)
      ? current.filter((tag) => tag !== value)
      : [...current, value];
    form.setValue("tags", next.join(","), { shouldDirty: true });
  }

  function removeTag(value: string) {
    const current = (form.getValues("tags") ?? "")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    form.setValue(
      "tags",
      current.filter((tag) => tag !== value).join(","),
      { shouldDirty: true },
    );
  }

  const categoryLabel = form.watch("categoryLabel");
  const tagList = (form.watch("tags") ?? "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

  const watchedValues = form.watch();
  const recovery = recoveryForEdibility(watchedValues.edibility);
  const buff = watchedValues.buff ?? null;
  const hardIssues = hardGameplayIssues({ ...watchedValues, ingredients });
  const hasHardIssues = hardIssues.length > 0;

  function hardIssueMessage(issue: HardIssue): string {
    switch (issue.kind) {
      case "ingredientCount":
        return copy.ingredientCountOutOfBounds;
      case "sellPrice":
        return copy.sellPriceOutOfBounds;
      case "edibility":
        return copy.edibilityOutOfBounds;
      case "buffDuration":
        return copy.buffDurationInvalid;
      case "buffNeedsAttribute":
        return copy.buffNeedsAttribute;
      case "buffAttribute":
        return copy.buffAttributeOutOfBounds
          .replace("{name}", copy.buffAttributeLabels[issue.attribute])
          .replace("{min}", String(issue.min))
          .replace("{max}", String(issue.max));
    }
  }

  function issuesOf(kind: HardIssue["kind"]): HardIssue[] {
    return hardIssues.filter((issue) => issue.kind === kind);
  }

  function setBuffDuration(value: number) {
    if (!buff) {
      return;
    }
    form.setValue("buff", { ...buff, durationMinutes: value }, { shouldDirty: true });
  }

  function setBuffAttribute(attribute: BuffAttributeKey, value: number) {
    if (!buff) {
      return;
    }
    form.setValue(
      "buff",
      { ...buff, attributes: { ...buff.attributes, [attribute]: value } },
      { shouldDirty: true },
    );
  }

  function validateBlueprint(values: BlueprintFormValues): boolean {
    clearErrors();
    let valid = true;
    if (!values.displayName.trim()) {
      setError("displayName", { type: "manual", message: copy.requiredField });
      valid = false;
    }
    if (!/^[A-Za-z][A-Za-z0-9_]{2,47}$/.test(values.internalName)) {
      setError("internalName", {
        type: "manual",
        message: copy.internalNameFormatError,
      });
      // The internal name lives in the advanced drawer: open it to show the error.
      setAdvancedOpen(true);
      valid = false;
    }
    if (!values.categoryLabel.trim()) {
      setError("categoryLabel", { type: "manual", message: copy.requiredField });
      valid = false;
    }
    if (!values.description.trim()) {
      setError("description", {
        type: "manual",
        message: copy.descriptionRequiredError,
      });
      valid = false;
    }
    return valid;
  }

  async function onSave(): Promise<DraftView | null> {
    if (!query.data) {
      return null;
    }
    const values = form.getValues();
    if (!validateBlueprint(values)) {
      return null;
    }
    const input = toPatchInput({ ...values, ingredients });
    setBusy(true);
    setActionError(null);
    setConflict(false);
    setStale(false);
    const { data, error, response } = await apiClient.PATCH(
      "/api/v1/drafts/{draft_id}",
      {
        params: { path: { draft_id: draftId ?? "" } },
        body: {
          expectedRevision: query.data.revision,
          presentation: input.presentation,
          gameplay: input.gameplay,
        },
      },
    );
    setBusy(false);
    if (response.status === 409) {
      setConflict(true);
      return null;
    }
    if (error || !data) {
      setActionError("saveFailed");
      return null;
    }
    queryClient.setQueryData(["draft", draftId], data);
    form.reset(fromDraftView(data));
    setIngredients(fromDraftView(data).ingredients);
    if (data.status === "STALE_PREVIEW") {
      setStale(true);
    }
    return data;
  }

  async function onApplyLocalVisuals() {
    if (!query.data) {
      return;
    }
    if (!iconBase64) {
      setActionError("localVisualsNeedIcon");
      return;
    }
    if (hasHardIssues) {
      setActionError("hardValidationBlocking");
      return;
    }
    // FAILED drafts cannot be patched; their saved fields are used as-is.
    const saved = query.data.status === "FAILED" ? query.data : await onSave();
    if (!saved) {
      return;
    }
    setBusy(true);
    setActionError(null);
    const { data, error, response } = await apiClient.POST(
      "/api/v1/drafts/{draft_id}/blueprint/local-visuals",
      {
        params: { path: { draft_id: draftId ?? "" } },
        body: {
          expectedRevision: saved.revision,
          icon16PngBase64: iconBase64,
          language: locale,
        },
      },
    );
    setBusy(false);
    if (response.status === 409) {
      setConflict(true);
      return;
    }
    if (error || !data) {
      const code = (error as { error?: { code?: string } } | undefined)?.error?.code;
      setActionError(
        code === "PTS_BLUEPRINT_GAMEPLAY_INVALID" ? "localVisualsGameplayInvalid" : "localVisualsFailed",
      );
      return;
    }
    setStale(false);
    queryClient.setQueryData(["draft", draftId], data);
    form.reset(fromDraftView(data));
    setIngredients(fromDraftView(data).ingredients);
  }

  async function onRefreshDraft() {
    await queryClient.invalidateQueries({ queryKey: ["draft", draftId] });
    setConflict(false);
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
      setActionError("discardDraftFailed");
      return;
    }
    navigate("/");
  }

  if (query.isLoading) {
    return (
      <ParchmentSkeleton title={copy.draftTitle} />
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

  if (draft.mode !== "BLUEPRINT") {
    return (
      <main>
        <h1>{copy.draftNotFound}</h1>
      </main>
    );
  }

  const previewStale = stale || draft.status === "STALE_PREVIEW";
  const iconUrl = assetUrl(draft.visuals?.icon16AssetId);
  // Tech Pack T4D: without a photo there is nothing for the AI preview to build
  // on, so a pixel-only blueprint never offers it (0 Token all the way).
  const pixelOnly = !draft.source.originalImageAssetId;
  const canAddPreview = !pixelOnly && Boolean(iconUrl) && (
    previewStale || (draft.status === "REVIEWABLE" && !draft.visuals?.previewAssetId)
  );
  const canGenerate = !pixelOnly && (
    canAddPreview ||
    previewStale ||
    draft.status === "DRAFT" ||
    draft.status === "READY" ||
    draft.status === "FAILED"
  );
  const generationLabel = canAddPreview ? copy.generateBlueprintAttributePreview : previewStale
    ? copy.updatePreview
    : draft.status === "FAILED"
      ? copy.retryGeneration
      : copy.generatePreview;
  const generationStreamingLabel = previewStale
    ? copy.updatingPreview
    : copy.generatingPreview;
  const generationHint = canAddPreview ? copy.blueprintAttributePreviewHint : previewStale
    ? copy.updatePreviewHint
    : copy.generatePreviewHint;
  const visualName = draft.presentation?.displayName ?? copy.draftTitle;
  const canApplyLocal =
    draft.status !== "ARCHIVED" &&
    draft.status !== "DISCARDED" &&
    draft.status !== "GENERATING" &&
    draft.status !== "REGENERATING";

  function beginVisualGeneration() {
    generation.begin(undefined, canAddPreview ? true : undefined);
  }

  // Step 2 previews the icon being drawn (unsaved), else the saved one.
  const liveIconUrl = iconBase64 ? `data:image/png;base64,${iconBase64}` : icon.edited ? null : iconUrl;
  const advancedHasIssues = hardIssues.some((issue) => issue.kind !== "ingredientCount" && issue.kind !== "sellPrice");

  return (
    <main className="blueprint-page" data-theme="blueprint">
      <div className="page-header blueprint-page-header">
        <div>
          <h1>{copy.editingBlueprint}</h1>
        </div>
        <div className="blueprint-revision-badge">
          <span>{copy.statusLabel}</span>
          <strong>{copy.draftStatusLabels[draft.status] ?? draft.status}</strong>
          <span>{copy.revisionLabel} {draft.revision}</span>
        </div>
      </div>
      {conflict && (
        <div className="status-banner status-error">
          <h2>{copy.revisionConflictTitle}</h2>
          <p>{copy.revisionConflictMessage}</p>
          <button className="btn" type="button" onClick={onRefreshDraft}>
            {copy.refreshDraft}
          </button>
        </div>
      )}
      {previewStale && (
        <div className="status-banner status-warning">
          <h2>{copy.stalePreviewTitle}</h2>
          <p>{copy.stalePreviewMessage}</p>
        </div>
      )}

      <ol className="blueprint-steps" aria-label={copy.blueprintStepsLabel}>
        <li>
          <button
            type="button"
            className={`blueprint-step-tab${step === 1 ? " is-current" : ""}`}
            aria-current={step === 1 ? "step" : undefined}
            onClick={() => setStep(1)}
          >
            {copy.blueprintStep1}
          </button>
        </li>
        <li>
          <button
            type="button"
            className={`blueprint-step-tab${step === 2 ? " is-current" : ""}`}
            aria-current={step === 2 ? "step" : undefined}
            onClick={() => setStep(2)}
          >
            {copy.blueprintStep2}
          </button>
        </li>
      </ol>

      {/* Step 1 stays mounted (hidden) so the drawing survives a round trip. */}
      <section className="blueprint-step blueprint-step--draw" hidden={step !== 1}>
        <PixelIconStudio
          initialIconUrl={iconUrl ?? null}
          resetKey={draft.draftId}
          disabled={step !== 1 || confirmingDiscard || busy || generation.phase === "streaming" || !canApplyLocal}
          onChange={onIconChange}
        />
        <div className="blueprint-step-actions">
          <button className="btn btn-primary blueprint-next" type="button" onClick={() => setStep(2)}>
            {copy.blueprintNextStep}
          </button>
        </div>
      </section>

      {step === 2 && (
        <div className="blueprint-layout">
          <aside className="blueprint-sidebar">
            <button className="btn btn-ghost blueprint-back" type="button" onClick={() => setStep(1)}>
              {copy.blueprintBackToIcon}
            </button>
            <StardewDishTooltipCard
              iconPreviewUrl={liveIconUrl}
              dish={{ ...watchedValues, ingredients }}
            />
            {!pixelOnly && (
              <section
                className={`paper-panel preview-frame${previewStale ? " stale-preview" : ""}`}
                aria-label={copy.previewResourceAria.replace("{name}", visualName)}
              >
                <DishVisuals
                  name={visualName}
                  originalId={draft.source.originalImageAssetId}
                  previewId={draft.visuals?.previewAssetId}
                  iconId={draft.visuals?.icon16AssetId}
                  frameClass="blueprint-dish-visual"
                />
              </section>
            )}
            {canApplyLocal && (
              <div className="card blueprint-visual-paths">
                <GamePixelTooltip title={copy.applyLocalVisuals}
                  lines={[iconBase64 ? copy.localVisualsHint : copy.localVisualsNeedIcon]}>
                  <button
                    className="btn btn-primary btn-local-visuals"
                    type="button"
                    onClick={() => void onApplyLocalVisuals()}
                    disabled={busy || generation.phase === "streaming" || !iconBase64 || hasHardIssues}
                  >
                    {busy ? copy.applyingLocalVisuals : copy.applyLocalVisuals}
                  </button>
                </GamePixelTooltip>
                {(actionError === "localVisualsFailed" ||
                  actionError === "localVisualsGameplayInvalid" ||
                  actionError === "hardValidationBlocking") && (
                  <div className="status-banner status-error" role="alert">
                    {copy[actionError]}
                  </div>
                )}
                {canGenerate && (
                  <GamePixelTooltip title={generationLabel} lines={[generationHint]}>
                    <button
                      className="btn btn-ai-assist"
                      type="button"
                      onClick={beginVisualGeneration}
                      disabled={generation.phase === "streaming" || busy}
                    >
                      {generation.phase === "streaming"
                        ? generationStreamingLabel
                        : generationLabel}
                    </button>
                  </GamePixelTooltip>
                )}
              </div>
            )}
            <GenerationTimingBadge timing={generation.timing} />
            <TrialUsageBadge fact={generation.trialUsage} />
          </aside>
          <section className="blueprint-canvas">
            {generation.phase === "streaming" && (
              <GenerationProgress
                currentStage={generation.currentStage}
                succeededStages={generation.succeededStages}
                skippedStages={generation.skippedStages}
                blueprint
                totalStages={generation.totalStages}
                preparingLabel={copy.updatingPreview}
                onCancel={generation.cancel}
              />
            )}
            {generation.phase === "error" && generation.error && (
              <GenerationError
                error={generation.error}
                onRetry={canGenerate ? beginVisualGeneration : undefined}
                onTakeover={canGenerate ? onTakeoverPersonal : undefined}
                onConfigure={canGenerate ? onConfigurePersonal : undefined}
                onDiscard={() => setConfirmingDiscard(true)}
                actionPending={busy || preferenceBusy}
              />
            )}
            {generation.phase === "cancelled" && (
              <p className="status-banner status-warning">{copy.generationCancelled}</p>
            )}
            {hasHardIssues && (
              <div className="status-banner status-error" role="alert">
                {copy.hardValidationBlocking}
              </div>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void onSave();
              }}
              className="blueprint-section blueprint-form"
            >
              <div className="field">
                <label htmlFor="displayName">{copy.displayNameLabel}</label>
                <input
                  id="displayName"
                  {...form.register("displayName", {
                    onChange: (event: ChangeEvent<HTMLInputElement>) => {
                      if (autoInternalNameRef.current) {
                        form.setValue("internalName", deriveInternalName(event.target.value), { shouldDirty: true });
                      }
                    },
                  })}
                />
                {formState.errors.displayName && (
                  <span className="error" role="alert">
                    {formState.errors.displayName.message}
                  </span>
                )}
              </div>
              <div className="field">
                <label htmlFor="categoryLabel">{copy.categoryLabel}</label>
                <div className="blueprint-picker-row">
                  {categoryLabel ? (
                    <>
                      <span id="categoryLabel" className="picker-value">
                        {metaDisplayLabel(categoryLabel, locale)}
                      </span>
                      <GamePixelTooltip title={copy.removeCategory}>
                        <button
                          className="blueprint-selection-remove"
                          type="button"
                          aria-label={copy.removeCategoryAriaLabel.replace(
                            "{category}",
                            metaDisplayLabel(categoryLabel, locale),
                          )}
                          onClick={removeCategory}
                        >
                          <span aria-hidden="true">×</span>
                        </button>
                      </GamePixelTooltip>
                    </>
                  ) : (
                    <span id="categoryLabel" className="picker-value">
                      —
                    </span>
                  )}
                  <button
                    className="btn"
                    type="button"
                    onClick={() => setCategoryPickerOpen(true)}
                  >
                    {copy.pickCategory}
                  </button>
                </div>
                {formState.errors.categoryLabel && (
                  <span className="error" role="alert">
                    {formState.errors.categoryLabel.message}
                  </span>
                )}
              </div>
              <div className="field">
                <label htmlFor="description">{copy.descriptionLabel}</label>
                <textarea id="description" {...form.register("description")} />
                {formState.errors.description && (
                  <span className="error" role="alert">
                    {formState.errors.description.message}
                  </span>
                )}
              </div>
              <div className="field">
                <label>{copy.ingredientsLabel}</label>
                <button
                  className="btn"
                  type="button"
                  onClick={() => setIngredientPickerOpen(true)}
                  disabled={ingredients.length >= MAX_BLUEPRINT_INGREDIENTS}
                >
                  {copy.pickIngredient}
                </button>
                {ingredients.length >= MAX_BLUEPRINT_INGREDIENTS && (
                  <span className="hint">{copy.ingredientLimitReached}</span>
                )}
                {issuesOf("ingredientCount").map((issue) => (
                  <span className="error" role="alert" key={issue.kind}>
                    {hardIssueMessage(issue)}
                  </span>
                ))}
              </div>
              <ul className="recipe-ingredients">
                {ingredients.map((ingredient) => (
                  <li key={ingredient.itemId}>
                    <GameObjectIcon itemId={ingredient.itemId} size={24} />
                    <span>{ingredient.displayName}</span>
                    <label>
                      <span className="visually-hidden">{copy.ingredientQuantityLabel}</span>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={ingredient.quantity}
                        onChange={(event) =>
                          updateQuantity(ingredient.itemId, Number(event.target.value))
                        }
                      />
                    </label>
                    <GamePixelTooltip title={copy.removeIngredientLabel.replace("{name}", ingredient.displayName)}>
                      <button className="icon-remove" type="button"
                        aria-label={copy.removeIngredientLabel.replace("{name}", ingredient.displayName)}
                        onClick={() => removeIngredient(ingredient.itemId)}>×</button>
                    </GamePixelTooltip>
                  </li>
                ))}
              </ul>

              <div className="field">
                <label htmlFor="sellPrice">{copy.sellPriceLabel}</label>
                <input
                  id="sellPrice"
                  type="number"
                  min={1}
                  max={50000}
                  aria-invalid={issuesOf("sellPrice").length > 0}
                  {...form.register("sellPrice", { valueAsNumber: true })}
                />
                {issuesOf("sellPrice").map((issue) => (
                  <span className="error" role="alert" key={issue.kind}>
                    {hardIssueMessage(issue)}
                  </span>
                ))}
              </div>
              <details
                className="blueprint-advanced"
                open={advancedOpen || advancedHasIssues}
                onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
              >
                <summary>{copy.blueprintAdvancedSettings}</summary>
                <div className="field">
                  <label htmlFor="internalName">{copy.internalNameLabel}</label>
                  <input
                    id="internalName"
                    {...form.register("internalName", {
                      onChange: () => {
                        autoInternalNameRef.current = false;
                      },
                    })}
                  />
                  <span className="hint">{copy.internalNameHint}</span>
                  {formState.errors.internalName && (
                    <span className="error" role="alert">
                      {formState.errors.internalName.message}
                    </span>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="tags">{copy.tagsLabel}</label>
                  <div className="blueprint-picker-row">
                    <span id="tags" className="picker-value blueprint-tags-value">
                      {tagList.length > 0
                        ? tagList.map((tag) => (
                            <span className="blueprint-selection-chip" key={tag}>
                              <span>{metaDisplayLabel(tag, locale)}</span>
                              <GamePixelTooltip title={copy.removeTag}>
                                <button
                                  className="blueprint-selection-remove"
                                  type="button"
                                  aria-label={copy.removeTagAriaLabel.replace(
                                    "{tag}",
                                    metaDisplayLabel(tag, locale),
                                  )}
                                  onClick={() => removeTag(tag)}
                                >
                                  <span aria-hidden="true">×</span>
                                </button>
                              </GamePixelTooltip>
                            </span>
                          ))
                        : "—"}
                    </span>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => setTagPickerOpen(true)}
                    >
                      {copy.pickTags}
                    </button>
                  </div>
                </div>

                <div className="field">
                  <div className="field-label-row">
                    <label htmlFor="edibility">{copy.edibilityLabel}</label>
                    <GamePixelTooltip
                      className="stardew-signpost"
                      title={copy.edibilitySignTitle}
                      lines={[
                        <span className="stardew-signpost__row" key="energy">
                          <GameUiIcon name="energy" size={16} variant="recovery" />
                          {copy.edibilityEnergyFormula}
                          <b>{recovery ? "+" + recovery.energy : "—"}</b>
                        </span>,
                        <span className="stardew-signpost__row" key="health">
                          <SpecificIcon name="health" size={16} variant="recovery" />
                          {copy.edibilityHealthFormula}
                          <b>{recovery ? "+" + recovery.health : "—"}</b>
                        </span>,
                        copy.edibilityZero,
                      ]}
                    >
                      <button type="button" className="pixel-help-sign" aria-label={copy.edibilitySignAria}>
                        ?
                      </button>
                    </GamePixelTooltip>
                  </div>
                  <input
                    id="edibility"
                    type="number"
                    min={0}
                    max={500}
                    aria-invalid={issuesOf("edibility").length > 0}
                    {...form.register("edibility", { valueAsNumber: true })}
                  />
                  {issuesOf("edibility").map((issue) => (
                    <span className="error" role="alert" key={issue.kind}>
                      {hardIssueMessage(issue)}
                    </span>
                  ))}
                </div>
                <div className="field">
                  <label htmlFor="isDrink">{copy.isDrinkLabel}</label>
                  <input id="isDrink" type="checkbox" {...form.register("isDrink")} />
                </div>

                <fieldset className="blueprint-buff">
                  <legend>{copy.buffSectionTitle}</legend>
                  {buff ? (
                    <>
                      <div className="field">
                        <label htmlFor="buffDuration">{copy.buffDurationLabel}</label>
                        <input
                          id="buffDuration"
                          type="number"
                          min={10}
                          max={1440}
                          step={10}
                          value={Number.isNaN(buff.durationMinutes) ? "" : buff.durationMinutes}
                          aria-invalid={issuesOf("buffDuration").length > 0}
                          onChange={(event) => setBuffDuration(event.target.valueAsNumber)}
                        />
                        {issuesOf("buffDuration").map((issue) => (
                          <span className="error" role="alert" key={issue.kind}>
                            {hardIssueMessage(issue)}
                          </span>
                        ))}
                      </div>
                      <div className="blueprint-buff-grid">
                        {BUFF_ATTRIBUTE_KEYS.map((attribute) => {
                          const attributeIssues = hardIssues.filter(
                            (issue) => issue.kind === "buffAttribute" && issue.attribute === attribute,
                          );
                          const value = buff.attributes[attribute] ?? 0;
                          return (
                            <div className="field" key={attribute}>
                              <label htmlFor={`buff-${attribute}`}>
                                {copy.buffAttributeLabels[attribute]}
                              </label>
                              <input
                                id={`buff-${attribute}`}
                                type="number"
                                min={BUFF_ATTRIBUTE_RANGES[attribute].min}
                                max={BUFF_ATTRIBUTE_RANGES[attribute].max}
                                value={Number.isNaN(value) ? "" : value}
                                aria-invalid={attributeIssues.length > 0}
                                onChange={(event) =>
                                  setBuffAttribute(
                                    attribute,
                                    Number.isNaN(event.target.valueAsNumber) ? 0 : event.target.valueAsNumber,
                                  )
                                }
                              />
                              {attributeIssues.map((issue) => (
                                <span className="error" role="alert" key={attribute}>
                                  {hardIssueMessage(issue)}
                                </span>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                      {issuesOf("buffNeedsAttribute").map((issue) => (
                        <span className="error" role="alert" key={issue.kind}>
                          {hardIssueMessage(issue)}
                        </span>
                      ))}
                      <button
                        className="btn"
                        type="button"
                        onClick={() => form.setValue("buff", null, { shouldDirty: true })}
                      >
                        {copy.removeBuff}
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="hint">{copy.noBuff}</p>
                      <button
                        className="btn"
                        type="button"
                        onClick={() => form.setValue("buff", newBuff(), { shouldDirty: true })}
                      >
                        {copy.addBuff}
                      </button>
                    </>
                  )}
                </fieldset>

              </details>

              {actionError &&
                actionError !== "localVisualsFailed" &&
                actionError !== "localVisualsGameplayInvalid" &&
                actionError !== "hardValidationBlocking" && (
                  <div className="status-banner status-error">{copy[actionError]}</div>
                )}
              <button className="btn" type="submit" disabled={busy}>
                {busy ? copy.saving : copy.saveDraft}
              </button>
            </form>
          </section>
        </div>
      )}

      <div className="blueprint-action-bar">
        {draft.status === "REVIEWABLE" && !previewStale && (
          <button
            className="btn btn-primary"
            type="button"
            onClick={onArchive}
            disabled={busy || generation.phase === "streaming" || hasHardIssues}
          >
            {copy.archiveDish}
          </button>
        )}
        {draft.status !== "ARCHIVED" && draft.status !== "DISCARDED" && (
          <button
            className="btn btn-danger"
            type="button"
            onClick={() => setConfirmingDiscard(true)}
            disabled={busy || generation.phase === "streaming"}
          >
            {copy.discardDraft}
          </button>
        )}
      </div>

      {categoryPickerOpen && (
        <CategoryPickerModal
          onPick={(value) => {
            form.setValue("categoryLabel", value, { shouldDirty: true });
            setCategoryPickerOpen(false);
          }}
          onClose={() => setCategoryPickerOpen(false)}
        />
      )}
      {tagPickerOpen && (
        <TagPickerModal
          onPick={(value) => toggleTag(value)}
          onClose={() => setTagPickerOpen(false)}
        />
      )}
      {ingredientPickerOpen && (
        <IngredientPickerModal
          onAdd={(item, catalogVersion) => addIngredient(item, catalogVersion)}
          onClose={() => setIngredientPickerOpen(false)}
        />
      )}
      {confirmingDiscard && (
        <PixelModal
          title={copy.discardBlueprintTitle}
          description={copy.discardDraftConfirm}
          onClose={() => setConfirmingDiscard(false)}
          footer={
            <>
              <button className="btn btn-danger" type="button" onClick={() => void onConfirmDiscard()}>
                {copy.discardDraft}
              </button>
              <button className="btn" type="button" onClick={() => setConfirmingDiscard(false)}>
                {copy.cancelDelete}
              </button>
            </>
          }
        >
          <p>{copy.discardBlueprintMessage}</p>
        </PixelModal>
      )}
    </main>
  );
}
