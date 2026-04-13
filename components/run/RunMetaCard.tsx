import { formatDate, shortSha } from "@/lib/utils";

export function RunMetaCard({
  runId,
  branch,
  commitSha,
  actor,
  startedAt,
}: {
  runId: string;
  branch: string;
  commitSha: string;
  actor?: string | null;
  startedAt?: string | null;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 rounded border border-qube-border bg-qube-surface p-4 text-sm xl:grid-cols-5">
      <div>
        <p className="text-xs text-qube-muted">Run ID</p>
        <p className="font-mono">{runId}</p>
      </div>
      <div>
        <p className="text-xs text-qube-muted">Branch</p>
        <p>{branch}</p>
      </div>
      <div>
        <p className="text-xs text-qube-muted">SHA</p>
        <p className="font-mono">{shortSha(commitSha)}</p>
      </div>
      <div>
        <p className="text-xs text-qube-muted">Actor</p>
        <p>{actor || "-"}</p>
      </div>
      <div>
        <p className="text-xs text-qube-muted">Started</p>
        <p>{formatDate(startedAt)}</p>
      </div>
    </div>
  );
}
