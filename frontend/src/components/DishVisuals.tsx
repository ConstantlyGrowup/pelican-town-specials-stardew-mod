import { assetUrl } from "../api/client";
import { useCopy } from "../i18n/locale";
import { DownloadableImage } from "./DownloadableImage";

type DishVisualsProps = {
  name: string;
  originalId?: string | null;
  previewId?: string | null;
  iconId?: string | null;
  frameClass: string;
  iconBadge?: boolean;
};

export function DishVisuals({
  name, originalId, previewId, iconId, frameClass, iconBadge = false,
}: DishVisualsProps) {
  const copy = useCopy();
  const originalUrl = assetUrl(originalId);
  const previewUrl = assetUrl(previewId);
  const iconUrl = assetUrl(iconId);
  const showSourceThumbnail = originalUrl && previewUrl && originalUrl !== previewUrl;
  const showPrimary = Boolean(previewUrl || originalUrl);
  const showBadge = iconBadge && showPrimary;
  const originalAlt = copy.originalImageAlt.replace("{name}", name);
  const icon = iconUrl && (
    <figure className="dish-visuals__icon">
      <img src={iconUrl} alt={copy.iconImageAlt.replace("{name}", name)} width={64} height={64} />
      {!showBadge && <figcaption>{copy.iconMeta16}</figcaption>}
    </figure>
  );
  if (!showPrimary && !icon) return null;

  return (
    <div className="dish-visuals">
      {showPrimary && (
        <div className={`dish-visuals__primary ${frameClass}`}>
          {previewUrl ? (
            <DownloadableImage
              src={previewUrl}
              alt={copy.previewImageAlt.replace("{name}", name)}
              downloadName={`${name}${copy.previewDownloadSuffix}`}
            />
          ) : originalUrl && <img src={originalUrl} alt={originalAlt} />}
          {showBadge && icon}
        </div>
      )}
      {(showSourceThumbnail || (!showBadge && icon)) && (
        <div className="dish-visuals__details">
          {showSourceThumbnail && (
            <figure className="dish-visuals__source">
              <img src={originalUrl} alt={originalAlt} loading="lazy" />
              <figcaption>{copy.originalPhotoLabel}</figcaption>
            </figure>
          )}
          {!showBadge && icon}
        </div>
      )}
    </div>
  );
}
