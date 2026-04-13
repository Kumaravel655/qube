import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { GateResult, MergedReport } from "@/lib/types";

export interface ArtifactPresignResponse {
  path: string;
  url: string;
}

export function useReport(runId: string) {
  return useQuery<MergedReport>({
    queryKey: ["report", runId],
    queryFn: async () => {
      const { data } = await api.get<MergedReport>(`/runs/${runId}/report`);
      return data;
    },
    enabled: Boolean(runId),
  });
}

export function useGateDecision(runId: string) {
  return useQuery<GateResult>({
    queryKey: ["gate-decision", runId],
    queryFn: async () => {
      const { data } = await api.get<GateResult>(`/runs/${runId}/report/gate`);
      return data;
    },
    enabled: Boolean(runId),
  });
}

export function useArtifacts(runId: string) {
  return useQuery<string[]>({
    queryKey: ["artifacts", runId],
    queryFn: async () => {
      const { data } = await api.get<string[]>(`/runs/${runId}/artifacts`);
      return data;
    },
    enabled: Boolean(runId),
    staleTime: 30_000,
  });
}

function encodeArtifactPath(path: string): string {
  return path
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export async function getArtifactPresignedUrl(runId: string, path: string): Promise<ArtifactPresignResponse> {
  const encodedPath = encodeArtifactPath(path);
  const { data } = await api.get<ArtifactPresignResponse>(`/runs/${runId}/artifacts/presign/${encodedPath}`);
  return data;
}
