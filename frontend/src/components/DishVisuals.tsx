import { useState } from "react";
import { assetUrl } from "../api/client";
import { useCopy } from "../i18n/locale";
import { DownloadableImage } from "./DownloadableImage";

type DishVisualsProps = {
  name: string;
  originalId?: string | null;
  previewId?: string | null;
  iconId?: string | null;
  frameClass: string;
  /** Kept for callers; the thumbnail strip already shows the icon. */
  iconBadge?: boolean;
};

export type DishView = "preview" | "original" | "icon";

/**
 * Clickable picture gallery (Tech Pack T4B). The main frame shows one view;
 * the thumbnail strip below switches between the attribute preview (only for
 * three-picture dishes), the original photo and the 16×16 game icon.
 */
export function DishVisuals({ name, originalId, previewId, iconId, frameClass, iconBadge = false }: DishVisualsProps) {
  const copy = useCopy();
  const urls: Record<DishView, string | null> = {
    preview: assetUrl(previewId),
    original: assetUrl(originalId),
    icon: assetUrl(iconId),
  };
  const views = (["preview", "original", "icon"] as const).filter((view) => urls[view]);
  const fallback = views[0] ?? null;
  // Reset to the best view whenever the pictures change (another draft, a new round).
  const signature = `${previewId ?? ""}|${originalId ?? ""}|${iconId ?? ""}`;
  const [selection, setSelection] = useState<{ signature: string; view: DishView | null }>({
    signature,
    view: fallback,
  });
  const active =
    selection.signature === signature && selection.view && views.includes(selection.view)
      ? selection.view
      : fallback;

  if (!active) {
    return null;
  }

  const labels: Record<DishView, string> = {
    preview: copy.galleryPreview,
    original: copy.galleryOriginal,
    icon: copy.galleryIcon,
  };
  const alts: Record<DishView, string> = {
    preview: copy.previewImageAlt.replace("{name}", name),
    original: copy.originalImageAlt.replace("{name}", name),
    icon: copy.iconImageAlt.replace("{name}", name),
  };
  const downloadNames: Record<DishView, string> = {
    preview: `${name}${copy.previewDownloadSuffix}`,
    original: `${name}${copy.galleryOriginalDownloadSuffix}`,
    icon: `${name}${copy.galleryIconDownloadSuffix}`,
  };
  const activeUrl = urls[active] ?? "";
  const showBadge = iconBadge && views.length < 2 && active !== "icon" && urls.icon;

  return (
    <div className="dish-visuals" data-active-view={active}>
      <div className={`dish-visuals__primary ${frameClass}${active === "icon" ? " is-icon" : ""}`}>
        {active === "icon" ? (
          <div className="dish-visuals__icon-stage">
            <DownloadableImage
              src={activeUrl}
              alt={alts.icon}
              downloadName={downloadNames.icon}
              width={160}
              height={160}
              style={{ imageRendering: "pixelated" }}
            />
          </div>
        ) : (
          <DownloadableImage src={activeUrl} alt={alts[active]} downloadName={downloadNames[active]} />
        )}
        {showBadge && (
          <figure className="dish-visuals__icon">
            <img src={urls.icon ?? ""} alt={alts.icon} width={64} height={64} />
          </figure>
        )}
      </div>
      {views.length >= 2 && (
        <div className="dish-visuals__thumbs" role="group" aria-label={copy.galleryLabel}>
          {views.map((view) => (
            <button
              key={view}
              type="button"
              className={`dish-visuals__thumb is-${view}${view === active ? " is-active" : ""}`}
              aria-pressed={view === active}
              onClick={() => setSelection({ signature, view })}
            >
              <img src={urls[view] ?? ""} alt="" loading="lazy" />
              <span>{labels[view]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
