import type { LogLine } from "@/lib/types";

function formatTime(ts: string): string {
  const parsed = Date.parse(ts);
  if (Number.isNaN(parsed)) {
    return "--:--:--";
  }
  return new Date(parsed).toLocaleTimeString();
}

export function LogTerminal({ lines, filter }: { lines: LogLine[]; filter?: string }) {
  const visible = filter ? lines.filter((line) => line.stage === filter) : lines;

  return (
    <div className="h-[420px] overflow-auto rounded border border-qube-border bg-black/70 p-3 font-mono text-xs text-qube-text">
      {visible.length === 0 ? (
        <p className="text-qube-muted">No logs yet.</p>
      ) : (
        visible.map((line, index) => (
          <div key={`${line.ts}-${index}`} className="whitespace-pre-wrap break-all">
            <span className="text-qube-muted">[{formatTime(line.ts)}]</span>{" "}
            <span className="text-qube-muted">[{line.stage}]</span> {line.text}
          </div>
        ))
      )}
    </div>
  );
}
