import { cn } from "@/lib/utils";
import type { StageState } from "@/lib/types";

function stageClass(status: StageState["status"]) {
  if (status === "passed") return "border-green-900 bg-green-950/40 text-green-400";
  if (status === "failed") return "border-red-900 bg-red-950/40 text-red-400";
  if (status === "running") return "border-blue-900 bg-blue-950/40 text-blue-400";
  if (status === "skipped") return "border-zinc-700 bg-zinc-900 text-zinc-400";
  return "border-slate-700 bg-slate-900 text-slate-300";
}

export function StageProgressBar({ stages }: { stages: Record<string, StageState> }) {
  const entries = Object.entries(stages);

  return (
    <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
      {entries.map(([name, stage]) => (
        <div key={name} className={cn("rounded border px-3 py-2 text-xs", stageClass(stage.status))}>
          <p className="font-semibold uppercase">{name}</p>
          <p>
            {stage.status} | {stage.passed}/{stage.total}
          </p>
        </div>
      ))}
    </div>
  );
}
