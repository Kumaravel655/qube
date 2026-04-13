"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { useParams } from "next/navigation";
import { GateBadge } from "@/components/shared/GateBadge";
import { RunStatusBadge } from "@/components/shared/RunStatusBadge";
import { useProject, useUploadProjectSource } from "@/lib/api/projects";
import { useRuns } from "@/lib/api/runs";
import { formatDate, formatDuration, formatRelativeDate, shortSha, truncate } from "@/lib/utils";

export default function ProjectOverviewPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;

  const { data: project } = useProject(projectId);
  const { data: runPage, isLoading } = useRuns(projectId, { page: 1, limit: 10 });
  const uploadProjectSource = useUploadProjectSource();
  const [archiveFile, setArchiveFile] = useState<File | null>(null);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);

  async function onUploadZip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!archiveFile) {
      return;
    }

    setUploadMessage(null);
    try {
      const result = await uploadProjectSource.mutateAsync({
        projectId,
        file: archiveFile,
      });
      if (result.detected_k6_script && result.k6_script_updated) {
        setUploadMessage(
          `ZIP uploaded. Extracted ${result.extracted_files} files. k6 script set to ${result.detected_k6_script}.`,
        );
      } else {
        setUploadMessage(`ZIP uploaded. Extracted ${result.extracted_files} files.`);
      }
      setArchiveFile(null);
    } catch {
      setUploadMessage("ZIP upload failed. Please verify archive format and try again.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="qube-card p-4">
        <h2 className="text-lg font-semibold">{project?.name || "Project"}</h2>
        <p className="text-sm text-qube-muted">
          {project?.source_type === "github"
            ? `${project?.github_org || "-"}/${project?.github_repo || "-"}`
            : (project?.source_archive_name
                ? `ZIP source: ${project.source_archive_name}`
                : "ZIP source: upload required")}
        </p>
        {project?.source_type === "zip" ? (
          <p className="mt-1 text-xs text-qube-muted">
            Current source ref: {project.source_ref || "not uploaded"}
          </p>
        ) : null}
        <div className="mt-3 flex gap-3">
          <Link className="rounded border border-qube-border px-3 py-1.5 text-sm" href={`/dashboard/${projectId}/runs/new`}>
            New Run
          </Link>
          <Link className="rounded border border-qube-border px-3 py-1.5 text-sm" href={`/dashboard/${projectId}/config`}>
            Config
          </Link>
          <Link className="rounded border border-qube-border px-3 py-1.5 text-sm" href={`/dashboard/${projectId}/runs`}>
            Run History
          </Link>
        </div>
      </div>

      {project?.source_type === "zip" ? (
        <div className="qube-card p-4">
          <h3 className="text-base font-semibold">Upload ZIP Source</h3>
          <p className="mt-1 text-sm text-qube-muted">
            Upload a ZIP archive containing your k6 scripts and test assets. The archive is extracted and used by upcoming runs.
          </p>
          <form className="mt-3 space-y-3" onSubmit={onUploadZip}>
            <input
              className="qube-input"
              type="file"
              accept=".zip,application/zip"
              onChange={(event) => setArchiveFile(event.target.files?.[0] || null)}
            />
            <button
              type="submit"
              className="qube-btn-accent"
              disabled={!archiveFile || uploadProjectSource.isPending}
            >
              {uploadProjectSource.isPending ? "Uploading..." : "Upload and Extract ZIP"}
            </button>
          </form>
          {uploadMessage ? <p className="mt-2 text-sm text-qube-muted">{uploadMessage}</p> : null}
        </div>
      ) : null}

      <div className="qube-card p-4">
        <h3 className="mb-3 text-base font-semibold">Recent Runs</h3>
        {isLoading ? (
          <p className="text-sm text-qube-muted">Loading runs...</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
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
                  <th className="px-2 py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {(runPage?.items || []).map((run) => (
                  <tr key={run.id} className="border-b border-qube-border/70">
                    <td className="px-2 py-2 font-mono">
                      <Link href={`/dashboard/${projectId}/runs/${run.id}`}>{run.id}</Link>
                    </td>
                    <td className="px-2 py-2">{run.branch}</td>
                    <td className="px-2 py-2">
                      <p className="font-mono text-xs">{shortSha(run.commit_sha)}</p>
                      <p className="max-w-sm text-xs text-qube-muted" title={run.commit_message || ""}>
                        {truncate(run.commit_message, 56)}
                      </p>
                    </td>
                    <td className="px-2 py-2 text-xs text-qube-muted">
                      {run.triggered_by}
                      {run.actor ? ` by ${run.actor}` : ""}
                    </td>
                    <td className="px-2 py-2">
                      <RunStatusBadge status={run.status} />
                    </td>
                    <td className="px-2 py-2">
                      <GateBadge decision={run.gate_decision || null} />
                    </td>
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
          </div>
        )}
      </div>
    </div>
  );
}
