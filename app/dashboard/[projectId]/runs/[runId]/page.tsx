"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { GateDecisionPanel } from "@/components/run/GateDecisionPanel";
import { LogTerminal } from "@/components/run/LogTerminal";
import { RunMetaCard } from "@/components/run/RunMetaCard";
import { StageProgressBar } from "@/components/run/StageProgressBar";
import { useRun } from "@/lib/api/runs";
import { useAuthStore } from "@/lib/stores/authStore";
import { useRunStore } from "@/lib/stores/runStore";
import type { StageState } from "@/lib/types";
import { RunWebSocket } from "@/lib/websocket";

export default function LiveRunPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const projectId = params.projectId;
  const runId = params.runId;

  const token = useAuthStore((state) => state.token);
  const { data: run } = useRun(projectId, runId);

  const liveRun = useRunStore((state) => state.liveRun);
  const initRun = useRunStore((state) => state.initRun);
  const applyEvent = useRunStore((state) => state.applyEvent);
  const resetRun = useRunStore((state) => state.resetRun);
  const [logStageFilter, setLogStageFilter] = useState<string>("all");

  const stageOptions = useMemo(() => {
    return ["all", ...Object.keys(liveRun?.stages || {})];
  }, [liveRun]);

  useEffect(() => {
    if (!run) {
      return;
    }

    const mappedStages = Object.fromEntries(
      run.stages.map((stage) => [
        stage.stage,
        {
          status: stage.status as StageState["status"],
          total: stage.total,
          passed: stage.passed,
          failed: stage.failed,
          gate_impact: stage.gate_impact || undefined,
        },
      ]),
    );

    initRun({
      run_id: run.id,
      status: run.status,
      gate_decision: run.gate_decision || null,
      stages: mappedStages,
      logs: [],
    });
  }, [run, initRun]);

  useEffect(() => {
    if (!token) {
      return;
    }

    const socket = new RunWebSocket(runId, token, applyEvent);
    socket.connect();
    return () => {
      socket.disconnect();
      resetRun();
    };
  }, [runId, token, applyEvent, resetRun]);

  if (!run || !liveRun) {
    return <p className="text-sm text-qube-muted">Loading live run...</p>;
  }

  return (
    <div className="space-y-4">
      <RunMetaCard
        runId={run.id}
        branch={run.branch}
        commitSha={run.commit_sha}
        actor={run.actor}
        startedAt={run.started_at}
      />

      <StageProgressBar stages={liveRun.stages} />

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div className="space-y-2">
          <div className="rounded border border-qube-border bg-qube-surface p-3">
            <label className="text-xs text-qube-muted">
              Stage log filter
              <select
                value={logStageFilter}
                onChange={(event) => setLogStageFilter(event.target.value)}
                className="mt-1 w-full rounded border border-qube-border bg-qube-bg px-2 py-1 text-sm text-qube-text"
              >
                {stageOptions.map((stageName) => (
                  <option key={stageName} value={stageName}>
                    {stageName}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <LogTerminal lines={liveRun.logs} filter={logStageFilter === "all" ? undefined : logStageFilter} />
        </div>
        <GateDecisionPanel projectId={projectId} runId={runId} decision={liveRun.gate_decision} status={liveRun.status} />
      </div>

      <div>
        <Link className="text-sm text-qube-muted underline" href={`/dashboard/${projectId}/runs`}>
          Back to run history
        </Link>
      </div>
    </div>
  );
}
