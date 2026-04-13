import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";

export function useGitHubOrgs() {
  return useQuery({
    queryKey: ["github", "orgs"],
    queryFn: async (): Promise<string[]> => {
      const { data } = await api.get("/github/orgs");
      return data;
    },
    staleTime: 300_000,
  });
}

export function useGitHubRepos(org?: string) {
  return useQuery({
    queryKey: ["github", "repos", org],
    queryFn: async (): Promise<Array<{ name: string }>> => {
      const { data } = await api.get("/github/repos", { params: { org } });
      return data;
    },
    enabled: Boolean(org),
    staleTime: 300_000,
  });
}

export function useGitHubBranches(org?: string, repo?: string) {
  return useQuery({
    queryKey: ["github", "branches", org, repo],
    queryFn: async (): Promise<Array<{ name: string }>> => {
      const { data } = await api.get("/github/branches", { params: { org, repo } });
      return data;
    },
    enabled: Boolean(org && repo),
    staleTime: 60_000,
  });
}

export function useGitHubCommits(org?: string, repo?: string, branch?: string) {
  return useQuery({
    queryKey: ["github", "commits", org, repo, branch],
    queryFn: async (): Promise<Array<Record<string, unknown>>> => {
      const { data } = await api.get("/github/commits", {
        params: { org, repo, branch, limit: 20 },
      });
      return data;
    },
    enabled: Boolean(org && repo && branch),
    staleTime: 60_000,
  });
}
