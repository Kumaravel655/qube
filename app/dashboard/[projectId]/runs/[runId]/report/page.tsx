"use client";

import { useParams } from "next/navigation";
import { ReportViewer } from "@/components/report/ReportViewer";
import { useGateDecision, useReport } from "@/lib/api/reports";

export default function ReportPage() {
  const params = useParams<{ runId: string }>();
  const runId = params.runId;

  const { data: report, isLoading: loadingReport, isError: reportError } = useReport(runId);
  const { data: gate, isLoading: loadingGate } = useGateDecision(runId);

  if (loadingReport || loadingGate) {
    return <p className="text-sm text-qube-muted">Loading report...</p>;
  }

  if (reportError || !report) {
    return <p className="text-sm text-qube-muted">Report data is not available yet.</p>;
  }

  return <ReportViewer report={report} gate={gate} />;
}
