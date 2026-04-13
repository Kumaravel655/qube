"use client";

import { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useGitHubBranches, useGitHubCommits } from "@/lib/api/github";
import { useProject } from "@/lib/api/projects";
import { useTriggerRun } from "@/lib/api/runs";

const allStages = ["playwright", "k6", "zap", "newman", "artillery", "lighthouse", "trivy", "semgrep"];

export default function NewRunPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = params.projectId;

  const { data: project } = useProject(projectId);
  const [branch, setBranch] = useState("");
  const [selectedCommit, setSelectedCommit] = useState("");
  const [selectedStages, setSelectedStages] = useState<string[]>([...allStages]);
  const [startError, setStartError] = useState<string | null>(null);

  const isZipSource = project?.source_type === "zip";
  const org = isZipSource ? undefined : project?.github_org || undefined;
  const repo = isZipSource ? undefined : project?.github_repo || undefined;

  const { data: branches } = useGitHubBranches(org, repo);
  const activeBranch = branch || project?.default_branch || (isZipSource ? "uploaded" : "main");
  const { data: commits } = useGitHubCommits(org, repo, activeBranch);

  const triggerRun = useTriggerRun(projectId);

  const commitOptions = useMemo(() => commits || [], [commits]);

  async function onStartRun() {
    setStartError(null);
    if (isZipSource && !project?.source_ref) {
      setStartError("Upload a ZIP source archive for this project before starting a run.");
      return;
    }

    try {
      const created = await triggerRun.mutateAsync({
        branch: activeBranch,
        commit_sha: isZipSource ? undefined : (selectedCommit || undefined),
        stages: selectedStages,
      });
      router.push(`/dashboard/${projectId}/runs/${created.id}`);
    } catch {
      setStartError("Failed to start run. Verify configuration and try again.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <h2 className="mb-3 text-lg font-semibold">Start New Run</h2>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <p className="mb-1 text-xs uppercase text-qube-muted">Branch</p>
            {isZipSource ? (
              <input
                className="w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm"
                value={activeBranch}
                onChange={(event) => setBranch(event.target.value)}
                placeholder="uploaded"
              />
            ) : (
              <select
                className="w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm"
                value={activeBranch}
                onChange={(event) => setBranch(event.target.value)}
              >
                {(branches || []).map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <p className="mb-1 text-xs uppercase text-qube-muted">Commit</p>
            {isZipSource ? (
              <div className="rounded border border-qube-border bg-black/20 px-3 py-2 text-sm text-qube-muted">
                {project?.source_ref ? `Using uploaded source ref: ${project.source_ref}` : "No uploaded source detected"}
              </div>
            ) : (
              <select
                className="w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm"
                value={selectedCommit}
                onChange={(event) => setSelectedCommit(event.target.value)}
              >
                <option value="">Use branch HEAD</option>
                {commitOptions.map((item: any) => (
                  <option key={item.sha} value={item.sha}>
                    {String(item.sha).slice(0, 7)} - {item.commit?.message || "No message"}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="mt-4">
          <p className="mb-2 text-xs uppercase text-qube-muted">Stages</p>
          <div className="grid gap-2 md:grid-cols-4">
            {allStages.map((stage) => {
              const checked = selectedStages.includes(stage);
              return (
                <label key={stage} className="flex items-center gap-2 rounded border border-qube-border px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) => {
                      if (event.target.checked) {
                        setSelectedStages((prev) => [...prev, stage]);
                      } else {
                        setSelectedStages((prev) => prev.filter((item) => item !== stage));
                      }
                    }}
                  />
                  {stage}
                </label>
              );
            })}
          </div>
        </div>

        <button
          className="mt-4 rounded border border-qube-accent bg-qube-accent/15 px-3 py-2 text-sm"
          disabled={triggerRun.isPending || selectedStages.length === 0}
          onClick={onStartRun}
        >
          {triggerRun.isPending ? "Starting..." : "Start Run"}
        </button>

        {startError ? <p className="mt-2 text-sm text-qube-block">{startError}</p> : null}
      </div>
    </div>
  );
}
