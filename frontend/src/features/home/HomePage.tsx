import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiClient, assetUrl, getCsrfToken } from "../../api/client";
import homeHeroBannerUrl from "../../assets/brand/home-hero-banner.webp";
import { GameUiIcon, SpecificIcon } from "../../components/ui/GameAssetIcon";
import { PixelModal } from "../../components/ui/PixelModal";
import type { components } from "../../api/generated/schema";
import { useCopy } from "../../i18n/locale";
import { GamePixelTooltip } from "../../components/ui/GamePixelTooltip";
import { ParchmentSkeleton } from "../../components/ui/ParchmentSkeleton";

type DraftSortBy = "updatedAt" | "createdAt";
type DraftSortOrder = "desc" | "asc";

const PAGE_SIZE = 10;
const VALID_SORT_FIELDS: ReadonlySet<string> = new Set([
  "updatedAt",
  "createdAt",
]);
const VALID_SORT_ORDERS: ReadonlySet<string> = new Set(["desc", "asc"]);

type DraftsResponse = components["schemas"]["DraftPage"];

async function loadDrafts(params: {
  page: number;
  sortBy: DraftSortBy;
  sortOrder: DraftSortOrder;
}): Promise<DraftsResponse> {
  const { data, error } = await apiClient.GET("/api/v1/drafts", {
    params: {
      query: {
        page: params.page,
        pageSize: PAGE_SIZE,
        sortBy: params.sortBy,
        sortOrder: params.sortOrder,
      },
    },
  });
  if (error || !data) {
    throw new Error("load failed");
  }
  return data;
}

/**
 * The tavern portals stay visible even when the draft list is empty.
 * URL state: page / sortBy / sortOrder live in the query string so a refresh
 * or a back/forward navigation restores the exact view. Invalid values are
 * normalized to the defaults with replace navigation, changing the sort
 * resets to page 1, and the server-clamped page is written back to the URL.
 */
export function HomePage({ pollIntervalMs = 2000 }: { pollIntervalMs?: number }) {
  const copy = useCopy();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const [confirmingDraftId, setConfirmingDraftId] = useState<string | null>(null);

  const rawSortBy = searchParams.get("sortBy") ?? "updatedAt";
  const rawSortOrder = searchParams.get("sortOrder") ?? "desc";
  const rawPage = Number(searchParams.get("page") ?? "1");
  const sortBy: DraftSortBy = VALID_SORT_FIELDS.has(rawSortBy)
    ? (rawSortBy as DraftSortBy)
    : "updatedAt";
  const sortOrder: DraftSortOrder = VALID_SORT_ORDERS.has(rawSortOrder)
    ? (rawSortOrder as DraftSortOrder)
    : "desc";
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const query = useQuery({
    queryKey: ["drafts", page, sortBy, sortOrder],
    queryFn: () => loadDrafts({ page, sortBy, sortOrder }),
  });
  const { isPending } = query;

  // The server clamps out-of-range requests (a deleted last item of a page or
  // a deep link past the end) to the last valid page; that effective page in
  // the response drives the pager and is normalized into the URL below.
  const effectivePage = query.data?.page ?? page;

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    let changed = false;
    const rawPageParam = searchParams.get("page");
    const rawSortByParam = searchParams.get("sortBy");
    const rawSortOrderParam = searchParams.get("sortOrder");

    // Keep a clean root URL while still replacing explicitly invalid values
    // instead of adding another browser-history entry.
    if (rawPageParam !== null && rawPageParam !== String(page)) {
      next.set("page", String(page));
      changed = true;
    }
    if (rawSortByParam !== null && rawSortByParam !== sortBy) {
      next.set("sortBy", sortBy);
      changed = true;
    }
    if (rawSortOrderParam !== null && rawSortOrderParam !== sortOrder) {
      next.set("sortOrder", sortOrder);
      changed = true;
    }

    // A successful response can clamp a deep link or a page that became
    // invalid after deleting its final draft. Persist that effective page so
    // refresh/back navigation returns to a valid view.
    const serverPage = query.data?.page;
    if (serverPage !== undefined && serverPage !== page && serverPage >= 1) {
      next.set("page", String(serverPage));
      changed = true;
    }

    if (changed) {
      setSearchParams(next, { replace: true });
    }
  }, [page, query.data?.page, searchParams, setSearchParams, sortBy, sortOrder]);


  // M13 Task 57: while ANY visible draft (including one on another page) is
  // generating server-side, keep the dashboard fresh so a just-finished
  // generation is reflected without a manual reload. The server flag covers
  // every page of the visible set; the first poll to observe it false after a
  // running sequence performs one final refresh so an off-page generation
  // finishing between polls is never left stale. The interval belongs to the
  // query key being shown: page/sort navigation tears it down and resets the
  // running history so stale transitions never fire extra requests.
  const hasRunningGeneration = query.data?.hasRunningGeneration ?? false;
  const pollingStateRef = useRef<{
    key: string;
    wasRunning: boolean;
  }>({ key: "", wasRunning: false });
  useEffect(() => {
    const pollingKey = `${page}:${sortBy}:${sortOrder}`;
    const state = pollingStateRef.current;
    const keyChanged = state.key !== pollingKey;
    const wasRunning = keyChanged ? false : state.wasRunning;
    pollingStateRef.current = { key: pollingKey, wasRunning: hasRunningGeneration };
    if (!hasRunningGeneration) {
      if (wasRunning && !keyChanged) {
        void queryClient.invalidateQueries({ queryKey: ["drafts"] });
      }
      return;
    }
    const interval = window.setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: ["drafts"] });
    }, pollIntervalMs);
    return () => window.clearInterval(interval);
  }, [hasRunningGeneration, page, sortBy, sortOrder, pollIntervalMs, queryClient]);

  function applySort(nextSortBy: DraftSortBy, nextSortOrder: DraftSortOrder) {
    setSearchParams(
      { page: "1", sortBy: nextSortBy, sortOrder: nextSortOrder },
      { replace: false },
    );
  }

  function goToPage(nextPage: number) {
    setSearchParams({ page: String(nextPage), sortBy, sortOrder });
  }

  async function onConfirmDiscard(draftId: string) {
    setConfirmingDraftId(null);
    setDeleting((current) => new Set(current).add(draftId));
    const headers: Record<string, string> = {};
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      headers["X-PTS-CSRF"] = csrfToken;
    }
    try {
      const response = await fetch(
        `/api/v1/drafts/${encodeURIComponent(draftId)}/discard`,
        { method: "POST", credentials: "same-origin", headers },
      );
      if (response.ok) {
        await queryClient.invalidateQueries({ queryKey: ["drafts"] });
      }
    } finally {
      setDeleting((current) => {
        const next = new Set(current);
        next.delete(draftId);
        return next;
      });
    }
  }

  const totalPages = query.data?.totalPages ?? 0;
  const total = query.data?.total ?? 0;
  const items = query.data?.items ?? [];

  return (
    <main className="home-page" aria-labelledby="home-title">
      <section className="hero" aria-label={copy.heroAlt}>
        <div className="hero-media">
          {/* T5A: the de-yellowed tavern banner, shown whole (no crop, no overlaid text). */}
          <img src={homeHeroBannerUrl} alt={copy.heroAlt} width={1600} height={686} />
        </div>
      </section>

      <h1 id="home-title" className="visually-hidden">{copy.productName}</h1>
      <nav className="home-portal-grid" aria-label={copy.quickLinksLabel}>
        <Link to="/create?mode=gus">
          <img src="/assets/ui/gus-portrait-2.png" alt="" width={60} height={60} />
          <span><strong>{copy.askGus}</strong>{copy.portalGus}</span>
        </Link>
        <Link to="/create?mode=blueprint">
          <SpecificIcon name="blueprint" size={48} />
          <span><strong>{copy.blueprint}</strong>{copy.portalBlueprint}</span>
        </Link>
        <Link to="/menus">
          <GameUiIcon name="collections" size={48} />
          <span><strong>{copy.menuStudioTitle}</strong>{copy.portalMenu}</span>
        </Link>
      </nav>

      {(isPending || query.isError || total > 0) && (
        <section className="home-drafts" aria-labelledby="my-drafts-title">
          <div className="page-header">
            <div>
              <h2 id="my-drafts-title" className="section-title">{copy.myDrafts}</h2>
            </div>
            <div className="draft-toolbar">
              <div className="draft-sort" role="group" aria-label={copy.draftSortLabel}>
                <button
                  className={`btn btn-ghost draft-sort__field${sortBy === "updatedAt" ? " is-active" : ""}`}
                  type="button"
                  aria-pressed={sortBy === "updatedAt"}
                  aria-label={
                    sortBy === "updatedAt"
                      ? copy.draftSortFieldActive
                          .replace("{field}", copy.sortUpdatedAt)
                          .replace(
                            "{direction}",
                            sortOrder === "desc"
                              ? copy.sortDirectionDesc
                              : copy.sortDirectionAsc,
                          )
                      : copy.sortUpdatedAt
                  }
                  onClick={() =>
                    applySort(
                      "updatedAt",
                      sortBy === "updatedAt" ? sortOrder : "desc",
                    )
                  }
                >
                  {copy.sortUpdatedAt}
                </button>
                <button
                  className={`btn btn-ghost draft-sort__field${sortBy === "createdAt" ? " is-active" : ""}`}
                  type="button"
                  aria-pressed={sortBy === "createdAt"}
                  aria-label={
                    sortBy === "createdAt"
                      ? copy.draftSortFieldActive
                          .replace("{field}", copy.sortCreatedAt)
                          .replace(
                            "{direction}",
                            sortOrder === "desc"
                              ? copy.sortDirectionDesc
                              : copy.sortDirectionAsc,
                          )
                      : copy.sortCreatedAt
                  }
                  onClick={() =>
                    applySort(
                      "createdAt",
                      sortBy === "createdAt" ? sortOrder : "desc",
                    )
                  }
                >
                  {copy.sortCreatedAt}
                </button>
                <button
                  className={`btn btn-ghost draft-sort__field draft-sort__field--direction${sortOrder === "desc" ? " is-active" : ""}`}
                  type="button"
                  aria-pressed={sortOrder === "desc"}
                  onClick={() =>
                    applySort(sortBy, sortOrder === "desc" ? "asc" : "desc")
                  }
                >
                  {sortOrder === "desc"
                    ? copy.sortDirectionDesc
                    : copy.sortDirectionAsc}
                </button>
              </div>
            </div>
          </div>
          {isPending && <ParchmentSkeleton inline rows={3} />}
          {query.isError && query.data && (
            <div className="status-banner status-warning">{copy.draftsLoadFailed}</div>
          )}
          {query.isError && !query.data && (
            <div className="status-banner status-error">{copy.draftsLoadFailed}</div>
          )}
          <ul className="draft-grid" style={{ listStyle: "none", padding: 0 }}>
            {items.map((draft) => (
              <li key={draft.draftId} className="draft-card">
                <Link
                  className="draft-card-main"
                  to={`/drafts/${draft.draftId}`}
                  aria-label={draft.displayName || copy.unnamedDraft}
                >
                  <DraftThumb draft={draft} />
                  <span>
                    <h3>{draft.displayName || copy.unnamedDraft}</h3>
                    <span className="draft-meta">
                      <span className={`status-chip${draft.status === "FAILED" ? " error" : draft.status.includes("GENERATING") ? " generating" : ""}`}>
                        {copy.draftStatusLabels[draft.status] ?? draft.status}
                      </span>
                    </span>
                  </span>
                </Link>
                {draft.status !== "ARCHIVED" && draft.status !== "DISCARDED" && (
                  <GamePixelTooltip title={copy.discardDraft} lines={[draft.displayName || copy.unnamedDraft]}>
                    <button
                      className="icon-remove"
                      type="button"
                      aria-label={deleting.has(draft.draftId) ? copy.discardingDraft : copy.discardDraft}
                      onClick={() => setConfirmingDraftId(draft.draftId)}
                      disabled={deleting.has(draft.draftId)}
                    >
                      ×
                    </button>
                  </GamePixelTooltip>
                )}
              </li>
            ))}
          </ul>
          {total > 0 && (
            <nav
              className="draft-pagination"
              aria-label={copy.myDrafts}
            >
              <button
                className="btn btn-ghost"
                type="button"
                onClick={() => goToPage(effectivePage - 1)}
                disabled={effectivePage <= 1}
              >
                {copy.previousPage}
              </button>
              <span
                className="draft-pagination__meta"
                role="status"
                aria-label={`${copy.pageIndicator
                  .replace("{current}", String(effectivePage))
                  .replace("{total}", String(Math.max(totalPages, 1)))}, ${copy.draftsCount.replace("{count}", String(total))}`}
              >
                {copy.pageIndicator
                  .replace("{current}", String(effectivePage))
                  .replace("{total}", String(Math.max(totalPages, 1)))}
                <span aria-hidden="true"> · </span>
                {copy.draftsCount.replace("{count}", String(total))}
              </span>
              <button
                className="btn btn-ghost"
                type="button"
                onClick={() => goToPage(effectivePage + 1)}
                disabled={effectivePage >= totalPages}
              >
                {copy.nextPage}
              </button>
            </nav>
          )}
        </section>
      )}

      {confirmingDraftId && (
        <PixelModal
          title={copy.discardDraftTitle}
          description={copy.deleteDraftConfirm}
          onClose={() => setConfirmingDraftId(null)}
          footer={
            <>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => void onConfirmDiscard(confirmingDraftId)}
              >
                {copy.discardDraft}
              </button>
              <button className="btn" type="button" onClick={() => setConfirmingDraftId(null)}>
                {copy.cancelDelete}
              </button>
            </>
          }
        >
          <p>{copy.discardDraftMessage}</p>
        </PixelModal>
      )}
    </main>
  );
}

/**
 * Draft card thumbnail (Tech Pack T4D): the photo, else the 16×16 pixel icon
 * (pixel-only blueprints), else the plain mode glyph. The status glyph rides
 * along as a small corner badge whenever a picture is shown.
 */
function DraftThumb({ draft }: { draft: components["schemas"]["DraftSummary"] }) {
  const photo = assetUrl(draft.originalImageAssetId);
  const icon = photo ? null : assetUrl(draft.icon16AssetId);
  const glyph = draft.status === "ARCHIVED" ? "✓" : draft.mode === "BLUEPRINT" ? "✎" : "?";
  const glyphClass = `draft-card-icon${draft.status === "ARCHIVED" ? " draft-card-icon--archived" : ""}`;
  if (!photo && !icon) {
    return (
      <span className={glyphClass} aria-hidden="true">
        {glyph}
      </span>
    );
  }
  return (
    <span className="draft-card-visual" aria-hidden="true">
      <img
        className={`draft-card-thumb${icon ? " is-pixel" : ""}`}
        src={photo ?? icon ?? undefined}
        alt=""
        width={48}
        height={48}
        loading="lazy"
      />
      <span className={`${glyphClass} draft-card-icon--badge`}>{glyph}</span>
    </span>
  );
}
