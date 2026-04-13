"use client";

import { useMemo, useState } from "react";
import { FindingsTable } from "@/components/report/FindingsTable";
import type { FindingSeverity, MergedReport, ReportFinding } from "@/lib/types";

type StatusFilter = "all" | "failed" | "passed";

export function FunctionalTab({ report }: { report: MergedReport }) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [severityFilter, setSeverityFilter] = useState<"all" | FindingSeverity>("all");
  const [fileQuery, setFileQuery] = useState("");

  const findings = useMemo(() => {
    const functional = report.findings.filter((item) => item.category === "functional");

    return functional.filter((item: ReportFinding) => {
      if (statusFilter === "passed") {
        return false;
      }
      if (severityFilter !== "all" && item.severity !== severityFilter) {
        return false;
      }
      if (fileQuery.trim() && !(item.file || "").toLowerCase().includes(fileQuery.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [fileQuery, report.findings, severityFilter, statusFilter]);

  return (
    <div className="space-y-3">
      <div className="grid gap-2 rounded border border-qube-border bg-qube-surface p-3 md:grid-cols-3">
        <label className="text-xs text-qube-muted">
          Status
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            className="mt-1 w-full rounded border border-qube-border bg-qube-bg px-2 py-1 text-sm text-qube-text"
          >
            <option value="all">all</option>
            <option value="failed">failed</option>
            <option value="passed">passed</option>
          </select>
        </label>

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
          File path search
          <input
            value={fileQuery}
            onChange={(event) => setFileQuery(event.target.value)}
            placeholder="e.g. tests/login.spec.ts"
            className="mt-1 w-full rounded border border-qube-border bg-qube-bg px-2 py-1 text-sm text-qube-text"
          />
        </label>
      </div>

      <FindingsTable
        findings={findings}
        emptyMessage="No functional findings match the current filters."
        showStage
        runId={report.run_id}
      />
    </div>
  );
}
