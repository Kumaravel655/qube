import type { MergedReport } from "@/lib/types";

function asNumber(value: unknown): number {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function scoreBar(score: number) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  return {
    width: `${clamped}%`,
    value: clamped,
  };
}

export function PerformanceTab({ report }: { report: MergedReport }) {
  const stages = report.stages;
  const k6Metrics = stages.k6?.metrics || {};
  const artilleryMetrics = stages.artillery?.metrics || {};
  const lighthouseMetrics = stages.lighthouse?.metrics || {};

  const lighthouseScores = [
    { label: "Performance", value: asNumber(lighthouseMetrics.performance_score) },
    { label: "Accessibility", value: asNumber(lighthouseMetrics.accessibility_score) },
    { label: "Best Practices", value: asNumber(lighthouseMetrics.best_practices_score) },
    { label: "SEO", value: asNumber(lighthouseMetrics.seo_score) },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <h3 className="mb-3 text-sm font-semibold uppercase text-qube-muted">k6</h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <p className="text-xs text-qube-muted">p95</p>
            <p className="text-xl font-semibold">{asNumber(k6Metrics.p95_ms)} ms</p>
          </div>
          <div>
            <p className="text-xs text-qube-muted">Error rate</p>
            <p className="text-xl font-semibold">{(asNumber(k6Metrics.error_rate) * 100).toFixed(2)}%</p>
          </div>
          <div>
            <p className="text-xs text-qube-muted">RPS</p>
            <p className="text-xl font-semibold">{asNumber(k6Metrics.rps).toFixed(2)}</p>
          </div>
          <div>
            <p className="text-xs text-qube-muted">Peak VUs</p>
            <p className="text-xl font-semibold">{asNumber(k6Metrics.vus_peak)}</p>
          </div>
        </div>
      </div>

      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <h3 className="mb-3 text-sm font-semibold uppercase text-qube-muted">Artillery</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="text-xs text-qube-muted">p95</p>
            <p className="text-xl font-semibold">{asNumber(artilleryMetrics.p95_ms)} ms</p>
          </div>
          <div>
            <p className="text-xs text-qube-muted">RPS</p>
            <p className="text-xl font-semibold">{asNumber(artilleryMetrics.rps).toFixed(2)}</p>
          </div>
          <div>
            <p className="text-xs text-qube-muted">Error count</p>
            <p className="text-xl font-semibold">{asNumber(artilleryMetrics.error_count)}</p>
          </div>
        </div>
      </div>

      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <h3 className="mb-3 text-sm font-semibold uppercase text-qube-muted">Lighthouse</h3>
        <div className="space-y-3">
          {lighthouseScores.map((item) => {
            const bar = scoreBar(item.value);
            return (
              <div key={item.label}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span>{item.label}</span>
                  <span className="font-semibold">{bar.value}</span>
                </div>
                <div className="h-2 overflow-hidden rounded bg-qube-border">
                  <div className="h-full bg-qube-accent" style={{ width: bar.width }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
