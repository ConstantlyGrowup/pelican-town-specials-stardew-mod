import appIconUrl from "../../assets/brand/app-icon.png";
import { useCopy } from "../../i18n/locale";

/**
 * Full-window warm parchment loading card (Tech Pack T5A). It matches the
 * desktop launcher's cold-start splash pixel for pixel, so the hand-over from
 * the native splash to the web app is seamless.
 */
export function AppLoadingScreen() {
  const copy = useCopy();
  return (
    <div className="app-loading-screen">
      <div className="app-loading-card" role="status" aria-live="polite">
        <img className="app-loading-card__mark" src={appIconUrl} alt="" width={64} height={64} />
        <strong className="app-loading-card__name">{copy.productName}</strong>
        <span className="app-loading-card__sub">{copy.appLoadingMessage}</span>
        <span className="app-loading-card__bar" aria-hidden="true">
          <span />
        </span>
      </div>
    </div>
  );
}
