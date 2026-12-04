import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiClient, assetUrl } from "../../api/client";
import type { components } from "../../api/generated/schema";
import { useCopy, useLocale } from "../../i18n/locale";
import { MenuCanvas } from "./MenuCanvas";
import {
  draftFromView,
  itemTitle,
  sameDraft,
  toUpdateBody,
  type DraftItem,
  type MenuDetailView,
  type MenuDraft,
  type MenuTemplatesView,
} from "./menuDraft";
import {
  MAX_MENU_ITEMS,
  availableModes,
  effectiveMode,
  layoutBlocks,
  toFreeform,
  type DisplayMode,
  type LayoutPreset,
} from "./menuLayout";
import { downloadBlob, renderMenuPoster } from "./menuPoster";

type CookbookDishSummary = components["schemas"]["CookbookDishSummary"];

const PRESETS: LayoutPreset[] = ["TWO_HERO", "FOUR_GRID", "SIX_COLUMNS", "FREEFORM"];
const MODES: DisplayMode[] = ["PREVIEW", "ORIGINAL", "PIXEL_ICON"];

type MessageKey =
  | "menuSaved"
  | "menuSaveFailed"
  | "menuSlugInvalid"
  | "menuPosterFailed"
  | "menuPackageFailed"
  | "menuExportModFailed"
  | "menuDishMissingError";

function newKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `menu-${Date.now()}-${Math.random().toString(36).slice(2)}`;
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
  const [busy, setBusy] = useState<null | "save" | "poster" | "package" | "game">(null);
  const [message, setMessage] = useState<{ key: MessageKey; tone: "ok" | "error" } | null>(null);
  const [origin, setOrigin] = useState<{ origin: string; author: string | null } | null>(null);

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
      const { data, error } = await apiClient.GET("/api/v1/menus/{menu_id}", {
        params: { path: { menu_id: menuId } },
      });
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

  function updateItem(blockId: string, patch: Partial<DraftItem>) {
    setDraft((current) =>
      current
        ? { ...current, items: current.items.map((item) => (item.blockId === blockId ? { ...item, ...patch } : item)) }
        : current,
    );
    setMessage(null);
  }

  async function persist(next: MenuDraft): Promise<MenuDetailView | null> {
    const { data, error, response } = await apiClient.PUT("/api/v1/menus/{menu_id}", {
      params: { path: { menu_id: menuId } },
      body: toUpdateBody(next),
    });
    if (error || !data) {
      const code = (error as { error?: { code?: string; details?: { field?: string } } } | undefined)?.error;
      if (response.status === 422 && code?.details?.field === "menuSlug") {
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
    return data;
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
          displayMode: dish.previewAssetId ? "PREVIEW" : "ORIGINAL",
          titleOverride: null,
          blurbOverride: null,
          priceLabelOverride: null,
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

  function onRemove(blockId: string) {
    if (!draft) return;
    update({ items: draft.items.filter((item) => item.blockId !== blockId) });
    if (selectedBlockId === blockId) setSelectedBlockId(null);
  }

  function onMove(blockId: string, delta: -1 | 1) {
    if (!draft) return;
    const index = draft.items.findIndex((item) => item.blockId === blockId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= draft.items.length) return;
    const items = [...draft.items];
    [items[index], items[target]] = [items[target], items[index]];
    update({ items });
  }

  function onPreset(preset: LayoutPreset) {
    if (!draft || !template) return;
    if (preset === "FREEFORM" && draft.layoutPreset !== "FREEFORM") {
      // Start free placement from where the cards are now.
      const rects = layoutBlocks(draft.layoutPreset, draft.items, template.bodySafeRect);
      update({
        layoutPreset: preset,
        items: draft.items.map((item, index) =>
          item.x == null ? { ...item, ...toFreeform(rects[index], template.bodySafeRect) } : item,
        ),
      });
      return;
    }
    update({ layoutPreset: preset });
  }

  async function onPoster() {
    if (!draft || !template) return;
    setBusy("poster");
    try {
      const blob = await renderMenuPoster(draft, template);
      downloadBlob(blob, `${draft.menuSlug}.png`);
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
      navigate(`/bring-in-game/${data.exportId}`);
    } finally {
      setBusy(null);
    }
  }

  if (menu.isLoading || templates.isLoading) {
    return (
      <main className="menu-editor-page">
        <h1>{copy.menuStudioTitle}</h1>
        <p>{copy.loading}</p>
      </main>
    );
  }
  if (menu.isError || templates.isError || !draft || !templates.data) {
    return (
      <main className="menu-editor-page">
        <h1>{copy.menuNotFound}</h1>
        <Link className="btn" to="/menus">
          {copy.menuBackToList}
        </Link>
      </main>
    );
  }

  const inMenu = new Set(draft.items.map((item) => item.dishId));
  const full = draft.items.length >= MAX_MENU_ITEMS;
  const presetLabels: Record<LayoutPreset, string> = {
    TWO_HERO: copy.menuPresetTwoHero,
    FOUR_GRID: copy.menuPresetFourGrid,
    SIX_COLUMNS: copy.menuPresetSixColumns,
    FREEFORM: copy.menuPresetFreeform,
  };
  const modeLabels: Record<DisplayMode, string> = {
    PREVIEW: copy.menuModePreview,
    ORIGINAL: copy.menuModeOriginal,
    PIXEL_ICON: copy.menuModePixel,
  };
  const label = (item: { labelZh: string; labelEn: string }) => (locale === "zh-CN" ? item.labelZh : item.labelEn);
  const working = busy !== null;
  const selectedModes = availableModes(selected?.dish);

  return (
    <main className="menu-editor-page">
      <div className="page-header menu-editor-header">
        <div>
          <p className="eyebrow">{copy.menuStudioEyebrow}</p>
          <h1>{draft.title || copy.menuStudioTitle}</h1>
          {origin?.origin === "IMPORTED" && (
            <p className="menu-origin-note">
              {copy.menuImportedFrom.replace("{author}", origin.author ?? copy.menuUnknownAuthor)}
            </p>
          )}
        </div>
        <div className="menu-toolbar" role="toolbar" aria-label={copy.menuToolbarLabel}>
          <span className={`menu-save-state${dirty ? " is-dirty" : ""}`}>
            {dirty ? copy.menuUnsaved : copy.menuAllSaved}
          </span>
          <button className="btn btn-primary" type="button" onClick={() => void onSave()} disabled={working || !dirty}>
            {busy === "save" ? copy.menuSaving : copy.menuSave}
          </button>
          <button className="btn" type="button" onClick={() => void onPoster()} disabled={working || !template}>
            {copy.menuExportPoster}
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => void onPackage()}
            disabled={working || draft.items.length === 0}
          >
            {copy.menuExportPackage}
          </button>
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
        <aside className="menu-panel paper-panel" aria-label={copy.menuSetupPanel}>
          <label className="menu-field">
            <span>{copy.menuTitleField}</span>
            <input value={draft.title} maxLength={60} onChange={(event) => update({ title: event.target.value })} />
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
            <span>{copy.menuSlugField}</span>
            <input
              value={draft.menuSlug}
              maxLength={48}
              spellCheck={false}
              aria-describedby="menu-slug-hint"
              onChange={(event) => update({ menuSlug: event.target.value.toLowerCase() })}
            />
          </label>
          <small className="hint menu-field-hint" id="menu-slug-hint">
            {copy.menuSlugHint}
          </small>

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
            {draft.layoutPreset === "FREEFORM" && <small className="hint">{copy.menuFreeformHint}</small>}
          </fieldset>

          <fieldset className="menu-fieldset">
            <legend>
              {copy.menuDishesField.replace("{count}", String(draft.items.length)).replace("{max}", String(MAX_MENU_ITEMS))}
            </legend>
            {draft.items.length === 0 && <p className="hint">{copy.menuNoDishesYet}</p>}
            <ol className="menu-item-list">
              {draft.items.map((item, index) => (
                <li key={item.blockId} className={item.blockId === selectedBlockId ? "is-selected" : undefined}>
                  <button type="button" className="menu-item-list__name" onClick={() => setSelectedBlockId(item.blockId)}>
                    {item.dish?.icon16AssetId && (
                      <img src={assetUrl(item.dish.icon16AssetId) ?? ""} alt="" width={24} height={24} />
                    )}
                    <span>{itemTitle(item) || copy.menuDishMissing}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-small"
                    aria-label={copy.menuMoveUp.replace("{name}", itemTitle(item))}
                    disabled={index === 0}
                    onClick={() => onMove(item.blockId, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-small"
                    aria-label={copy.menuMoveDown.replace("{name}", itemTitle(item))}
                    disabled={index === draft.items.length - 1}
                    onClick={() => onMove(item.blockId, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn btn-small"
                    aria-label={copy.menuRemoveDish.replace("{name}", itemTitle(item))}
                    onClick={() => onRemove(item.blockId)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ol>
          </fieldset>

          <fieldset className="menu-fieldset">
            <legend>{copy.menuPickFromCookbook}</legend>
            {cookbook.data && cookbook.data.length === 0 && <p className="hint">{copy.menuCookbookEmpty}</p>}
            <ul className="menu-dish-picker">
              {(cookbook.data ?? []).map((dish) => (
                <li key={dish.dishId}>
                  {dish.icon16AssetId && <img src={assetUrl(dish.icon16AssetId) ?? ""} alt="" width={24} height={24} />}
                  <span>{dish.displayName}</span>
                  <button
                    type="button"
                    className="btn btn-small"
                    disabled={working || full || inMenu.has(dish.dishId)}
                    aria-label={copy.menuAddDish.replace("{name}", dish.displayName)}
                    onClick={() => void onAddDish(dish)}
                  >
                    {inMenu.has(dish.dishId) ? copy.menuDishAdded : "+"}
                  </button>
                </li>
              ))}
            </ul>
          </fieldset>
        </aside>

        <section className="menu-stage">
          {template ? (
            <MenuCanvas
              draft={draft}
              template={template}
              selectedBlockId={selectedBlockId}
              onSelect={setSelectedBlockId}
              onMoveBlock={(blockId, box) => updateItem(blockId, box)}
            />
          ) : (
            <p className="hint">{copy.menuTemplateMissing}</p>
          )}
        </section>

        <aside className="menu-panel paper-panel" aria-label={copy.menuBlockPanel}>
          {!selected ? (
            <p className="hint">{copy.menuSelectBlockHint}</p>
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
                {!selected.dish?.previewAssetId && <small className="hint">{copy.menuNoPreviewHint}</small>}
              </fieldset>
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
                <input
                  value={selected.priceLabelOverride ?? ""}
                  maxLength={24}
                  placeholder={selected.dish ? `${selected.dish.sellPrice}G` : ""}
                  onChange={(event) => updateItem(selected.blockId, { priceLabelOverride: event.target.value })}
                />
              </label>
              <small className="hint">{copy.menuOverrideHint}</small>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
