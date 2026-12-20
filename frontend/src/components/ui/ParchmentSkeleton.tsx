import { useCopy } from "../../i18n/locale";

type ParchmentSkeletonProps = {
  /** How many placeholder rows to shimmer. */
  rows?: number;
  /** Page heading kept on screen while loading (full-page variant only). */
  title?: string;
  /** Render just the shimmer card inside an existing page section. */
  inline?: boolean;
};

/**
 * In-page loading placeholder on parchment (Tech Pack T5A), matching the
 * cold-start loading screen. Screen readers hear "loading".
 */
export function ParchmentSkeleton({ rows = 3, title, inline = false }: ParchmentSkeletonProps) {
  const copy = useCopy();
  const card = (
    <div className="parchment-skeleton" role="status" aria-live="polite" aria-busy="true">
      <span className="visually-hidden">{copy.loading}</span>
      <span className="parchment-skeleton__line is-title" aria-hidden="true" />
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className="parchment-skeleton__line" aria-hidden="true" />
      ))}
    </div>
  );
  if (inline) {
    return card;
  }
  return (
    <main className="parchment-skeleton-page">
      {title && <h1>{title}</h1>}
      {card}
    </main>
  );
}
