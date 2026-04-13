import Link from "next/link";
import { GateBadge } from "@/components/shared/GateBadge";
import type { GateDecision } from "@/lib/types";

export function GateDecisionPanel({
  projectId,
  runId,
  decision,
  status,
}: {
  projectId: string;
  runId: string;
  decision: GateDecision;
  status: string;
}) {
  return (
    <div className="rounded border border-qube-border bg-qube-surface p-4">
      <p className="mb-2 text-xs uppercase text-qube-muted">Current Gate</p>
      <div className="mb-4">
        <GateBadge decision={decision} />
      </div>
      <p className="mb-4 text-sm text-qube-muted">Run status: {status}</p>
      {status === "completed" && (
        <Link
          className="inline-block rounded border border-qube-border px-3 py-2 text-sm hover:bg-qube-border/60"
          href={`/dashboard/${projectId}/runs/${runId}/report`}
        >
          View Report
        </Link>
      )}
    </div>
  );
}
