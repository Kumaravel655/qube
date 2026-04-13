"use client";

import { create } from "zustand";
import type { LogLine, RunEvent, RunLiveState } from "@/lib/types";

interface RunStore {
  liveRun: RunLiveState | null;
  initRun: (init: RunLiveState) => void;
  resetRun: () => void;
  applyEvent: (event: RunEvent) => void;
}

export const useRunStore = create<RunStore>((set) => ({
  liveRun: null,
  initRun: (init) => set({ liveRun: init }),
  resetRun: () => set({ liveRun: null }),
  applyEvent: (event) =>
    set((state) => {
      if (event.type === "init") {
        return { liveRun: event.data };
      }

      if (!state.liveRun) {
        return state;
      }

      const run = { ...state.liveRun };

      if (event.type === "stage_update") {
        run.stages[event.stage] = {
          ...run.stages[event.stage],
          status: event.status,
          ...(event.data ?? {}),
        };
      } else if (event.type === "log_line") {
        const line: LogLine = { stage: event.stage, text: event.data.line, ts: event.ts };
        run.logs = [...run.logs.slice(-1999), line];
      } else if (event.type === "gate_update") {
        run.gate_decision = event.data.decision;
      } else if (event.type === "run_complete") {
        run.status = event.status;
        run.gate_decision = event.gate_decision;
      }

      return { liveRun: run };
    }),
}));
