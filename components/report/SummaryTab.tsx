import { GateBadge } from "@/components/shared/GateBadge";
import { StageSummaryTable } from "@/components/report/StageSummaryTable";
import type { GateResult, MergedReport } from "@/lib/types";

function toPercent(value: number): string {
  return `${Math.max(0, Math.min(100, Math.round(value)))}%`;
}

function stagePassRate(report: MergedReport): number {
  const totals = Object.values(report.stages).reduce(
    (acc, stage) => {
      acc.total += Number(stage.summary?.total || 0);
      acc.passed += Number(stage.summary?.passed || 0);
      return acc;
    },
    { total: 0, passed: 0 },
  );

  if (totals.total === 0) {
    return 100;
  }
  return (totals.passed / totals.total) * 100;
}

function totalDurationLabel(report: MergedReport): string {
  const starts = Object.values(report.stages)
    .map((stage) => stage.started_at)
    .filter((value): value is string => Boolean(value))
    .map((value) => Date.parse(value))
    .filter((value) => !Number.isNaN(value));
  const ends = Object.values(report.stages)
    .map((stage) => stage.completed_at)
    .filter((value): value is string => Boolean(value))
    .map((value) => Date.parse(value))
    .filter((value) => !Number.isNaN(value));

  if (starts.length === 0 || ends.length === 0) {
    return "-";
  }

  const diffSeconds = Math.max(0, Math.floor((Math.max(...ends) - Math.min(...starts)) / 1000));
  const mins = Math.floor(diffSeconds / 60);
  const secs = diffSeconds % 60;
  return `${mins}m ${secs}s`;
}

function qualityScore(report: MergedReport): number {
  const totals = report.totals || { critical: 0, high: 0, medium: 0, low: 0, findings: 0 };
  const penalty = totals.critical * 20 + totals.high * 10 + totals.medium * 4 + totals.low;
  return Math.max(0, 100 - penalty);
}

export function SummaryTab({ report, gate }: { report: MergedReport; gate: GateResult | undefined }) {
  const reasons = gate?.reasons || [];
  const totalFindings = report.totals?.findings ?? report.findings.length;
  const criticalHigh = (report.totals?.critical || 0) + (report.totals?.high || 0);
  const passRate = stagePassRate(report);
  const duration = totalDurationLabel(report);
  const score = qualityScore(report);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div className="rounded border border-qube-border bg-qube-surface p-4">
          <p className="mb-2 text-xs uppercase text-qube-muted">Gate Decision</p>
          <div className="mb-3">
            <GateBadge decision={gate?.decision || null} />
          </div>
          <p className="mb-2 text-xs uppercase text-qube-muted">Reasons</p>
          {reasons.length === 0 ? (
            <p className="text-sm text-qube-muted">No gate reasons recorded.</p>
          ) : (
            <ul className="space-y-1 text-sm text-qube-text">
              {reasons.map((reason) => (
                <li key={reason}>- {reason}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded border border-qube-border bg-qube-surface p-4">
          <p className="mb-3 text-xs uppercase text-qube-muted">Quality Score</p>
          <div
            className="mx-auto mb-2 flex h-28 w-28 items-center justify-center rounded-full"
            style={{
              background: `conic-gradient(var(--qube-pass) ${score}%, var(--qube-border) ${score}% 100%)`,
            }}
          >
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-qube-bg text-xl font-semibold">
              {score}
            </div>
          </div>
          <p className="text-center text-xs text-qube-muted">Weighted severity score</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded border border-qube-border bg-qube-surface p-3">
          <p className="text-xs uppercase text-qube-muted">Total findings</p>
          <p className="mt-1 text-2xl font-semibold">{totalFindings}</p>
        </div>
        <div className="rounded border border-qube-border bg-qube-surface p-3">
          <p className="text-xs uppercase text-qube-muted">Critical + high</p>
          <p className="mt-1 text-2xl font-semibold text-red-400">{criticalHigh}</p>
        </div>
        <div className="rounded border border-qube-border bg-qube-surface p-3">
          <p className="text-xs uppercase text-qube-muted">Pass rate</p>
          <p className="mt-1 text-2xl font-semibold">{toPercent(passRate)}</p>
        </div>
        <div className="rounded border border-qube-border bg-qube-surface p-3">
          <p className="text-xs uppercase text-qube-muted">Total duration</p>
          <p className="mt-1 text-2xl font-semibold">{duration}</p>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-xs uppercase text-qube-muted">Stage summary</p>
        <StageSummaryTable stages={report.stages} />
      </div>
    </div>
  );
}
