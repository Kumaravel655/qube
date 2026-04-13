import { cn } from "@/lib/utils";

export function SeverityBadge({ severity }: { severity: string }) {
  return (
    <span
      className={cn(
        "rounded border px-2 py-0.5 text-xs font-medium uppercase",
        severity === "critical" && "border-red-900 bg-red-950/40 text-red-400",
        severity === "high" && "border-orange-900 bg-orange-950/40 text-orange-400",
        severity === "medium" && "border-amber-900 bg-amber-950/40 text-amber-400",
        severity === "low" && "border-blue-900 bg-blue-950/40 text-blue-400",
        severity === "info" && "border-slate-700 bg-slate-900 text-slate-300",
      )}
    >
      {severity}
    </span>
  );
}
