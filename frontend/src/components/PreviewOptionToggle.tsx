import { useId, useState } from "react";
import { useCopy } from "../i18n/locale";

const comparisonAssets = import.meta.glob<string>("../assets/brand/preview-compare-tip.png", {
  eager: true,
  import: "default",
  query: "?url",
});
const comparisonUrl = comparisonAssets["../assets/brand/preview-compare-tip.png"];

type PreviewOptionToggleProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
};

export function PreviewOptionToggle({ checked, onChange, disabled }: PreviewOptionToggleProps) {
  const copy = useCopy();
  const helpId = useId();
  const [dismissed, setDismissed] = useState(false);

  return (
    <div className="preview-option">
      <label className="preview-option__label">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        <span>{copy.attributePreviewOption}</span>
      </label>
      <div className="preview-option__help" onMouseEnter={() => setDismissed(false)}>
        <button
          type="button"
          className="preview-option__help-button"
          aria-label={copy.attributePreviewHelp}
          aria-describedby={helpId}
          onFocus={() => setDismissed(false)}
          onClick={() => setDismissed(false)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setDismissed(true);
          }}
        >
          ?
        </button>
        <div
          id={helpId}
          className="preview-option__tooltip"
          role="tooltip"
          hidden={dismissed}
        >
          {comparisonUrl ? (
            <img className="preview-option__comparison-image" src={comparisonUrl} alt="" />
          ) : (
            <div className="preview-option__illustration" aria-hidden="true">
              <div className="preview-option__photo"></div>
              <span>→</span>
              <div className="preview-option__photo preview-option__photo--annotated">
                <span></span>
              </div>
            </div>
          )}
          <div className="preview-option__comparison-labels">
            <span>{copy.originalPhotoLabel}</span>
            <span>{copy.attributePreviewLabel}</span>
          </div>
          <p>{copy.attributePreviewExplanation}</p>
        </div>
      </div>
    </div>
  );
}
