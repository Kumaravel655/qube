"use client";

import { useState } from "react";
import { api } from "@/lib/api/client";
import { ApiTab } from "@/components/report/ApiTab";
import { FunctionalTab } from "@/components/report/FunctionalTab";
import { GateTraceTab } from "@/components/report/GateTraceTab";
import { PerformanceTab } from "@/components/report/PerformanceTab";
import { SecurityTab } from "@/components/report/SecurityTab";
import { SummaryTab } from "@/components/report/SummaryTab";
import { getArtifactPresignedUrl, useArtifacts } from "@/lib/api/reports";
import type { GateResult, MergedReport } from "@/lib/types";
import { cn } from "@/lib/utils";

const tabs = ["Summary", "Functional", "Performance", "Security", "API", "Gate Trace"] as const;
type ReportTab = (typeof tabs)[number];

function downloadFile(filename: string, content: string, contentType: string): void {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ReportViewer({ report, gate }: { report: MergedReport; gate: GateResult | undefined }) {
  const [activeTab, setActiveTab] = useState<ReportTab>("Summary");
  const [busy, setBusy] = useState(false);
  const [openingArtifact, setOpeningArtifact] = useState<string | null>(null);

  const { data: artifacts, isLoading: loadingArtifacts } = useArtifacts(report.run_id);

  const handleDownloadJson = () => {
    const payload = {
      report,
      gate: gate || null,
    };
    downloadFile(`${report.run_id}.report.json`, JSON.stringify(payload, null, 2), "application/json");
  };

  const handleDownloadHtml = async () => {
    setBusy(true);
    try {
      const { data } = await api.get<string>(`/runs/${report.run_id}/report/html`, {
        responseType: "text",
      });
      downloadFile(`${report.run_id}.report.html`, data, "text/html");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyShareLink = async () => {
    await navigator.clipboard.writeText(window.location.href);
  };

  const handleOpenArtifact = async (path: string) => {
    setOpeningArtifact(path);
    try {
      const payload = await getArtifactPresignedUrl(report.run_id, path);
      window.open(payload.url, "_blank", "noopener,noreferrer");
    } finally {
      setOpeningArtifact(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-qube-muted">Run: {report.run_id}</p>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleDownloadJson}
            className="rounded border border-qube-border px-3 py-1.5 text-sm hover:bg-qube-border/50"
          >
            Export JSON
          </button>
          <button
            onClick={handleDownloadHtml}
            disabled={busy}
            className="rounded border border-qube-border px-3 py-1.5 text-sm hover:bg-qube-border/50 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {busy ? "Exporting HTML..." : "Export HTML"}
          </button>
          <button
            onClick={handleCopyShareLink}
            className="rounded border border-qube-border px-3 py-1.5 text-sm hover:bg-qube-border/50"
          >
            Copy share link
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab}
            className={cn(
              "rounded border px-3 py-1.5 text-sm",
              activeTab === tab
                ? "border-qube-accent bg-qube-accent/15 text-qube-text"
                : "border-qube-border text-qube-muted hover:bg-qube-border/50",
            )}
            onClick={() => setActiveTab(tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === "Summary" && <SummaryTab report={report} gate={gate} />}
      {activeTab === "Functional" && <FunctionalTab report={report} />}
      {activeTab === "Performance" && <PerformanceTab report={report} />}
      {activeTab === "Security" && <SecurityTab report={report} />}
      {activeTab === "API" && <ApiTab report={report} />}
      {activeTab === "Gate Trace" && <GateTraceTab gate={gate} />}

      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <p className="mb-2 text-xs uppercase text-qube-muted">Artifacts</p>
        {loadingArtifacts ? (
          <p className="text-sm text-qube-muted">Loading artifacts...</p>
        ) : !artifacts || artifacts.length === 0 ? (
          <p className="text-sm text-qube-muted">No artifacts available yet.</p>
        ) : (
          <div className="grid gap-2">
            {artifacts.map((item) => {
              const relativePath = item.startsWith(`${report.run_id}/`)
                ? item.slice(`${report.run_id}/`.length)
                : item;
              return (
                <div key={item} className="flex items-center justify-between gap-3 rounded border border-qube-border/70 bg-qube-bg px-3 py-2">
                  <p className="truncate font-mono text-xs text-qube-text" title={item}>
                    {item}
                  </p>
                  <button
                    className="rounded border border-qube-border px-2 py-1 text-xs hover:bg-qube-border/50 disabled:opacity-60"
                    onClick={() => handleOpenArtifact(relativePath)}
                    disabled={openingArtifact === relativePath}
                  >
                    {openingArtifact === relativePath ? "Opening..." : "Open"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
