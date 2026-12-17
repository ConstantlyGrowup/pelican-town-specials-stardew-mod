import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiClient, assetUrl } from "../../api/client";
import { DishVisuals } from "../../components/DishVisuals";
import { DishSlot } from "../../components/ui/DishSlot";
import { PixelModal } from "../../components/ui/PixelModal";
import { GameUiIcon } from "../../components/ui/GameAssetIcon";
import type { components } from "../../api/generated/schema";
import { useCopy } from "../../i18n/locale";
import { FISH_SPECIES } from "../fishing/fishingCatalog";
import { fetchWillyShop, FISHING_SHOP_QUERY_KEY } from "../fishing/fishingQueries";
import willyPortraitUrl from "../../assets/fishing/willy-portrait.png";
import { WillyShopModal } from "./WillyShopModal";
import { FishingCodexPanel } from "./FishingCodexPanel";
import { AchievementsPanel } from "./AchievementsPanel";
import trophyUrl from "../../assets/ui/t7/icon-achievement-trophy.png";
import { ACHIEVEMENTS_QUERY_KEY, fetchAchievements } from "../achievements/achievementStore";
import {
  clearSelection,
  clearSelectionFor,
  getSelectedDishIds,
  subscribeSelection,
  toggleSelection,
} from "./selectionStore";
import { ParchmentSkeleton } from "../../components/ui/ParchmentSkeleton";

type CookbookDishSummary = components["schemas"]["CookbookDishSummary"];
type CookbookDishDetail = components["schemas"]["CookbookDishDetail"];

const COOKBOOK_PAGE_SIZE = 8;

type CookbookTab = "dishes" | "fishing" | "achievements";

function parsePage(value: string | null): number {
  if (value === null || !/^\d+$/.test(value)) {
    return 1;
  }
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

async function loadCookbook(): Promise<CookbookDishSummary[]> {
  const { data, error } = await apiClient.GET("/api/v1/cookbook");
  if (error || !data) {
    throw new Error("load failed");
  }
  return data.items;
}

async function loadCookbookDish(dishId: string): Promise<CookbookDishDetail> {
  const { data, error } = await apiClient.GET("/api/v1/cookbook/{dish_id}", {
    params: { path: { dish_id: dishId } },
  });
  if (error || !data) {
    throw new Error("load failed");
  }
  return data;
}

export function CookbookPage() {
  const copy = useCopy();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [shopOpen, setShopOpen] = useState(false);
  const shop = useQuery({ queryKey: FISHING_SHOP_QUERY_KEY, queryFn: fetchWillyShop });
  const achievements = useQuery({
    queryKey: ACHIEVEMENTS_QUERY_KEY,
    queryFn: fetchAchievements,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const [activeDishId, setActiveDishId] = useState<string | null>(null);
  const [batchConfirmOpen, setBatchConfirmOpen] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchError, setBatchError] = useState(false);
  const [composeBusy, setComposeBusy] = useState(false);
  const [composeError, setComposeError] = useState(false);
  const selectedIds = useSyncExternalStore(subscribeSelection, getSelectedDishIds);
  const query = useQuery({
    queryKey: ["cookbook"],
    queryFn: loadCookbook,
  });
  const allDishes = query.data ?? [];
  const totalPages = Math.ceil(allDishes.length / COOKBOOK_PAGE_SIZE);
  const requestedPage = parsePage(searchParams.get("page"));
  // Tech Pack T4C: the fish codex & badges live in a second tab (?tab=fishing);
  // Tech Pack T7C adds achievements & stickers (?tab=achievements).
  const rawTab = searchParams.get("tab");
  const tab: CookbookTab = rawTab === "fishing" || rawTab === "achievements" ? rawTab : "dishes";

  function setTab(next: CookbookTab) {
    const params = new URLSearchParams(searchParams);
    if (next === "dishes") {
      params.delete("tab");
    } else {
      params.set("tab", next);
    }
    setSearchParams(params);
  }
  const currentPage = totalPages === 0 ? 1 : Math.min(requestedPage, totalPages);
  const pageStart = (currentPage - 1) * COOKBOOK_PAGE_SIZE;
  const pageDishes = allDishes.slice(pageStart, pageStart + COOKBOOK_PAGE_SIZE);

  // Tech Pack T4: carry the selected dishes straight into a new themed menu.
  async function onComposeMenu() {
    setComposeBusy(true);
    setComposeError(false);
    const dishIds = allDishes.map((dish) => dish.dishId).filter((id) => selectedIds.has(id));
    const { data, error } = await apiClient.POST("/api/v1/menus", {
      body: { title: copy.menuDefaultTitle, dishIds },
    });
    setComposeBusy(false);
    if (error || !data) {
      setComposeError(true);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["menus"] });
    navigate(`/menus/${data.menuId}`);
  }

  function setPage(page: number, replace = false) {
    const next = new URLSearchParams(searchParams);
    if (page <= 1) {
      next.delete("page");
    } else {
      next.set("page", String(page));
    }
    setSearchParams(next, { replace });
  }

  useEffect(() => {
    if (!query.data) {
      return;
    }
    const rawPage = searchParams.get("page");
    if (rawPage === null && currentPage === 1) {
      return;
    }
    const canonicalPage = currentPage === 1 ? null : String(currentPage);
    if (rawPage !== canonicalPage) {
      const next = new URLSearchParams(searchParams);
      if (canonicalPage === null) {
        next.delete("page");
      } else {
        next.set("page", canonicalPage);
      }
      setSearchParams(next, { replace: true });
    }
  }, [currentPage, query.data, searchParams, setSearchParams]);

  const detailQueries = useQueries({
    queries: pageDishes.map((dish) => ({
      queryKey: ["cookbook", dish.dishId],
      queryFn: () => loadCookbookDish(dish.dishId),
      staleTime: 5 * 60 * 1000,
      enabled: dish.icon16AssetId === undefined,
    })),
  });
  const detailById = new Map<string, CookbookDishDetail>();
  pageDishes.forEach((dish, index) => {
    const detail = detailQueries[index]?.data;
    if (detail) {
      detailById.set(dish.dishId, detail);
    }
  });
  const activeDish =
    pageDishes.find((dish) => dish.dishId === activeDishId) ?? pageDishes[0];
  const activeDetail = activeDish ? detailById.get(activeDish.dishId) : undefined;

  // The batch delete reuses the per-dish tombstone endpoint sequentially so
  // the cascade (visuals, source drafts) keeps its single-dish guarantees;
  // failures leave the remaining selection intact for a retry.
  async function onConfirmBatchDelete() {
    const ids = [...selectedIds];
    if (ids.length === 0) {
      return;
    }
    setBatchConfirmOpen(false);
    setBatchError(false);
    setBatchBusy(true);
    let failed = 0;
    for (const dishId of ids) {
      const { error } = await apiClient.DELETE("/api/v1/cookbook/{dish_id}", {
        params: { path: { dish_id: dishId } },
      });
      if (error) {
        failed += 1;
      } else {
        clearSelectionFor(dishId);
      }
    }
    await queryClient.invalidateQueries({ queryKey: ["cookbook"] });
    setBatchBusy(false);
    if (failed > 0) {
      setBatchError(true);
    }
  }

  return (
    <main className="cookbook-page">
      <header className="collection-top">
        <h1 className="visually-hidden">{copy.cookbookTitle}</h1>
        <div className="cookbook-tabs" role="tablist" aria-label={copy.cookbookTabsLabel}>
          <button type="button" role="tab" aria-selected={tab === "dishes"}
            className="cookbook-tab" onClick={() => setTab("dishes")}>
            <GameUiIcon name="collections" size={28} />
            {copy.cookbookTabDishes} ({query.data?.length ?? "—"})
          </button>
          <button type="button" role="tab" aria-selected={tab === "fishing"}
            className="cookbook-tab" onClick={() => setTab("fishing")}>
            <img src={FISH_SPECIES[0].sprite} alt="" width={28} height={28} />
            {copy.cookbookTabFishing} ({shop.data?.caughtSpeciesIds.length ?? "—"}/{FISH_SPECIES.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === "achievements"}
            className="cookbook-tab" onClick={() => setTab("achievements")}>
            <img className="cookbook-tab__trophy" src={trophyUrl} alt="" width={28} height={28} />
            {copy.cookbookTabAchievements} ({achievements.data?.unlockedCount ?? "—"}/{achievements.data?.totalCount ?? 8})
          </button>
        </div>
        {tab === "fishing" && shop.data && (
          <button type="button" className="btn willy-entry" onClick={() => setShopOpen(true)}>
            <img className="willy-portrait" src={willyPortraitUrl} alt="" width={36} height={36} />
            {copy.willyShopTitle} · {shop.data.goldBalance}G
          </button>
        )}
      </header>

      {tab === "achievements" ? (
        achievements.isLoading ? <ParchmentSkeleton inline rows={4} /> : achievements.data ? (
          <AchievementsPanel data={achievements.data} />
        ) : <p className="status-banner status-error">{copy.achievementsLoadFailed}</p>
      ) : tab === "fishing" ? (
        <>
          {shop.isLoading ? <ParchmentSkeleton inline rows={4} /> : shop.data ? (
            <FishingCodexPanel data={shop.data} />
          ) : <p className="status-banner status-error">{copy.codexLoadFailed}</p>}
          {shopOpen && shop.data && <WillyShopModal shop={shop.data} onClose={() => setShopOpen(false)} />}
        </>
      ) : (
        <>
          {query.isLoading && <ParchmentSkeleton inline rows={4} />}
          {query.isError && (
            <div className="status-banner status-error">{copy.cookbookLoadFailed}</div>
          )}
          {query.data && query.data.length === 0 && (
            <div className="empty-state">
              <p>{copy.cookbookEmpty}</p>
              <Link className="btn btn-primary" to="/create">{copy.startCreating}</Link>
            </div>
          )}

          {pageDishes.length > 0 && (
            <div className="cookbook-layout">
              <section className="paper-panel cookbook-grid-panel" aria-label={copy.cookbookTabDishes}>
                <ul className="slot-grid" style={{ listStyle: "none", padding: 0 }}>
                  {pageDishes.map((dish) => (
                    <li key={dish.dishId} className="cookbook-slot-item">
                      <DishSlot
                        label={dish.displayName}
                        imageUrl={assetUrl(dish.icon16AssetId ?? detailById.get(dish.dishId)?.visuals.icon16AssetId)}
                        meta={dish.categoryLabel}
                        selected={selectedIds.has(dish.dishId)}
                        active={activeDish?.dishId === dish.dishId}
                        onClick={() => setActiveDishId(dish.dishId)}
                      />
                      <input
                        className="cookbook-select"
                        type="checkbox"
                        aria-label={copy.selectDish.replace("{name}", dish.displayName)}
                        checked={selectedIds.has(dish.dishId)}
                        disabled={batchBusy || composeBusy}
                        onChange={() => toggleSelection(dish.dishId)}
                      />
                    </li>
                  ))}
                  {Array.from({ length: Math.max(0, 8 - pageDishes.length) }).map((_, index) => (
                    <li key={`empty-${index}`}>
                      <DishSlot label="" empty />
                    </li>
                  ))}
                </ul>
                {allDishes.length > 0 && (
                  <nav className="draft-pagination cookbook-pagination" aria-label={copy.collectionPaginationLabel}>
                    <button
                      className="btn btn-secondary"
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      {copy.previousPage}
                    </button>
                    <div className="draft-pagination__meta" aria-live="polite">
                      <span>
                        {copy.pageIndicator
                          .replace("{current}", String(currentPage))
                          .replace("{total}", String(totalPages))}
                      </span>
                      <span>{copy.collectionItemsCount.replace("{count}", String(allDishes.length))}</span>
                    </div>
                    <button
                      className="btn btn-secondary"
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      {copy.nextPage}
                    </button>
                  </nav>
                )}
              </section>

              <aside className="paper-panel detail-panel cookbook-feature" aria-label={copy.previewLabel}>
                {activeDish ? (
                  <>
                    <DishVisuals
                      name={activeDish.displayName}
                      originalId={activeDish.originalImageAssetId ?? activeDetail?.originalImageAssetId}
                      previewId={activeDish.previewAssetId ?? activeDetail?.visuals.previewAssetId}
                      iconId={activeDish.icon16AssetId ?? activeDetail?.visuals.icon16AssetId}
                      frameClass="detail-preview"
                      iconBadge
                    />
                    <div className="detail-title-row">
                      <div>
                        <p className="detail-display-name">{activeDish.displayName}</p>
                        <span className="tag-chip">
                          {copy.categoryChipLabel.replace("{category}", activeDish.categoryLabel)}
                        </span>
                      </div>
                      <span className="detail-badge">{copy.draftStatusLabels.ARCHIVED}</span>
                    </div>
                    <p>{activeDish.description}</p>
                    {(activeDish.tags ?? []).length > 0 && (
                      <div className="tag-row">
                        {activeDish.tags?.map((tag) => <span key={tag} className="tag-chip">{tag}</span>)}
                      </div>
                    )}
                    <Link className="btn btn-secondary" to={`/cookbook/${activeDish.dishId}`}>
                      {copy.viewFullDish}
                    </Link>
                  </>
                ) : (
                  <div className="empty-state">{copy.noDishSelected}</div>
                )}
              </aside>
            </div>
          )}

          {batchError && (
            <div className="status-banner status-error" role="alert">
              {copy.batchDeleteFailed}
            </div>
          )}
          {composeError && (
            <div className="status-banner status-error" role="alert">
              {copy.menuCreateFailed}
            </div>
          )}

          {selectedIds.size > 0 && (
            <div className="selection-bar" role="group" aria-label={copy.selectedDishes}>
              <strong aria-live="polite">{copy.selectedCount.replace("{count}", String(selectedIds.size))}</strong>
              <button
                className="btn btn-primary"
                type="button"
                disabled={selectedIds.size > 12 || batchBusy || composeBusy}
                onClick={() => void onComposeMenu()}
              >
                {copy.menuCompose}
              </button>
              <button
                className="btn btn-danger"
                type="button"
                disabled={batchBusy || composeBusy}
                onClick={() => {
                  setBatchError(false);
                  setBatchConfirmOpen(true);
                }}
                aria-label={copy.batchDelete}
              >
                {copy.deleteDish}
              </button>
              <button className="btn btn-ghost" type="button" disabled={batchBusy || composeBusy}
                onClick={() => { clearSelection(); setBatchError(false); setComposeError(false); }}>
                {copy.clearDishes}
              </button>
              {selectedIds.size > 12 && <span role="alert">{copy.menuComposeTooMany}</span>}
            </div>
          )}

          {batchConfirmOpen && (
            <PixelModal
              title={copy.batchDelete}
              onClose={() => setBatchConfirmOpen(false)}
              footer={
                <>
                  <button
                    className="btn btn-danger"
                    type="button"
                    disabled={batchBusy}
                    onClick={() => void onConfirmBatchDelete()}
                  >
                    {copy.deleteDish}
                  </button>
                  <button
                    className="btn"
                    type="button"
                    disabled={batchBusy}
                    onClick={() => setBatchConfirmOpen(false)}
                  >
                    {copy.cancelDelete}
                  </button>
                </>
              }
            >
              <p>
                {copy.batchDeleteMessage.replace("{count}", String(selectedIds.size))}
              </p>
            </PixelModal>
          )}
        </>
      )}
    </main>
  );
}
