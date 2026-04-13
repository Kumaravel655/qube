import type { GateResult } from "@/lib/types";

function renderRuleText(stage: string, decision: string): string {
  return `${stage}: ${decision}`;
}

export function GateTraceTab({ gate }: { gate: GateResult | undefined }) {
  if (!gate) {
    return <p className="text-sm text-qube-muted">Gate details are not available yet.</p>;
  }

  const stageDecisions = Object.entries(gate.stage_decisions || {});
  const policyEntries = Object.entries(gate.policy_snapshot || {});

  return (
    <div className="space-y-3">
      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <h3 className="mb-2 text-sm font-semibold">Decision Trace</h3>
        <p className="mb-2 text-xs text-qube-muted">Decision: {gate.decision}</p>
        {gate.reasons.length === 0 ? (
          <p className="text-sm text-qube-muted">No gate reasons recorded.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {gate.reasons.map((reason) => (
              <li key={reason}>- {reason}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <h3 className="mb-2 text-sm font-semibold">Stage Rules</h3>
        {stageDecisions.length === 0 ? (
          <p className="text-sm text-qube-muted">No per-stage decisions found.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {stageDecisions.map(([stage, decision]) => (
              <li key={stage}>{renderRuleText(stage, decision)}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <h3 className="mb-2 text-sm font-semibold">Policy Snapshot</h3>
        {policyEntries.length === 0 ? (
          <p className="text-sm text-qube-muted">No policy snapshot captured.</p>
        ) : (
          <div className="grid gap-2 md:grid-cols-2">
            {policyEntries.map(([key, value]) => (
              <div key={key} className="rounded border border-qube-border/70 bg-qube-bg px-3 py-2 text-sm">
                <p className="text-xs uppercase text-qube-muted">{key}</p>
                <p className="font-mono text-xs">{String(value)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
