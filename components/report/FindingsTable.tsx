"use client";

import { useState } from "react";
import { SeverityBadge } from "@/components/shared/SeverityBadge";
import { getArtifactPresignedUrl } from "@/lib/api/reports";
import type { ReportFinding } from "@/lib/types";

function fileWithLine(item: ReportFinding): string {
  if (!item.file) {
    return "-";
  }
  if (!item.line) {
    return item.file;
  }
  return `${item.file}:${item.line}`;
}

export function FindingsTable({
  findings,
  emptyMessage,
  showStage = false,
  runId,
}: {
  findings: ReportFinding[];
  emptyMessage: string;
  showStage?: boolean;
  runId?: string;
}) {
  const [openingArtifact, setOpeningArtifact] = useState<string | null>(null);

  const openArtifact = async (path: string) => {
    if (!runId) {
      return;
    }

    setOpeningArtifact(path);
    try {
      const payload = await getArtifactPresignedUrl(runId, path);
      window.open(payload.url, "_blank", "noopener,noreferrer");
    } finally {
      setOpeningArtifact(null);
    }
  };

  if (findings.length === 0) {
    return <p className="text-sm text-qube-muted">{emptyMessage}</p>;
  }

  return (
    <div className="overflow-x-auto rounded border border-qube-border bg-qube-surface">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-qube-border text-xs uppercase text-qube-muted">
          <tr>
            <th className="px-3 py-2">Title</th>
            {showStage && <th className="px-3 py-2">Stage</th>}
            <th className="px-3 py-2">File:Line</th>
            <th className="px-3 py-2">Severity</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Error</th>
            <th className="px-3 py-2">Screenshot</th>
          </tr>
        </thead>
        <tbody>
          {findings.map((item) => (
            <tr key={item.id} className="border-b border-qube-border/60 align-top last:border-b-0">
              <td className="px-3 py-2 font-medium">{item.title}</td>
              {showStage && <td className="px-3 py-2 uppercase text-qube-muted">{item.stage || "-"}</td>}
              <td className="px-3 py-2 font-mono text-xs text-qube-muted">{fileWithLine(item)}</td>
              <td className="px-3 py-2">
                <SeverityBadge severity={item.severity} />
              </td>
              <td className="px-3 py-2">
                <span className="rounded border border-red-900 bg-red-950/40 px-2 py-0.5 text-xs uppercase text-red-400">
                  failed
                </span>
              </td>
              <td className="max-w-md px-3 py-2 text-xs text-qube-muted">
                <p>{item.error_message || "-"}</p>
                <details className="mt-1">
                  <summary className="cursor-pointer text-qube-text">Details</summary>
                  <pre className="mt-1 overflow-auto rounded border border-qube-border bg-qube-bg p-2 text-[11px] text-qube-muted">
                    {JSON.stringify(
                      {
                        id: item.id,
                        stage: item.stage,
                        evidence: item.evidence,
                        cwe: item.cwe,
                        cvss: item.cvss,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              </td>
              <td className="px-3 py-2 text-xs">
                {item.screenshot_path && runId ? (
                  <button
                    className="rounded border border-qube-border px-2 py-1 font-mono text-[11px] hover:bg-qube-border/50 disabled:opacity-60"
                    onClick={() => openArtifact(item.screenshot_path as string)}
                    disabled={openingArtifact === item.screenshot_path}
                  >
                    {openingArtifact === item.screenshot_path ? "Opening..." : "Open"}
                  </button>
                ) : item.screenshot_path ? (
                  <span className="font-mono text-qube-text">{item.screenshot_path}</span>
                ) : (
                  <span className="text-qube-muted">-</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
