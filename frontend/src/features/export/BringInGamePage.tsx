import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";
import { useCopy } from "../../i18n/locale";
import { GuideButton } from "../guide/AppGuideModal";
import { StardewInstallPanel } from "./StardewInstallPanel";
import { ParchmentSkeleton } from "../../components/ui/ParchmentSkeleton";

type ExportRecordView = components["schemas"]["ExportRecordView"];

export function BringInGamePage() {
  const copy = useCopy();
  const { exportId } = useParams<{ exportId: string }>();
  // The transient folder error stores a catalog key so a live message
  // re-localizes when the user switches the UI language (M7-T25-I18N-001).
  const [folderError, setFolderError] = useState<"openFolderFailed" | null>(null);

  const query = useQuery({
    queryKey: ["export", exportId],
    queryFn: async (): Promise<ExportRecordView> => {
      const { data, error } = await apiClient.GET("/api/v1/exports/{export_id}", {
        params: { path: { export_id: exportId ?? "" } },
      });
      if (error || !data) {
        throw new Error("load failed");
      }
      return data;
    },
    enabled: Boolean(exportId),
  });

  async function onOpenFolder() {
    setFolderError(null);
    try {
      const { error } = await apiClient.POST("/api/v1/exports/{export_id}/open-folder", {
        params: { path: { export_id: exportId ?? "" } },
      });
      if (error) setFolderError("openFolderFailed");
    } catch {
      setFolderError("openFolderFailed");
    }
  }

  function onDownload() {
    window.location.href = `/api/v1/exports/${exportId ?? ""}/download`;
  }

  if (query.isLoading) {
    return (
      <ParchmentSkeleton title={copy.bringInGameTitle} />
    );
  }

  if (query.isError || !query.data) {
    return (
      <main className="bring-page">
        <h1>{copy.bringInGameTitle}</h1>
        <div className="status-banner status-error">{copy.exportRecordNotFound}</div>
        <Link to="/cookbook" className="btn">
          {copy.backToCookbook}
        </Link>
      </main>
    );
  }

  const record = query.data;
  const statusLabel = copy.exportStatusLabels[record.status] ?? record.status;
  const ready = record.status === "SUCCEEDED";

  return (
    <main className="bring-page">
      <div className="page-header">
        <h1>{copy.bringInGameTitle}</h1>
        <GuideButton installation />
      </div>

      {ready && <StardewInstallPanel key={record.exportId} exportId={record.exportId} />}

      <section className="paper-panel bring-summary">
        <div>
          <h2>{record.spec.packDisplayName}</h2>
          <span>{copy.versionLabel}: {record.spec.version}</span>{" "}
          <span className={`export-stamp${ready ? " export-stamp-success" : ""}`}>{statusLabel}</span>
          <p>{record.spec.description}</p>
        </div>
        <div className="action-row">
          <button className="btn" type="button" disabled={!ready} onClick={onDownload}>
            {copy.downloadZip}
          </button>
          <button className="btn" type="button" onClick={() => void onOpenFolder()}>
            {copy.openExportFolder}
          </button>
        </div>
        {folderError && <div role="alert" className="status-banner status-error">{copy[folderError]}</div>}
      </section>
    </main>
  );
}
