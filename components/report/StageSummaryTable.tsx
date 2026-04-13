import type { MergedStage } from "@/lib/types";

const STAGE_ORDER = ["playwright", "k6", "zap", "newman", "artillery", "lighthouse", "trivy", "semgrep"];

function duration(start?: string | null, end?: string | null): string {
  if (!start || !end) {
    return "-";
  }

  const startTs = Date.parse(start);
  const endTs = Date.parse(end);
  if (Number.isNaN(startTs) || Number.isNaN(endTs) || endTs < startTs) {
    return "-";
  }

  const seconds = Math.floor((endTs - startTs) / 1000);
  const minutes = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `${minutes}m ${rem}s`;
}

function statusClass(status: string): string {
  if (status === "passed") return "border-green-900 bg-green-950/40 text-green-400";
  if (status === "failed") return "border-red-900 bg-red-950/40 text-red-400";
  if (status === "running") return "border-blue-900 bg-blue-950/40 text-blue-400";
  if (status === "skipped") return "border-zinc-700 bg-zinc-900 text-zinc-400";
  return "border-slate-700 bg-slate-900 text-slate-300";
}

function gateClass(impact: string): string {
  if (impact === "block") return "text-red-400";
  if (impact === "warn") return "text-amber-400";
  if (impact === "pass") return "text-green-400";
  return "text-zinc-400";
}

export function StageSummaryTable({ stages }: { stages: Record<string, MergedStage> }) {
  const orderedEntries = Object.entries(stages).sort(([left], [right]) => {
    const leftIndex = STAGE_ORDER.indexOf(left);
    const rightIndex = STAGE_ORDER.indexOf(right);
    const safeLeft = leftIndex === -1 ? 999 : leftIndex;
    const safeRight = rightIndex === -1 ? 999 : rightIndex;
    return safeLeft - safeRight;
  });

  if (orderedEntries.length === 0) {
    return <p className="text-sm text-qube-muted">No stage summaries available.</p>;
  }

  return (
    <div className="overflow-x-auto rounded border border-qube-border bg-qube-surface">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-qube-border text-xs uppercase text-qube-muted">
          <tr>
            <th className="px-3 py-2">Stage</th>
            <th className="px-3 py-2">Tool</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Passed</th>
            <th className="px-3 py-2">Failed</th>
            <th className="px-3 py-2">Gate</th>
            <th className="px-3 py-2">Duration</th>
          </tr>
        </thead>
        <tbody>
          {orderedEntries.map(([name, stage]) => (
            <tr key={name} className="border-b border-qube-border/60 last:border-b-0">
              <td className="px-3 py-2 font-semibold uppercase">{name}</td>
              <td className="px-3 py-2">{stage.tool || name}</td>
              <td className="px-3 py-2">
                <span className={`rounded border px-2 py-0.5 text-xs font-medium uppercase ${statusClass(stage.status)}`}>
                  {stage.status}
                </span>
              </td>
              <td className="px-3 py-2">{stage.summary?.passed ?? 0}</td>
              <td className="px-3 py-2">{stage.summary?.failed ?? 0}</td>
              <td className={`px-3 py-2 font-medium uppercase ${gateClass(stage.gate_impact)}`}>
                {stage.gate_impact || "-"}
              </td>
              <td className="px-3 py-2">{duration(stage.started_at, stage.completed_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
