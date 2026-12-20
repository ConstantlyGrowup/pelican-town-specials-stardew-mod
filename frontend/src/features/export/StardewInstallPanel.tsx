import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";
import { useStardewPicker } from "../../app/desktop/desktopShell";
import { useCopy } from "../../i18n/locale";
import { PrerequisiteLink } from "../guide/AppGuideModal";

type Environment = components["schemas"]["StardewEnvironmentView"];
type InstallResult = components["schemas"]["ModInstallResultView"];
type Action = "pick" | "path" | "shortcut" | "install" | "open" | "launch";
const environmentKey = ["stardew", "environment"] as const;
const errors = {
  PTS_STARDEW_DIR_INVALID: "installInvalid",
  PTS_STARDEW_DIR_NOT_CONFIGURED: "installInvalid",
  PTS_STARDEW_SHORTCUT_TOO_LARGE: "installShortcutInvalid",
  PTS_STARDEW_PACK_CONFLICT: "installConflict",
  PTS_STARDEW_PACK_DUPLICATE: "installDuplicate",
  PTS_STARDEW_ZIP_INVALID: "installInvalidPack",
  PTS_STARDEW_SMAPI_MISSING: "installLaunchNoSmapi",
  PTS_STARDEW_GAME_RUNNING: "installLaunchRunning",
  PTS_EXPORT_NOT_READY: "installInvalidPack",
} as const;
const fallback = {
  pick: "installPickError",
  path: "installPathError",
  shortcut: "installInvalid",
  install: "installError",
  open: "installOpenError",
  launch: "installLaunchError",
} as const;

type ErrorKey = typeof errors[keyof typeof errors] | typeof fallback[Action];

function Lights({ environment }: { environment?: Environment }) {
  const copy = useCopy();
  const outdated = environment?.contentPatcherOutdated ?? false;
  const lights = [
    { name: copy.installGame, ready: environment?.gameExeFound, mod: null },
    { name: copy.installSmapi, ready: environment?.smapiInstalled, mod: "smapi" },
    { name: copy.installPatcher, ready: environment?.contentPatcherInstalled && !outdated, mod: "patcher" },
  ] as const;
  return (
    <ul className="install-lights" aria-label={copy.installLights}>
      {lights.map(({ name, ready, mod }) => (
        <li key={name} data-ready={Boolean(ready)}>
          <span className="install-lamp" aria-hidden="true" />
          <h3>{name}</h3>
          <span className="install-light-status">
            {!mod ? (ready ? copy.installLocated : copy.installNotLocated)
              : ready ? copy.installReady
              : mod === "patcher" && outdated
                ? copy.installOutdated.replace("{version}", environment?.contentPatcherVersion ?? "")
                : copy.installMissing}
            {mod === "patcher" && ready && environment?.contentPatcherVersion
              ? " v" + environment.contentPatcherVersion : null}
          </span>
          {mod && !ready && <PrerequisiteLink mod={mod} />}
        </li>
      ))}
    </ul>
  );
}

export function StardewInstallPanel({ exportId }: { exportId: string }) {
  const copy = useCopy();
  const picker = useStardewPicker();
  const fileInput = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState("");
  const [changing, setChanging] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<InstallResult | null>(null);
  const [message, setMessage] = useState<{ key: ErrorKey; folder?: string } | null>(null);
  const [launched, setLaunched] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: environmentKey,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/stardew/environment");
      if (error || !data) throw new Error("environment unavailable");
      return data;
    },
    retry: false,
    refetchOnWindowFocus: false,
  });
  const environment = query.data;
  // Compares file contents, so a menu that changed since can still be updated.
  const statusKey = ["stardew", "installed", exportId, environment?.modsDir] as const;
  const status = useQuery({
    queryKey: statusKey,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/exports/{export_id}/install-status", {
        params: { path: { export_id: exportId } },
      });
      if (error || !data) throw new Error("install status unavailable");
      return data;
    },
    enabled: environment?.detected ?? false,
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const busy = action !== null || query.isFetching;
  const editing = !environment?.detected || changing;
  const canLaunch = !editing && !query.isError && environment.gameExeFound && environment.smapiInstalled;
  const patcherReady = environment?.contentPatcherInstalled && !environment.contentPatcherOutdated;
  const inMods = !editing && !query.isError && !status.isError && status.data?.installed === true;
  const installed = inMods && result?.environment.modsDir === environment.modsDir ? result : null;

  async function run(kind: Action, operation: () => Promise<void>) {
    if (busy) return;
    setMessage(null);
    setLaunched(false);
    setAction(kind);
    try {
      await operation();
    } catch (error) {
      const detail = (error as {
        error?: { code?: keyof typeof errors; details?: { folder?: string } };
      } | null)?.error;
      setMessage({
        key: (detail?.code && errors[detail.code]) || fallback[kind],
        folder: detail?.details?.folder,
      });
    } finally {
      setAction(null);
    }
  }

  function remember(data: Environment) {
    client.setQueryData(environmentKey, data);
    setChanging(false);
    setPath("");
    setResult(null);
  }

  async function savePath(value: string) {
    const { data, error } = await apiClient.PUT("/api/v1/stardew/install-path", {
      body: { path: value.trim() },
    });
    if (error || !data) throw error;
    remember(data);
  }

  function browse() {
    if (!picker) {
      fileInput.current?.click();
      return;
    }
    void run("pick", async () => {
      const chosen = await picker();
      if (chosen) await savePath(chosen);
    });
  }

  function shortcut(file?: File) {
    if (!file || busy) return;
    if (!/\.(lnk|url)$/i.test(file.name) || file.size > 1024 * 1024) {
      setMessage({ key: "installShortcutInvalid" });
      return;
    }
    void run("shortcut", async () => {
      const form = new FormData();
      form.append("file", file);
      const { data, error } = await apiClient.POST("/api/v1/stardew/resolve-shortcut", {
        body: form as never,
      });
      if (error || !data) throw error;
      remember(data);
    });
  }

  async function install() {
    setResult(null);
    const { data, error } = await apiClient.POST("/api/v1/exports/{export_id}/install-to-mods", {
      params: { path: { export_id: exportId } },
    });
    if (error || !data) throw error;
    client.setQueryData(environmentKey, data.environment);
    client.setQueryData(["stardew", "installed", exportId, data.environment.modsDir], { installed: true });
    setResult(data);
  }

  async function openMods() {
    const { error } = await apiClient.POST("/api/v1/stardew/open-mods-folder");
    if (error) throw error;
  }

  async function launch() {
    const { error } = await apiClient.POST("/api/v1/stardew/launch-game");
    if (error) throw error;
    setLaunched(true);
  }

  return (
    <section className="paper-panel install-panel" aria-labelledby="install-title" aria-busy={busy}>
      <div className="install-heading">
        <h2 id="install-title">{copy.installTitle}</h2>
        <button className="btn btn-small" type="button" disabled={busy}
          onClick={() => {
            setMessage(null);
            void query.refetch();
            if (environment?.detected) void status.refetch();
          }}>
          {copy.installRefresh}
        </button>
      </div>
      {query.isLoading ? <p role="status">{copy.loading}</p> : (
        <>
          {query.isError && <p className="status-banner status-error">{copy.installCheckError}</p>}
          <Lights environment={environment} />
          {environment?.detected && (
            <div className="install-location">
              <span>{copy.installModsPath}</span>
              <bdi>{environment.modsDir}</bdi>
              <button className="btn btn-small" type="button" disabled={busy} onClick={() => {
                setChanging(!changing);
                setMessage(null);
                setPath("");
              }}>
                {changing ? copy.cancelDelete : copy.installChoose}
              </button>
            </div>
          )}
          {editing && (
            <form className="install-path" onSubmit={(event) => {
              event.preventDefault();
              if (path.trim()) void run("path", () => savePath(path));
            }}>
              <input ref={fileInput} hidden type="file" accept=".lnk,.url" onChange={(event) => {
                shortcut(event.currentTarget.files?.[0]);
                event.currentTarget.value = "";
              }} />
              <button
                type="button"
                className="install-drop"
                disabled={busy}
                data-dragging={dragging}
                onClick={browse}
                onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  shortcut(event.dataTransfer.files[0]);
                }}
              >
                <span aria-hidden="true">⇩</span>
                {picker ? copy.installDrop : copy.installDropBrowser}
              </button>
              <div className="install-inputs">
                <input
                  aria-label={copy.installGamePath}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={copy.installPathHint}
                  value={path}
                  onChange={(event) => setPath(event.target.value)}
                  disabled={busy}
                />
                {picker && (
                  <button type="button" className="btn" disabled={busy} onClick={browse}>{copy.installBrowse}</button>
                )}
                <button type="submit" className="btn" disabled={busy || !path.trim()}>{copy.installPathConfirm}</button>
              </div>
            </form>
          )}
        </>
      )}
      <div className="install-actions">
        {!inMods && (
          <button className="btn btn-primary" type="button" disabled={busy || status.isFetching || editing || query.isError}
            onClick={() => void run("install", install)}>
            {action === "install" ? copy.installingPack : copy.installAction}
          </button>
        )}
        {canLaunch && (
          <button className={inMods ? "btn btn-primary" : "btn"} type="button" disabled={busy}
            onClick={() => void run("launch", launch)}>
            {copy.installLaunch}
          </button>
        )}
        {inMods && (
          <button className="btn" type="button" disabled={busy} onClick={() => void run("open", openMods)}>
            {copy.installOpenMods}
          </button>
        )}
      </div>
      {inMods && (
        <div className="install-receipt" role="status">
          <strong>{installed
            ? (installed.replacedExisting ? copy.installUpdated : copy.installNew)
              .replace("{pack}", installed.packFolderName)
            : copy.installAlready}</strong>
          {!environment.smapiInstalled || !patcherReady
            ? <p>{copy.installReminder}</p> : installed && <p>{copy.installRestart}</p>}
        </div>
      )}
      {canLaunch && !patcherReady && !inMods && <p className="install-note">{copy.installLaunchNoPatcher}</p>}
      {launched && <p role="status" className="install-note">{copy.installLaunched}</p>}
      {message && <p role="alert" className="status-banner status-error">{copy[message.key].replace("{folder}", () => message.folder ?? "")}</p>}
    </section>
  );
}
