import { cn } from "@/lib/utils";

export function RunStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "rounded border px-2 py-0.5 text-xs font-medium uppercase",
        status === "completed" && "border-green-900 bg-green-950/40 text-green-400",
        status === "running" && "border-blue-900 bg-blue-950/40 text-blue-400",
        status === "queued" && "border-slate-700 bg-slate-900 text-slate-300",
        status === "failed" && "border-red-900 bg-red-950/40 text-red-400",
        status === "cancelled" && "border-zinc-700 bg-zinc-900 text-zinc-400",
      )}
    >
      {status}
    </span>
  );
}
