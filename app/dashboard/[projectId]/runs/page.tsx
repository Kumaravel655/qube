"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { GateBadge } from "@/components/shared/GateBadge";
import { RunStatusBadge } from "@/components/shared/RunStatusBadge";
import { useRunFilterOptions, useRuns } from "@/lib/api/runs";
import { formatDate, formatDuration, formatRelativeDate, shortSha, truncate } from "@/lib/utils";
import type { GateDecision } from "@/lib/types";

type RunStatusFilter = "" | "passed" | "warned" | "blocked" | "running" | "failed" | "queued" | "cancelled";

function statusLabel(value: string): string {
  if (value === "passed") return "passed";
  if (value === "warned") return "warned";
  if (value === "blocked") return "blocked";
  return value;
}

export default function RunHistoryPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;

  const [statusInput, setStatusInput] = useState<RunStatusFilter>("");
  const [branchInput, setBranchInput] = useState("all");
  const [fromDateInput, setFromDateInput] = useState("");
  const [toDateInput, setToDateInput] = useState("");

  const [status, setStatus] = useState<RunStatusFilter>("");
  const [branch, setBranch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useRuns(projectId, {
    page,
    limit: 20,
    status: status || undefined,
    branch: branch || undefined,
    from: fromDate || undefined,
    to: toDate || undefined,
  });
  const { data: filterOptions } = useRunFilterOptions(projectId);
  const statusOptions = filterOptions?.status_options || ["passed", "warned", "blocked", "running", "failed", "queued", "cancelled"];

  const applyFilters = () => {
    setStatus(statusInput);
    setBranch(branchInput === "all" ? "" : branchInput.trim());
    setFromDate(fromDateInput);
    setToDate(toDateInput);
    setPage(1);
  };

  const clearFilters = () => {
    setStatusInput("");
    setBranchInput("all");
    setFromDateInput("");
    setToDateInput("");

    setStatus("");
    setBranch("");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <h2 className="mb-3 text-lg font-semibold">Run History</h2>
        <div className="grid gap-2 md:grid-cols-4">
          <label className="text-xs text-qube-muted">
            Status
            <select
              className="mt-1 w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm text-qube-text"
              value={statusInput}
              onChange={(event) => setStatusInput(event.target.value as RunStatusFilter)}
            >
              <option value="">all</option>
              {statusOptions.map((value) => (
                <option key={value} value={value}>
                  {statusLabel(value)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs text-qube-muted">
            Branch
            <select
              className="mt-1 w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm"
              value={branchInput}
              onChange={(event) => setBranchInput(event.target.value)}
            >
              <option value="all">all branches</option>
              {(filterOptions?.branches || []).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs text-qube-muted">
            From
            <input
              type="date"
              className="mt-1 w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm"
              value={fromDateInput}
              onChange={(event) => setFromDateInput(event.target.value)}
            />
          </label>

          <label className="text-xs text-qube-muted">
            To
            <input
              type="date"
              className="mt-1 w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm"
              value={toDateInput}
              onChange={(event) => setToDateInput(event.target.value)}
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="rounded border border-qube-border px-3 py-2 text-sm" onClick={applyFilters}>
            Apply Filters
          </button>
          <button className="rounded border border-qube-border px-3 py-2 text-sm" onClick={clearFilters}>
            Reset
          </button>
        </div>
      </div>

      <div className="rounded border border-qube-border bg-qube-surface p-4">
        {isLoading ? (
          <p className="text-sm text-qube-muted">Loading...</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] text-sm">
              <thead>
                <tr className="border-b border-qube-border text-left text-qube-muted">
                  <th className="px-2 py-2">Run ID</th>
                  <th className="px-2 py-2">Branch</th>
                  <th className="px-2 py-2">Commit</th>
                  <th className="px-2 py-2">Triggered</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Gate</th>
                  <th className="px-2 py-2">Duration</th>
                  <th className="px-2 py-2">Started</th>
                  <th className="px-2 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(data?.items || []).map((run) => (
                  <tr key={run.id} className="border-b border-qube-border/70">
                    <td className="px-2 py-2 font-mono">
                      <Link href={`/dashboard/${projectId}/runs/${run.id}`}>{run.id}</Link>
                    </td>
                    <td className="px-2 py-2">
                      <span className="rounded border border-qube-border px-2 py-0.5 text-xs">{run.branch}</span>
                    </td>
                    <td className="px-2 py-2">
                      <p className="font-mono text-xs">{shortSha(run.commit_sha)}</p>
                      <p className="max-w-sm text-xs text-qube-muted" title={run.commit_message || ""}>
                        {truncate(run.commit_message, 70)}
                      </p>
                    </td>
                    <td className="px-2 py-2 text-xs text-qube-muted">
                      {run.triggered_by}
                      {run.actor ? ` by ${run.actor}` : ""}
                    </td>
                    <td className="px-2 py-2"><RunStatusBadge status={run.status} /></td>
                    <td className="px-2 py-2"><GateBadge decision={(run.gate_decision || null) as GateDecision} /></td>
                    <td className="px-2 py-2">{formatDuration(run.started_at, run.completed_at)}</td>
                    <td className="px-2 py-2" title={formatDate(run.started_at || run.created_at)}>
                      {formatRelativeDate(run.started_at || run.created_at)}
                    </td>
                    <td className="px-2 py-2 text-xs">
                      <Link className="underline" href={`/dashboard/${projectId}/runs/${run.id}/report`}>
                        View report
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {(data?.items || []).length === 0 && <p className="mt-3 text-sm text-qube-muted">No runs match the selected filters.</p>}
          </div>
        )}

        <div className="mt-3 flex items-center gap-2">
          <button
            className="rounded border border-qube-border px-3 py-1 text-sm"
            disabled={page <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            Prev
          </button>
          <span className="text-sm text-qube-muted">Page {data?.page || page}</span>
          <button
            className="rounded border border-qube-border px-3 py-1 text-sm"
            disabled={Boolean(data && data.page * data.limit >= data.total)}
            onClick={() => setPage((value) => value + 1)}
          >
            Next
          </button>
          {data && (
            <span className="ml-auto text-xs text-qube-muted">
              Showing {data.items.length} runs on this page ({data.total} total)
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
