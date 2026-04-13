import { cn } from "@/lib/utils";
import type { GateDecision } from "@/lib/types";

export function GateBadge({ decision }: { decision: GateDecision }) {
  if (!decision) {
    return <span className="text-xs text-qube-muted">-</span>;
  }

  return (
    <span
      className={cn(
        "rounded border px-2 py-0.5 text-xs font-semibold",
        decision === "PASS" && "border-green-900 bg-green-950/40 text-green-400",
        decision === "WARN" && "border-amber-900 bg-amber-950/40 text-amber-400",
        decision === "BLOCK" && "border-red-900 bg-red-950/40 text-red-400",
      )}
    >
      {decision}
    </span>
  );
}
