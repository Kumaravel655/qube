import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { Project } from "@/lib/types";

export interface CreateProjectPayload {
  name: string;
  source_type: "github" | "zip";
  github_org?: string;
  github_repo?: string;
  default_branch: string;
}

export interface UploadProjectSourcePayload {
  projectId: string;
  file: File;
}

export interface UploadProjectSourceResult {
  project_id: string;
  source_ref: string;
  archive_name: string;
  extracted_files: number;
  detected_k6_script?: string | null;
  k6_script_updated?: boolean;
  uploaded_at: string;
}

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: async (): Promise<Project[]> => {
      const { data } = await api.get("/projects");
      return data;
    },
    staleTime: 30_000,
  });
}

export function useProject(projectId: string) {
  return useQuery({
    queryKey: ["project", projectId],
    queryFn: async (): Promise<Project> => {
      const { data } = await api.get(`/projects/${projectId}`);
      return data;
    },
    enabled: Boolean(projectId),
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateProjectPayload) => {
      const { data } = await api.post("/projects", payload);
      return data as Project;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useUploadProjectSource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, file }: UploadProjectSourcePayload) => {
      const formData = new FormData();
      formData.append("file", file);
      const { data } = await api.post(`/projects/${projectId}/source/upload`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      return data as UploadProjectSourceResult;
    },
    onSuccess: (_result, variables) => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["project", variables.projectId] });
    },
  });
}
