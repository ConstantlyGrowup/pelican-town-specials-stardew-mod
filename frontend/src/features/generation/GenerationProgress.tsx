import { useCopy } from "../../i18n/locale";
import type { GenerationStage } from "../../api/ndjson";

type GenerationProgressProps = {
  currentStage: GenerationStage | null;
  succeededStages: GenerationStage[];
  skippedStages?: GenerationStage[];
  blueprint?: boolean;
  totalStages: number | null;
  preparingLabel?: string;
  onCancel?: () => void;
  /**
   * "banner" is the full-width card; "panel" is the compact vertical card set
   * beside the river in the Ask Gus waiting hub (Tech Pack T9B).
   */
  variant?: "banner" | "panel";
};

const GENERATION_STAGES: GenerationStage[] = [
  "INPUT_VALIDATION",
  "DISH_ANALYSIS",
  "GAMEPLAY_DESIGN",
  "INGREDIENT_MAPPING",
  "VISUAL_BRIEF",
  "ICON_GENERATION_AND_NORMALIZATION",
  "PREVIEW_ART_GENERATION_AND_COMPOSITION",
  "RESULT_VALIDATION",
  "ATOMIC_PROMOTION",
];
const GUS_STAGES: ReadonlySet<GenerationStage> = new Set([
  "DISH_ANALYSIS", "GAMEPLAY_DESIGN", "INGREDIENT_MAPPING",
]);

/**
 * Progress UI driven purely by real stage events. The completed count is the
 * number of `stage.succeeded` events received. The panel's percentage is that
 * same count over the round's total: it never moves on a timer.
 */
export function GenerationProgress({
  currentStage,
  succeededStages,
  skippedStages = [],
  blueprint = false,
  totalStages,
  preparingLabel,
  onCancel,
  variant = "banner",
}: GenerationProgressProps) {
  const copy = useCopy();
  const completed = succeededStages.length;
  const total = totalStages;
  const activeStages = GENERATION_STAGES.filter(
    (stage) => !skippedStages.includes(stage) && !(blueprint && GUS_STAGES.has(stage)),
  );
  const stageCountText =
    total === null
      ? null
      : copy.stagesCompleted
          .replace("{succeeded}", String(completed))
          .replace("{total}", String(total));

  const panel = variant === "panel";
  const percent = total ? Math.min(100, Math.round((completed / total) * 100)) : null;

  return (
    <section
      className={panel ? "generation-card generation-card--panel" : "card generation-card"}
      aria-label={copy.generationProgressHeading}
    >
      {panel ? (
        <>
          <div className="generation-panel__head">
            <img src="/assets/ui/gus-portrait-2.png" alt={copy.gusName} width={48} height={48} />
            <h2>{copy.generationProgressHeading}</h2>
            {percent !== null && <strong className="generation-panel__percent">{`${percent}%`}</strong>}
          </div>
          <div
            className="generation-panel__bar"
            role="progressbar"
            aria-label={copy.generationProgressHeading}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent ?? undefined}
            aria-valuetext={stageCountText ?? undefined}
          >
            <span style={{ width: `${percent ?? 0}%` }} />
          </div>
        </>
      ) : (
        <h2>{copy.generationProgressHeading}</h2>
      )}
      <div
        className="generation-live"
        aria-live="polite"
        aria-label={
          currentStage
            ? copy.currentStageAria.replace(
                "{stage}",
                copy.generationStageLabels[currentStage],
              )
            : undefined
        }
      >
        {preparingLabel && (
          <p className={panel ? "generation-panel__note" : "status-banner status-warning"}>{preparingLabel}</p>
        )}
        {stageCountText && <p className="generation-count">{stageCountText}</p>}
      </div>
      <ol className="generation-stage-list">
        {activeStages.map((stage) => {
          const done = succeededStages.includes(stage);
          const current = currentStage === stage;
          return (
            <li
              key={stage}
              className={`generation-stage${done ? " done" : ""}${current ? " current" : ""}`}
              aria-current={current ? "step" : undefined}
            >
              <span className="generation-stage__marker" aria-hidden="true">
                {done ? "✓" : current ? "›" : "·"}
              </span>
              <span>{copy.generationStageLabels[stage]}</span>
            </li>
          );
        })}
      </ol>
      {onCancel && (
        <button className={panel ? "btn btn-small" : "btn btn-secondary"} type="button" onClick={onCancel}>
          {copy.cancelGeneration}
        </button>
      )}
    </section>
  );
}
