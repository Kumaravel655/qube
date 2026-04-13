import type { MergedReport } from "@/lib/types";

function metricValue(value: unknown): string {
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "string" && value.trim()) {
    return value;
  }
  return "-";
}

export function ApiTab({ report }: { report: MergedReport }) {
  const findings = report.findings.filter((item) => item.category === "api");
  const stage = report.stages.newman;

  const totalRequests = stage?.summary?.total ?? 0;
  const passed = stage?.summary?.passed ?? 0;
  const failed = stage?.summary?.failed ?? findings.length;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 rounded border border-qube-border bg-qube-surface p-4 sm:grid-cols-4">
        <div>
          <p className="text-xs uppercase text-qube-muted">Collection</p>
          <p className="text-sm font-medium">Newman</p>
        </div>
        <div>
          <p className="text-xs uppercase text-qube-muted">Total requests</p>
          <p className="text-sm font-medium">{totalRequests}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-qube-muted">Pass</p>
          <p className="text-sm font-medium text-green-400">{passed}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-qube-muted">Fail</p>
          <p className="text-sm font-medium text-red-400">{failed}</p>
        </div>
      </div>

      {findings.length === 0 ? (
        <p className="text-sm text-qube-muted">No API findings found for this run.</p>
      ) : (
        <div className="overflow-x-auto rounded border border-qube-border bg-qube-surface">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-qube-border text-xs uppercase text-qube-muted">
              <tr>
                <th className="px-3 py-2">Request name</th>
                <th className="px-3 py-2">Method</th>
                <th className="px-3 py-2">URL</th>
                <th className="px-3 py-2">Status code</th>
                <th className="px-3 py-2">Response time</th>
                <th className="px-3 py-2">Result</th>
              </tr>
            </thead>
            <tbody>
              {findings.map((item) => (
                <tr key={item.id} className="border-b border-qube-border/60 align-top last:border-b-0">
                  <td className="px-3 py-2 font-medium">{item.title}</td>
                  <td className="px-3 py-2 text-xs text-qube-muted">{metricValue(item.evidence?.method)}</td>
                  <td className="max-w-md px-3 py-2 text-xs text-qube-muted">{metricValue(item.evidence?.url)}</td>
                  <td className="px-3 py-2 text-xs">{metricValue(item.evidence?.status_code)}</td>
                  <td className="px-3 py-2 text-xs">{metricValue(item.evidence?.response_time_ms)} ms</td>
                  <td className="px-3 py-2">
                    <span className="rounded border border-red-900 bg-red-950/40 px-2 py-0.5 text-xs uppercase text-red-400">
                      fail
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
