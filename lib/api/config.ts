import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";

export function useProjectConfig(projectId: string) {
  return useQuery({
    queryKey: ["project-config", projectId],
    queryFn: async () => {
      const { data } = await api.get(`/projects/${projectId}/config`);
      return data;
    },
    enabled: Boolean(projectId),
  });
}

export function useUpdateProjectConfig(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { data } = await api.put(`/projects/${projectId}/config`, payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-config", projectId] });
    },
  });
}
