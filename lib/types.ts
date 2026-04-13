export type GateDecision = "PASS" | "WARN" | "BLOCK" | null;
export type FindingSeverity = "critical" | "high" | "medium" | "low" | "info";

export interface GHUser {
  login: string;
  avatar_url?: string | null;
  name?: string | null;
}

export interface Project {
  id: string;
  name: string;
  source_type: "github" | "zip";
  github_org?: string | null;
  github_repo?: string | null;
  source_ref?: string | null;
  source_archive_name?: string | null;
  source_uploaded_at?: string | null;
  default_branch: string;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface RunStage {
  stage: string;
  status: string;
  gate_impact?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  total: number;
  passed: number;
  failed: number;
  artifact_path?: string | null;
}

export interface Run {
  id: string;
  project_id: string;
  branch: string;
  commit_sha: string;
  commit_message?: string | null;
  actor?: string | null;
  triggered_by: string;
  status: string;
  gate_decision?: GateDecision;
  started_at?: string | null;
  completed_at?: string | null;
  created_at?: string;
  stages: RunStage[];
}

export interface RunPage {
  items: Run[];
  total: number;
  page: number;
  limit: number;
}

export interface LogLine {
  stage: string;
  text: string;
  ts: string;
}

export interface StageState {
  status: "pending" | "running" | "passed" | "failed" | "skipped";
  total: number;
  passed: number;
  failed: number;
  gate_impact?: string;
}

export interface RunLiveState {
  run_id: string;
  status: string;
  gate_decision: GateDecision;
  stages: Record<string, StageState>;
  logs: LogLine[];
}

export interface ReportFinding {
  id: string;
  title: string;
  severity: FindingSeverity;
  category: string;
  file?: string | null;
  line?: number | null;
  error_message?: string | null;
  evidence?: Record<string, unknown> | null;
  screenshot_path?: string | null;
  cwe?: string | null;
  cvss?: number | string | null;
  stage?: string;
  run_id?: string;
}

export interface MergedStageSummary {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
}

export interface MergedStage {
  status: string;
  gate_impact: string;
  summary: MergedStageSummary;
  metrics: Record<string, number | string | boolean | null | undefined>;
  tool: string;
  tool_version?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
}

export interface MergedTotals {
  findings: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface MergedReport {
  run_id: string;
  generated_at: string;
  stages: Record<string, MergedStage>;
  findings: ReportFinding[];
  totals: MergedTotals;
}

export interface GateResult {
  run_id: string;
  decision: Exclude<GateDecision, null>;
  reasons: string[];
  stage_decisions: Record<string, "PASS" | "WARN" | "BLOCK">;
  evaluated_at: string;
  policy_snapshot: Record<string, unknown>;
}

export type RunEvent =
  | { type: "init"; data: RunLiveState }
  | {
      type: "stage_update";
      stage: string;
      status: StageState["status"];
      ts: string;
      data?: Partial<StageState>;
    }
  | { type: "log_line"; stage: string; ts: string; data: { line: string } }
  | {
      type: "gate_update";
      ts: string;
      data: {
        decision: GateDecision;
        reasons?: string[];
        stage_decisions?: Record<string, "PASS" | "WARN" | "BLOCK">;
      };
    }
  | { type: "run_complete"; ts?: string; status: string; gate_decision: GateDecision };
