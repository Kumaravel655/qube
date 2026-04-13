import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { Run, RunPage } from "@/lib/types";

export interface RunFilters {
  page?: number;
  limit?: number;
  status?: string;
  branch?: string;
  gate?: "PASS" | "WARN" | "BLOCK";
  from?: string;
  to?: string;
}

export interface RunFilterOptions {
  branches: string[];
  status_options: string[];
  gate_options: Array<"PASS" | "WARN" | "BLOCK">;
}

export function useRuns(projectId: string, filters: RunFilters) {
  return useQuery({
    queryKey: ["runs", projectId, filters],
    queryFn: async (): Promise<RunPage> => {
      const { data } = await api.get(`/projects/${projectId}/runs`, { params: filters });
      return data;
    },
    enabled: Boolean(projectId),
  });
}

export function useRun(projectId: string, runId: string) {
  return useQuery({
    queryKey: ["run", projectId, runId],
    queryFn: async (): Promise<Run> => {
      const { data } = await api.get(`/projects/${projectId}/runs/${runId}`);
      return data;
    },
    enabled: Boolean(projectId && runId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "running" || status === "queued" ? 2000 : false;
    },
  });
}

export function useRunFilterOptions(projectId: string) {
  return useQuery({
    queryKey: ["run-filters", projectId],
    queryFn: async (): Promise<RunFilterOptions> => {
      const { data } = await api.get(`/projects/${projectId}/runs/filters`);
      return data;
    },
    enabled: Boolean(projectId),
    staleTime: 60_000,
  });
}

export function useTriggerRun(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      branch: string;
      commit_sha?: string;
      stages?: string[];
      override_config?: Record<string, unknown>;
    }) => {
      const { data } = await api.post(`/projects/${projectId}/runs`, body);
      return data as Run;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["runs", projectId] });
    },
  });
}
