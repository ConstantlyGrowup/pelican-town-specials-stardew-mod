import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";
import { useCopy, useLocale } from "../../i18n/locale";
import { CookbookPickerModal } from "./CookbookPickerModal";
import { MenuCanvas, type DropTarget } from "./MenuCanvas";
import { MenuFacingPage } from "./MenuFacingPage";
import {
  addPage,
  allInMode,
  draftFromView,
  fitPages,
  itemTitle,
  itemsOnPage,
  menuAuthor,
  menuSlugForTitle,
  moveToPage,
  removeItem,
  removePage,
  sameDraft,
  setAllModes,
  spreadOf,
  spreadPages,
  swapItems,
  toUpdateBody,
  type DraftItem,
  type MenuDetailView,
  type MenuDraft,
  type MenuTemplateView,
  type MenuTemplatesView,
} from "./menuDraft";
import {
  MAX_MENU_ITEMS,
  MAX_MENU_PAGES,
  PRESET_CAPACITY,
  availableModes,
  effectiveMode,
  layoutBlocks,
  toFreeform,
  type DisplayMode,
  type LayoutPreset,
} from "./menuLayout";
import { downloadBlob, renderMenuPoster } from "./menuPoster";
import { GamePixelTooltip } from "../../components/ui/GamePixelTooltip";
import { DiegeticCoachmark } from "../../components/ui/DiegeticCoachmark";
import { ParchmentSkeleton } from "../../components/ui/ParchmentSkeleton";
import { PixelModal } from "../../components/ui/PixelModal";
import { useCheckAchievements } from "../achievements/useAchievementWatcher";

type CookbookDishSummary = components["schemas"]["CookbookDishSummary"];

const PRESETS: LayoutPreset[] = ["TWO_HERO", "FOUR_GRID", "SIX_COLUMNS", "CLASSIC_LIST", "FREEFORM"];
const MODES: DisplayMode[] = ["PREVIEW", "ORIGINAL", "PIXEL_ICON", "NONE"];

type MessageKey =
  | "menuSaved"
  | "menuSaveFailed"
  | "menuSlugInvalid"
  | "menuPosterFailed"
  | "menuPackageFailed"
  | "menuExportModFailed"
  | "menuDishMissingError"
  | "menuPageMerged";

/** The menu really is gone, as opposed to a request that failed. */
class MenuMissingError extends Error {}

const TOAST_MS = 2600;

function newKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `menu-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Freeform boxes for every block still laid out by a grid preset. */
function withFreeformBoxes(draft: MenuDraft, template: MenuTemplateView): MenuDraft {
  const boxes = new Map<string, ReturnType<typeof toFreeform>>();
  for (let page = 0; page < draft.pageCount; page += 1) {
    const items = itemsOnPage(draft, page);
    const rects = layoutBlocks(draft.layoutPreset, items, template.bodySafeRect);
    items.forEach((item, index) => boxes.set(item.blockId, toFreeform(rects[index], template.bodySafeRect)));
  }
  return {
    ...draft,
    items: draft.items.map((item) => (item.x == null ? { ...item, ...boxes.get(item.blockId) } : item)),
  };
}

export function MenuEditorPage() {
  const { menuId = "" } = useParams<{ menuId: string }>();
  const copy = useCopy();
  const locale = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<MenuDraft | null>(null);
  const [saved, setSaved] = useState<MenuDraft | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState(0);
  const [flip, setFlip] = useState<"next" | "prev" | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [manualSlug, setManualSlug] = useState(false);
  const more = useRef<HTMLDetailsElement>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<null | "save" | "poster" | "package" | "game">(null);
  const [message, setMessage] = useState<{ key: MessageKey; tone: "ok" | "error" } | null>(null);
  const [origin, setOrigin] = useState<{ origin: string; author: string | null } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [sideTab, setSideTab] = useState<"menu" | "dish">("menu");
  const [toast, setToast] = useState<{ text: string } | null>(null);
  const checkAchievements = useCheckAchievements();

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const templates = useQuery({
    queryKey: ["menu-templates"],
    queryFn: async (): Promise<MenuTemplatesView> => {
      const { data, error } = await apiClient.GET("/api/v1/menu-templates");
      if (error || !data) throw new Error("templates unavailable");
      return data;
    },
    staleTime: Infinity,
  });

  const menu = useQuery({
    queryKey: ["menu", menuId],
    queryFn: async (): Promise<MenuDetailView> => {
      const { data, error, response } = await apiClient.GET("/api/v1/menus/{menu_id}", {
        params: { path: { menu_id: menuId } },
      });
      if (response.status === 404) throw new MenuMissingError();
      if (error || !data) throw new Error("menu unavailable");
      return data;
    },
    enabled: Boolean(menuId),
  });

  const cookbook = useQuery({
    queryKey: ["cookbook"],
    queryFn: async (): Promise<CookbookDishSummary[]> => {
      const { data, error } = await apiClient.GET("/api/v1/cookbook");
      if (error || !data) throw new Error("cookbook unavailable");
      return data.items;
    },
  });

  const adopt = useCallback((view: MenuDetailView) => {
    const next = draftFromView(view);
    setDraft(next);
    setSaved(next);
    setOrigin({ origin: view.origin, author: view.importedFromAuthor });
    setActivePage((page) => Math.min(page, next.pageCount - 1));
  }, []);

  useEffect(() => {
    if (menu.data && (!saved || menu.data.menuId !== menuId)) {
      adopt(menu.data);
    }
    // Only adopt the first load; later server copies come from persist().
  }, [menu.data, menuId, saved, adopt]);

  const template = useMemo(
    () => templates.data?.templates.find((candidate) => candidate.templateId === draft?.templateId) ?? null,
    [templates.data, draft?.templateId],
  );
  const dirty = !sameDraft(draft, saved);
  const selected = draft?.items.find((item) => item.blockId === selectedBlockId) ?? null;

  function update(patch: Partial<MenuDraft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    setMessage(null);
  }

  function change(transform: (current: MenuDraft) => MenuDraft) {
    setDraft((current) => (current ? transform(current) : current));
    setMessage(null);
  }

  function updateItem(blockId: string, patch: Partial<DraftItem>) {
    change((current) => ({
      ...current,
      items: current.items.map((item) => (item.blockId === blockId ? { ...item, ...patch } : item)),
    }));
  }

  async function persist(next: MenuDraft): Promise<MenuDetailView | null> {
    const { data, error, response } = await apiClient.PUT("/api/v1/menus/{menu_id}", {
      params: { path: { menu_id: menuId } },
      body: toUpdateBody(next),
    });
    if (error || !data) {
      const code = (error as { error?: { code?: string; details?: { field?: string } } } | undefined)?.error;
      if (response.status === 422 && code?.details?.field === "menuSlug") {
        setSideTab("menu");
        if (more.current) more.current.open = true;
        setMessage({ key: "menuSlugInvalid", tone: "error" });
      } else if (code?.code === "PTS_MENU_DISH_NOT_FOUND") {
        setMessage({ key: "menuDishMissingError", tone: "error" });
      } else {
        setMessage({ key: "menuSaveFailed", tone: "error" });
      }
      return null;
    }
    adopt(data);
    queryClient.setQueryData(["menu", menuId], data);
    void queryClient.invalidateQueries({ queryKey: ["menus"] });
    void checkAchievements();
    return data;
  }

  // Tech Pack T7C: "back to Menu Studio" never silently drops a layout.
  function onBack(event: { preventDefault: () => void }) {
    if (!dirty) return;
    event.preventDefault();
    setLeaving(true);
  }

  async function onSaveAndLeave() {
    if (!draft) return;
    setBusy("save");
    const result = await persist(draft);
    setBusy(null);
    setLeaving(false);
    if (result) navigate("/menus");
  }

  async function onSave() {
    if (!draft) return;
    setBusy("save");
    const result = await persist(draft);
    setBusy(null);
    if (result) setMessage({ key: "menuSaved", tone: "ok" });
  }

  async function ensureSaved(): Promise<boolean> {
    if (!draft) return false;
    if (!dirty) return true;
    return (await persist(draft)) !== null;
  }

  async function onAddDish(dish: CookbookDishSummary) {
    if (!draft || draft.items.length >= MAX_MENU_ITEMS) return;
    const blockId = newKey();
    const next: MenuDraft = {
      ...draft,
      items: [
        ...draft.items,
        {
          blockId,
          dishId: dish.dishId,
          // Dishes join a menu as their pixel icon; photos are one click away.
          displayMode: "PIXEL_ICON",
          titleOverride: null,
          blurbOverride: null,
          priceLabelOverride: null,
          sellPriceOverride: null,
          hideBlurb: false,
          pageIndex: activePage,
          x: null,
          y: null,
          w: null,
          h: null,
          dish: null,
        },
      ],
    };
    setBusy("save");
    // Saving resolves the dish (price, pictures) from the server.
    const result = await persist(next);
    setBusy(null);
    if (result) setSelectedBlockId(blockId);
  }

  function selectCard(blockId: string) {
    setSelectedBlockId(blockId);
    setSideTab("dish");
  }

  function onRemove(blockId: string) {
    change((current) => removeItem(current, blockId));
    if (selectedBlockId === blockId) setSelectedBlockId(null);
  }

  const onDrop = useCallback((blockId: string, target: DropTarget) => {
    setDraft((current) => {
      if (!current) return current;
      if (target.blockId) return swapItems(current, blockId, target.blockId);
      return moveToPage(current, blockId, target.pageIndex);
    });
    setMessage(null);
  }, []);

  const onMoveBlock = useCallback(
    (blockId: string, box: { x: number; y: number; w: number; h: number }) => {
      setDraft((current) =>
        current
          ? { ...current, items: current.items.map((item) => (item.blockId === blockId ? { ...item, ...box } : item)) }
          : current,
      );
    },
    [],
  );

  function onAllImages(mode: DisplayMode) {
    if (!draft) return;
    const { draft: next, missing } = setAllModes(draft, mode);
    update({ items: next.items });
    setToast(missing > 0 ? { text: copy.menuAllImagesNoPhoto.replace("{count}", String(missing)) } : null);
  }

  function onPreset(preset: LayoutPreset) {
    if (!draft || !template) return;
    if (preset === "FREEFORM" && draft.layoutPreset !== "FREEFORM") {
      // Start free placement from where the cards are now.
      change((current) => ({ ...withFreeformBoxes(current, template), layoutPreset: preset }));
      return;
    }
    const capacity = PRESET_CAPACITY[preset];
    const fitted = capacity ? fitPages(draft, capacity) : draft;
    if (!fitted) {
      setToast({ text: copy.menuFitTooMany.replace("{max}", String((capacity ?? 0) * MAX_MENU_PAGES)) });
      return;
    }
    update({ layoutPreset: preset, pageCount: fitted.pageCount, items: fitted.items });
    if (fitted === draft) return;
    const added = fitted.pageCount - draft.pageCount;
    setToast({
      text:
        added === 0
          ? copy.menuFitMoved
          : added === 1
            ? copy.menuFitAddedOne
            : copy.menuFitAddedMany.replace("{count}", String(added)),
    });
  }

  /** Make a page active, turning the book only when it is on another spread. */
  function openPage(target: number) {
    const turn = spreadOf(target) - spreadOf(activePage);
    if (turn !== 0) setFlip(turn > 0 ? "next" : "prev");
    setActivePage(target);
  }

  function onAddPage() {
    if (!draft || draft.pageCount >= MAX_MENU_PAGES) return;
    const page = draft.pageCount;
    change(addPage);
    openPage(page);
  }

  function onRemovePage() {
    if (!draft || draft.pageCount <= 1) return;
    const hadItems = itemsOnPage(draft, activePage).length > 0;
    change((current) => removePage(current, activePage));
    // Follow the dishes: they moved to the page before this one.
    openPage(Math.max(0, activePage - 1));
    if (hadItems) setMessage({ key: "menuPageMerged", tone: "ok" });
  }

  async function onPoster(allPages: boolean) {
    if (!draft || !template) return;
    setBusy("poster");
    try {
      const pages = allPages ? Array.from({ length: draft.pageCount }, (_, page) => page) : [activePage];
      for (const page of pages) {
        const blob = await renderMenuPoster(draft, template, page);
        const suffix = draft.pageCount > 1 ? `-p${page + 1}` : "";
        downloadBlob(blob, `${draft.menuSlug}${suffix}.png`);
      }
    } catch {
      setMessage({ key: "menuPosterFailed", tone: "error" });
    }
    setBusy(null);
  }

  async function onPackage() {
    if (!draft) return;
    setBusy("package");
    try {
      if (!(await ensureSaved())) return;
      const response = await fetch(`/api/v1/menus/${encodeURIComponent(menuId)}/export-package`, {
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("package failed");
      downloadBlob(await response.blob(), `${draft.menuSlug}.ptsmenu`);
    } catch {
      setMessage({ key: "menuPackageFailed", tone: "error" });
    } finally {
      setBusy(null);
    }
  }

  async function onBringIntoGame() {
    if (!draft) return;
    setBusy("game");
    try {
      if (!(await ensureSaved())) return;
      const { data, error } = await apiClient.POST("/api/v1/menus/{menu_id}/export-mod", {
        params: { path: { menu_id: menuId }, header: { "Idempotency-Key": newKey() } },
        body: { language: locale },
      });
      if (error || !data) {
        setMessage({ key: "menuExportModFailed", tone: "error" });
        return;
      }
      void checkAchievements();
      navigate(`/bring-in-game/${data.exportId}`);
    } finally {
      setBusy(null);
    }
  }

  // A failed refresh in the background must not throw away an open draft.
  const failed = (menu.isError && !draft) || (templates.isError && !templates.data);
  if (failed && !menu.isFetching && !templates.isFetching) {
    const missing = menu.error instanceof MenuMissingError;
    return (
      <main className="menu-editor-page">
        <h1>{missing ? copy.menuNotFound : copy.menuOpenFailed}</h1>
        <div className="menus-actions">
          {!missing && (
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                if (menu.isError) void menu.refetch();
                if (templates.isError) void templates.refetch();
              }}
            >
              {copy.menuOpenRetry}
            </button>
          )}
          <Link className="btn" to="/menus">
            {copy.menuBackToList}
          </Link>
        </div>
      </main>
    );
  }
  // Also while the loaded menu is becoming a draft: that is not an error.
  if (!draft || !templates.data) {
    return (
      <ParchmentSkeleton title={copy.menuStudioTitle} rows={5} />
    );
  }

  const inMenu = new Set(draft.items.map((item) => item.dishId));
  const full = draft.items.length >= MAX_MENU_ITEMS;
  const page = Math.min(activePage, draft.pageCount - 1);
  const spread = spreadOf(page);
  const spreadCount = Math.ceil(draft.pageCount / 2);
  const facing = spreadPages(spread, draft.pageCount);
  const pageRange = facing.right === null ? String(facing.left + 1) : `${facing.left + 1}–${facing.right + 1}`;
  const author = menuAuthor(draft);
  const importedFrom = origin?.origin === "IMPORTED" ? origin.author ?? copy.menuUnknownAuthor : null;
  const presetLabels: Record<LayoutPreset, string> = {
    TWO_HERO: copy.menuPresetTwoHero,
    FOUR_GRID: copy.menuPresetFourGrid,
    SIX_COLUMNS: copy.menuPresetSixColumns,
    CLASSIC_LIST: copy.menuPresetClassic,
    FREEFORM: copy.menuPresetFreeform,
  };
  const modeLabels: Record<DisplayMode, string> = {
    PREVIEW: copy.menuModePreview,
    ORIGINAL: copy.menuModeOriginal,
    PIXEL_ICON: copy.menuModePixel,
    NONE: copy.menuModeNone,
  };
  const label = (item: { labelZh: string; labelEn: string }) => (locale === "zh-CN" ? item.labelZh : item.labelEn);
  const working = busy !== null;
  const selectedModes = availableModes(selected?.dish);

  const canvasFor = (pageIndex: number) =>
    template && (
      <div className="menu-page" key={`page-${pageIndex}`}>
        <MenuCanvas
          draft={draft}
          template={template}
          pageIndex={pageIndex}
          active={draft.pageCount > 1 && pageIndex === page}
          selectedBlockId={selectedBlockId}
          dropTarget={dropTarget}
          onSelect={selectCard}
          onActivate={() => setActivePage(pageIndex)}
          onRemove={onRemove}
          onMoveBlock={onMoveBlock}
          onDragOver={setDropTarget}
          onDrop={onDrop}
        />
        {draft.pageCount > 1 && (
          <span className={`menu-page__label${pageIndex === page ? " is-active" : ""}`}>
            {copy.menuPageLabel.replace("{page}", String(pageIndex + 1))}
          </span>
        )}
      </div>
    );

  return (
    <main className="menu-editor-page">
      <div className="page-header menu-editor-header">
        <div>
          <Link className="back-link menu-back-link" to="/menus" onClick={onBack}>
            ← {copy.menuBackToList}
          </Link>
          <h1>{draft.title || copy.menuStudioTitle}</h1>
          {importedFrom !== null && (
            <p className="menu-origin-note">{copy.menuImportedFrom.replace("{author}", () => importedFrom)}</p>
          )}
          {author !== importedFrom && (
            <p className="menu-origin-note">{copy.menuAuthorNote.replace("{author}", () => author)}</p>
          )}
        </div>
        <div className="menu-toolbar" role="toolbar" aria-label={copy.menuToolbarLabel}>
          <span className={`menu-save-state${dirty ? " is-dirty" : ""}`}>
            {dirty ? copy.menuUnsaved : copy.menuAllSaved}
          </span>
          <button className="btn btn-ghost" type="button" onClick={() => void onSave()} disabled={working || !dirty}>
            {busy === "save" ? copy.menuSaving : copy.menuSave}
          </button>
          <ExportDropdown
            disabled={working}
            canRender={Boolean(template)}
            canShare={draft.items.length > 0}
            onPoster={onPoster}
            onPackage={onPackage}
          />
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => void onBringIntoGame()}
            disabled={working || draft.items.length === 0}
          >
            {busy === "game" ? copy.menuPacking : copy.menuBringIntoGame}
          </button>
        </div>
      </div>
      {message && (
        <p className={`status-banner ${message.tone === "ok" ? "status-success" : "status-error"}`} role="status">
          {copy[message.key]}
        </p>
      )}

      <div className="menu-editor">
        <div className="menu-side">
          <div className="cookbook-tabs menu-side__tabs" role="tablist" aria-label={copy.menuSideTabs}>
            {([["menu", copy.menuSetupPanel], ["dish", copy.menuBlockPanel]] as const).map(([tab, name]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                className="cookbook-tab"
                aria-selected={sideTab === tab}
                aria-controls={`menu-side-${tab}`}
                onClick={() => setSideTab(tab)}
              >
                {name}
              </button>
            ))}
          </div>
          <div
            className="menu-panel paper-panel"
            role="tabpanel"
            id="menu-side-menu"
            aria-label={copy.menuSetupPanel}
            hidden={sideTab !== "menu"}
          >
            <label className="menu-field">
              <span>{copy.menuTitleField}</span>
              <input
                value={draft.title}
                maxLength={60}
                onChange={(event) => {
                  const title = event.target.value;
                  const menuSlug = saved?.title === title ? saved.menuSlug : menuSlugForTitle(title, menuId);
                  update(manualSlug ? { title } : { title, menuSlug });
                }}
              />
            </label>
            <label className="menu-field">
              <span>{copy.menuSubtitleField}</span>
              <input
                value={draft.subtitle ?? ""}
                maxLength={120}
                onChange={(event) => update({ subtitle: event.target.value })}
              />
            </label>
            <label className="menu-field">
              <span>{copy.menuAuthorField}</span>
              <input
                value={draft.authorName ?? ""}
                maxLength={60}
                placeholder={copy.menuAuthorPlaceholder.replace("{author}", () => draft.fallbackAuthorName)}
                onChange={(event) => update({ authorName: event.target.value })}
              />
            </label>
            <fieldset
              className="menu-fieldset"
              disabled={draft.items.length === 0 || draft.layoutPreset === "CLASSIC_LIST"}
            >
              <legend>{copy.menuAllImagesField}</legend>
              <div className="menu-all-images">
                {([["PIXEL_ICON", copy.menuAllImagesPixel], ["ORIGINAL", copy.menuAllImagesPhoto]] as const).map(
                  ([mode, name]) => (
                    <button
                      key={mode}
                      type="button"
                      className={`btn btn-small${allInMode(draft, mode) ? " is-active" : ""}`}
                      aria-pressed={allInMode(draft, mode)}
                      onClick={() => onAllImages(mode)}
                    >
                      {name}
                    </button>
                  ),
                )}
              </div>
            </fieldset>
            <fieldset className="menu-fieldset">
              <legend>{copy.menuTemplateField}</legend>
              <div className="menu-template-grid">
                {templates.data.templates.map((candidate) => (
                  <button
                    key={candidate.templateId}
                    type="button"
                    className={`menu-template${candidate.templateId === draft.templateId ? " is-active" : ""}`}
                    aria-pressed={candidate.templateId === draft.templateId}
                    onClick={() => update({ templateId: candidate.templateId })}
                  >
                    <img src={candidate.thumbUrl} alt="" />
                    <span>{label(candidate)}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="menu-fieldset">
              <legend>{copy.menuLayoutField}</legend>
              <div className="menu-preset-row">
                {PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`btn btn-small${draft.layoutPreset === preset ? " is-active" : ""}`}
                    aria-pressed={draft.layoutPreset === preset}
                    onClick={() => onPreset(preset)}
                  >
                    {presetLabels[preset]}
                  </button>
                ))}
              </div>
            </fieldset>
            <details className="more-options" ref={more}>
              <summary>{copy.menuMore}</summary>
              <label className="menu-field">
                <span>{copy.menuSlugField}</span>
                <input
                  value={draft.menuSlug}
                  maxLength={48}
                  spellCheck={false}
                  aria-describedby="menu-slug-hint"
                  onChange={(event) => {
                    setManualSlug(true);
                    update({ menuSlug: event.target.value.toLowerCase() });
                  }}
                />
              </label>
              <small className="hint menu-field-hint" id="menu-slug-hint">
                {copy.menuSlugHint}
              </small>
            </details>
          </div>
          <div
            className="menu-panel paper-panel"
            role="tabpanel"
            id="menu-side-dish"
            aria-label={copy.menuBlockPanel}
            hidden={sideTab !== "dish"}
          >
            {!selected ? (
              <ul className="menu-gestures">
                <li><span aria-hidden="true">✎</span>{copy.menuTap}</li>
                <li><span aria-hidden="true">↔</span>{copy.menuMove}</li>
                <li><span aria-hidden="true">×</span>{copy.menuRemove}</li>
              </ul>
            ) : (
              <>
                <h2 className="menu-panel__title">{itemTitle(selected) || copy.menuDishMissing}</h2>
                <fieldset className="menu-fieldset">
                  <legend>{copy.menuImageModeField}</legend>
                  {MODES.map((mode) => {
                    const available = selectedModes.includes(mode);
                    return (
                      <label key={mode} className={`menu-mode${available ? "" : " is-disabled"}`}>
                        <input
                          type="radio"
                          name="menu-display-mode"
                          checked={effectiveMode(selected.displayMode, selected.dish) === mode}
                          disabled={!available}
                          onChange={() => updateItem(selected.blockId, { displayMode: mode })}
                        />
                        <span>{modeLabels[mode]}</span>
                      </label>
                    );
                  })}
                </fieldset>
                <label className="menu-mode menu-hide-blurb">
                  <input
                    type="checkbox"
                    checked={selected.hideBlurb}
                    onChange={(event) => updateItem(selected.blockId, { hideBlurb: event.target.checked })}
                  />
                  <span>{copy.menuHideBlurb}</span>
                </label>
                <label className="menu-field">
                  <span>{copy.menuItemTitleField}</span>
                  <input
                    value={selected.titleOverride ?? ""}
                    maxLength={60}
                    placeholder={selected.dish?.displayName}
                    onChange={(event) => updateItem(selected.blockId, { titleOverride: event.target.value })}
                  />
                </label>
                <label className="menu-field">
                  <span>{copy.menuItemBlurbField}</span>
                  <textarea
                    rows={4}
                    value={selected.blurbOverride ?? ""}
                    maxLength={400}
                    placeholder={selected.dish?.description}
                    onChange={(event) => updateItem(selected.blockId, { blurbOverride: event.target.value })}
                  />
                </label>
                <label className="menu-field">
                  <span>{copy.menuItemPriceField}</span>
                  <span className="menu-price-input">
                    <input
                      type="number"
                      aria-label={copy.menuItemPriceField}
                      inputMode="numeric"
                      min={1}
                      max={50000}
                      step={1}
                      value={selected.sellPriceOverride ?? ""}
                      placeholder={selected.dish ? String(selected.dish.sellPrice) : ""}
                      onChange={(event) => {
                        const raw = event.target.value;
                        const value = raw === "" ? null : Math.min(50000, Math.max(1, Math.round(Number(raw))));
                        // A typed price replaces any legacy free-text price label.
                        updateItem(selected.blockId, {
                          sellPriceOverride: Number.isFinite(value) ? value : null,
                          priceLabelOverride: null,
                        });
                      }}
                    />
                    <span aria-hidden="true">G</span>
                  </span>
                </label>
                {draft.pageCount > 1 && (
                  <label className="menu-field">
                    <span>{copy.menuMoveToPageField}</span>
                    <select
                      value={selected.pageIndex}
                      onChange={(event) => change((current) => moveToPage(current, selected.blockId, Number(event.target.value)))}
                    >
                      {Array.from({ length: draft.pageCount }, (_, index) => (
                        <option key={index} value={index}>
                          {copy.menuPageLabel.replace("{page}", String(index + 1))}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
          </div>
        </div>

        <section className="menu-stage">
          <DiegeticCoachmark id="menu-canvas" message={copy.coachmarkMenu} dismissed={draft.items.length > 0} />
          <div className="menu-page-bar" role="toolbar" aria-label={copy.menuPagesToolbar}>
            <button
              className="btn btn-primary btn-small"
              type="button"
              onClick={() => setPicking(true)}
              disabled={working}
            >
              {copy.menuOpenPicker}
            </button>
            <span className="menu-page-bar__count">
              {copy.menuDishCount.replace("{count}", String(draft.items.length)).replace("{max}", String(MAX_MENU_ITEMS))}
            </span>
            {draft.pageCount >= 3 && (
              <GamePixelTooltip title={copy.menuPrevPage}>
                <button
                  className="btn btn-small"
                  type="button"
                  onClick={() => openPage((spread - 1) * 2)}
                  disabled={spread === 0}
                  aria-label={copy.menuPrevPage}
                >
                  ◀
                </button>
              </GamePixelTooltip>
            )}
            <span className="menu-page-bar__indicator" aria-live="polite">
              {copy.menuPageIndicator
                .replace("{page}", pageRange)
                .replace("{total}", String(draft.pageCount))}
            </span>
            {draft.pageCount >= 3 && (
              <GamePixelTooltip title={copy.menuNextPage}>
                <button
                  className="btn btn-small"
                  type="button"
                  onClick={() => openPage((spread + 1) * 2)}
                  disabled={spread >= spreadCount - 1}
                  aria-label={copy.menuNextPage}
                >
                  ▶
                </button>
              </GamePixelTooltip>
            )}
            <button
              className="btn btn-small"
              type="button"
              onClick={onAddPage}
              disabled={draft.pageCount >= MAX_MENU_PAGES}
            >
              {copy.menuAddPage}
            </button>
            {draft.pageCount > 1 && (
              <button className="btn btn-small" type="button" onClick={onRemovePage}>
                {copy.menuRemovePage}
              </button>
            )}
          </div>

          {!template ? (
            <p className="hint">{copy.menuTemplateMissing}</p>
          ) : draft.pageCount === 1 ? (
            <div className="menu-pages is-single">{canvasFor(0)}</div>
          ) : (
            <div className="menu-pages is-book-spread" data-spread={spread}>
              <div key={`${spread}-${flip ?? "none"}`} className={`menu-book__leaf${flip ? ` is-flip-${flip}` : ""}`}>
                {canvasFor(facing.left)}
                {facing.right !== null ? (
                  canvasFor(facing.right)
                ) : (
                  <div className="menu-page">
                    <MenuFacingPage
                      template={template}
                      nextPage={draft.pageCount < MAX_MENU_PAGES ? draft.pageCount + 1 : null}
                      onAddPage={onAddPage}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="menu-toast-region" aria-live="polite">
        {toast && <p className="menu-toast">{toast.text}</p>}
      </div>

      {picking && (
        <CookbookPickerModal
          dishes={cookbook.data ?? []}
          inMenu={inMenu}
          targetPage={page + 1}
          full={full}
          busy={working}
          onAdd={(dish) => void onAddDish(dish)}
          onClose={() => setPicking(false)}
        />
      )}

      {leaving && (
        <PixelModal
          title={copy.menuLeaveTitle}
          onClose={() => setLeaving(false)}
          footer={
            <>
              <button className="btn btn-primary" type="button" onClick={() => void onSaveAndLeave()} disabled={working}>
                {busy === "save" ? copy.menuSaving : copy.menuLeaveSave}
              </button>
              <button className="btn" type="button" onClick={() => navigate("/menus")} disabled={working}>
                {copy.menuLeaveDiscard}
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => setLeaving(false)}>
                {copy.menuLeaveStay}
              </button>
            </>
          }
        >
          <p>{copy.menuLeaveMessage}</p>
        </PixelModal>
      )}
    </main>
  );
}

function ExportDropdown({ disabled, canRender, canShare, onPoster, onPackage }: {
  disabled: boolean;
  canRender: boolean;
  canShare: boolean;
  onPoster: (allPages: boolean) => Promise<void>;
  onPackage: () => Promise<void>;
}) {
  const copy = useCopy();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      className="menu-export"
      ref={root}
      onKeyDown={(event) => { if (event.key === "Escape") close(); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    >
      <button ref={trigger} type="button" className="btn" disabled={disabled}
        aria-expanded={open} onClick={() => setOpen(!open)}>
        {copy.menuExport} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="menu-export__options" role="group" aria-label={copy.menuExport}>
          <button type="button" disabled={!canRender} onClick={() => { close(); void onPoster(false); }}>
            {copy.menuExportPosterPage}
          </button>
          <button type="button" disabled={!canRender} onClick={() => { close(); void onPoster(true); }}>
            {copy.menuExportPosterAll}
          </button>
          <button type="button" disabled={!canShare} onClick={() => { close(); void onPackage(); }}>
            {copy.menuExportPackage}
          </button>
        </div>
      )}
    </div>
  );
}
