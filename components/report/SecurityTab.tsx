"use client";

import { useMemo, useState } from "react";
import { SeverityBadge } from "@/components/shared/SeverityBadge";
import type { FindingSeverity, MergedReport, ReportFinding } from "@/lib/types";

const ORDER: FindingSeverity[] = ["critical", "high", "medium", "low", "info"];

function stringifyEvidence(evidence: ReportFinding["evidence"]): string {
  if (!evidence) {
    return "-";
  }
  const entries = Object.entries(evidence);
  if (entries.length === 0) {
    return "-";
  }
  return entries
    .slice(0, 3)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(" | ");
}

export function SecurityTab({ report }: { report: MergedReport }) {
  const [severityFilter, setSeverityFilter] = useState<"all" | FindingSeverity>("all");
  const [toolFilter, setToolFilter] = useState<"all" | string>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | string>("all");

  const securityFindings = useMemo(() => {
    const base = report.findings.filter((item) => item.category === "security");
    return base
      .filter((item) => {
        if (severityFilter !== "all" && item.severity !== severityFilter) {
          return false;
        }
        if (toolFilter !== "all" && (item.stage || "unknown") !== toolFilter) {
          return false;
        }
        if (categoryFilter !== "all" && item.category !== categoryFilter) {
          return false;
        }
        return true;
      })
      .sort((left, right) => ORDER.indexOf(left.severity) - ORDER.indexOf(right.severity));
  }, [categoryFilter, report.findings, severityFilter, toolFilter]);

  const tools = Array.from(new Set(report.findings.filter((item) => item.category === "security").map((item) => item.stage || "unknown")));

  return (
    <div className="space-y-3">
      <div className="grid gap-2 rounded border border-qube-border bg-qube-surface p-3 md:grid-cols-3">
        <label className="text-xs text-qube-muted">
          Severity
          <select
            value={severityFilter}
            onChange={(event) => setSeverityFilter(event.target.value as "all" | FindingSeverity)}
            className="mt-1 w-full rounded border border-qube-border bg-qube-bg px-2 py-1 text-sm text-qube-text"
          >
            <option value="all">all</option>
            <option value="critical">critical</option>
            <option value="high">high</option>
            <option value="medium">medium</option>
            <option value="low">low</option>
            <option value="info">info</option>
          </select>
        </label>

        <label className="text-xs text-qube-muted">
          Tool
          <select
            value={toolFilter}
            onChange={(event) => setToolFilter(event.target.value)}
            className="mt-1 w-full rounded border border-qube-border bg-qube-bg px-2 py-1 text-sm text-qube-text"
          >
            <option value="all">all</option>
            {tools.map((tool) => (
              <option key={tool} value={tool}>
                {tool}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs text-qube-muted">
          Category
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className="mt-1 w-full rounded border border-qube-border bg-qube-bg px-2 py-1 text-sm text-qube-text"
          >
            <option value="all">all</option>
            <option value="security">security</option>
          </select>
        </label>
      </div>

      {securityFindings.length === 0 ? (
        <p className="text-sm text-qube-muted">No security findings match the current filters.</p>
      ) : (
        <div className="overflow-x-auto rounded border border-qube-border bg-qube-surface">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-qube-border text-xs uppercase text-qube-muted">
              <tr>
                <th className="px-3 py-2">Risk</th>
                <th className="px-3 py-2">Alert</th>
                <th className="px-3 py-2">Evidence</th>
                <th className="px-3 py-2">URL/File</th>
                <th className="px-3 py-2">CWE</th>
                <th className="px-3 py-2">Tool</th>
              </tr>
            </thead>
            <tbody>
              {securityFindings.map((item) => (
                <tr key={item.id} className="border-b border-qube-border/60 align-top last:border-b-0">
                  <td className="px-3 py-2">
                    <SeverityBadge severity={item.severity} />
                  </td>
                  <td className="px-3 py-2 font-medium">{item.title}</td>
                  <td className="max-w-md px-3 py-2 text-xs text-qube-muted">{stringifyEvidence(item.evidence)}</td>
                  <td className="px-3 py-2 text-xs text-qube-muted">{(item.evidence?.url as string) || item.file || "-"}</td>
                  <td className="px-3 py-2 text-xs">{item.cwe || "-"}</td>
                  <td className="px-3 py-2 uppercase text-qube-muted">{item.stage || "unknown"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
