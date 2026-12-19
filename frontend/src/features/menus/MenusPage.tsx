import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ChangeEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiClient, assetUrl } from "../../api/client";
import menuScrollUrl from "../../assets/ui/t7/icon-menu-scroll-gift.png";
import type { components } from "../../api/generated/schema";
import { PixelModal } from "../../components/ui/PixelModal";
import { useCopy, useLocale } from "../../i18n/locale";
import type { MenuTemplatesView } from "./menuDraft";
import { ParchmentSkeleton } from "../../components/ui/ParchmentSkeleton";
import { useCheckAchievements } from "../achievements/useAchievementWatcher";
import { MenuImportCelebrationModal } from "./MenuImportCelebrationModal";

type MenuSummaryView = components["schemas"]["MenuSummaryView"];
type MenuDetailView = components["schemas"]["MenuDetailView"];

type ImportErrorKey =
  | "menuImportFailed"
  | "menuImportUnsafe"
  | "menuImportTampered"
  | "menuImportGameplay"
  | "menuImportTooLarge";

const IMPORT_ERRORS: Record<string, ImportErrorKey> = {
  PTS_MENU_PACKAGE_UNSAFE_PATH: "menuImportUnsafe",
  PTS_MENU_PACKAGE_CHECKSUM_MISMATCH: "menuImportTampered",
  PTS_MENU_PACKAGE_GAMEPLAY_INVALID: "menuImportGameplay",
  PTS_MENU_PACKAGE_TOO_LARGE: "menuImportTooLarge",
};

/** Menu Studio home: every saved menu, a blank-menu entry and `.ptsmenu` import. */
export function MenusPage() {
  const copy = useCopy();
  const locale = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ImportErrorKey | "menuCreateFailed" | "menuDeleteFailed" | null>(null);
  const [deleting, setDeleting] = useState<MenuSummaryView | null>(null);
  const [duplicate, setDuplicate] = useState<{ id: string; title: string } | null>(null);
  const [unboxed, setUnboxed] = useState<MenuDetailView | null>(null);
  const checkAchievements = useCheckAchievements();

  const menus = useQuery({
    queryKey: ["menus"],
    queryFn: async (): Promise<MenuSummaryView[]> => {
      const { data, error: loadError } = await apiClient.GET("/api/v1/menus");
      if (loadError || !data) throw new Error("menus unavailable");
      return data.items;
    },
  });
  const templates = useQuery({
    queryKey: ["menu-templates"],
    queryFn: async (): Promise<MenuTemplatesView> => {
      const { data, error: loadError } = await apiClient.GET("/api/v1/menu-templates");
      if (loadError || !data) throw new Error("templates unavailable");
      return data;
    },
    staleTime: Infinity,
  });

  async function onCreate() {
    setBusy(true);
    setError(null);
    setDuplicate(null);
    const { data, error: createError } = await apiClient.POST("/api/v1/menus", {
      body: { title: copy.menuDefaultTitle, dishIds: [] },
    });
    setBusy(false);
    if (createError || !data) {
      setError("menuCreateFailed");
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["menus"] });
    navigate(`/menus/${data.menuId}`);
  }

  async function onImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    setDuplicate(null);
    const form = new FormData();
    form.append("file", file);
    const { data, error: importError } = await apiClient.POST("/api/v1/menus/import-package", {
      body: form as never,
    });
    setBusy(false);
    if (importError || !data) {
      const failure = (importError as {
        error?: { code?: string; details?: { existingMenuId?: string; existingMenuTitle?: string } };
      } | undefined)?.error;
      const { existingMenuId: id, existingMenuTitle: title } = failure?.details ?? {};
      if (failure?.code === "PTS_MENU_DUPLICATE" && id && title) {
        setDuplicate({ id, title });
        return;
      }
      setError(IMPORT_ERRORS[failure?.code ?? ""] ?? "menuImportFailed");
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["menus"] });
    void queryClient.invalidateQueries({ queryKey: ["cookbook"] });
    // Tech Pack T7C: unbox the menu first; the "first import" toast joins in.
    setUnboxed(data);
    void checkAchievements();
  }

  async function onConfirmDelete() {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    if (target.menuId === duplicate?.id) setDuplicate(null);
    const { error: deleteError } = await apiClient.DELETE("/api/v1/menus/{menu_id}", {
      params: { path: { menu_id: target.menuId } },
    });
    if (deleteError) {
      setError("menuDeleteFailed");
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["menus"] });
  }

  const thumbFor = (templateId: string) =>
    templates.data?.templates.find((template) => template.templateId === templateId)?.thumbUrl ?? null;
  const templateLabel = (templateId: string) => {
    const template = templates.data?.templates.find((candidate) => candidate.templateId === templateId);
    if (!template) return templateId;
    return locale === "zh-CN" ? template.labelZh : template.labelEn;
  };
  const originLabel = (origin: MenuSummaryView["origin"]) =>
    origin === "IMPORTED" ? copy.menuOriginImported : origin === "SEEDED" ? copy.menuOriginSeeded : null;

  return (
    <main className="menus-page">
      <div className="page-header">
        <div>
          <h1>{copy.menuStudioTitle}</h1>
        </div>
        <div className="menus-actions">
          <button className="btn btn-primary" type="button" onClick={() => void onCreate()} disabled={busy}>
            {copy.menuCreateBlank}
          </button>
          <button className="btn" type="button" onClick={() => fileRef.current?.click()} disabled={busy}>
            <img className="menus-import__icon" src={menuScrollUrl} alt="" width={32} height={32} />
            {copy.menuImportPackage}
          </button>
          <input
            ref={fileRef}
            className="visually-hidden"
            type="file"
            accept=".ptsmenu,application/octet-stream,application/zip"
            aria-label={copy.menuImportPackage}
            onChange={(event) => void onImport(event)}
          />
        </div>
      </div>

      {duplicate && (
        <div role="alert" className="status-banner">
          {copy.menuDuplicate.replace("{title}", () => duplicate.title)}{" "}
          <button className="btn" type="button" onClick={() => navigate("/menus/" + encodeURIComponent(duplicate.id))}>
            {copy.menuOpenExisting}
          </button>
        </div>
      )}
      {error && (
        <p className="status-banner status-error" role="alert">
          {copy[error]}
        </p>
      )}
      {busy && <p className="hint" role="status">{copy.menuWorking}</p>}

      {menus.isLoading && <ParchmentSkeleton inline rows={3} />}
      {menus.isError && <p className="status-banner status-error">{copy.menuListFailed}</p>}
      {menus.data && menus.data.length === 0 && (
        <div className="paper-panel menus-empty">
          <img className="menus-empty__icon" src={menuScrollUrl} alt="" width={64} height={64} />
          <p>{copy.menuListEmpty}</p>
          <Link className="btn" to="/cookbook">
            {copy.menuGoToCookbook}
          </Link>
        </div>
      )}

      <ul className="menu-card-list">
        {(menus.data ?? []).map((menu) => {
          const thumb = thumbFor(menu.templateId);
          const badge = originLabel(menu.origin);
          return (
            <li key={menu.menuId} className="menu-summary paper-panel">
              <Link className="menu-summary__open" to={`/menus/${menu.menuId}`}>
                <span className="menu-summary__thumb">
                  {thumb && <img src={thumb} alt="" />}
                </span>
                <span className="menu-summary__body">
                  <strong>{menu.title}</strong>
                  {menu.subtitle && <span className="menu-summary__subtitle">{menu.subtitle}</span>}
                  <span className="menu-summary__meta">
                    {copy.menuSummaryMeta
                      .replace("{count}", String(menu.itemCount))
                      .replace("{template}", templateLabel(menu.templateId))}
                  </span>
                  <span className="menu-summary__meta">
                    {copy.menuAuthorNote.replace("{author}", () => menu.effectiveAuthorName)}
                  </span>
                  <span className="menu-summary__icons" aria-hidden="true">
                    {menu.icon16AssetIds.map((id) => (
                      <img key={id} src={assetUrl(id) ?? ""} alt="" width={24} height={24} />
                    ))}
                  </span>
                </span>
                {badge && <span className="menu-summary__badge">{badge}</span>}
              </Link>
              <button
                className="btn btn-small"
                type="button"
                aria-label={copy.menuDelete.replace("{title}", menu.title)}
                onClick={() => setDeleting(menu)}
              >
                {copy.menuDeleteShort}
              </button>
            </li>
          );
        })}
      </ul>

      {unboxed && (
        <MenuImportCelebrationModal
          menu={unboxed}
          onOpenMenu={() => navigate(`/menus/${unboxed.menuId}`)}
          onOpenCookbook={() => navigate("/cookbook")}
          onClose={() => setUnboxed(null)}
        />
      )}

      {deleting && (
        <PixelModal
          title={copy.menuDeleteTitle}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button className="btn btn-danger" type="button" onClick={() => void onConfirmDelete()}>
                {copy.menuDeleteShort}
              </button>
              <button className="btn" type="button" onClick={() => setDeleting(null)}>
                {copy.cancelDelete}
              </button>
            </>
          }
        >
          <p>{copy.menuDeleteMessage.replace("{title}", deleting.title)}</p>
        </PixelModal>
      )}
    </main>
  );
}
