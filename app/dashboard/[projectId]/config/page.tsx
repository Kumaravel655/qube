"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useProjectConfig, useUpdateProjectConfig } from "@/lib/api/config";

export default function ProjectConfigPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;

  const { data: config } = useProjectConfig(projectId);
  const updateConfig = useUpdateProjectConfig(projectId);

  const [draft, setDraft] = useState<Record<string, unknown>>({});

  useEffect(() => {
    if (config) {
      setDraft(config);
    }
  }, [config]);

  async function onSave() {
    await updateConfig.mutateAsync(draft);
  }

  return (
    <div className="space-y-4">
      <div className="rounded border border-qube-border bg-qube-surface p-4">
        <h2 className="mb-3 text-lg font-semibold">Project Config</h2>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="block">
            <p className="mb-1 text-xs uppercase text-qube-muted">Target Base URL</p>
            <input
              className="w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm"
              value={String(draft.target_base_url || "")}
              onChange={(event) => setDraft((prev) => ({ ...prev, target_base_url: event.target.value }))}
            />
          </label>

          <label className="block">
            <p className="mb-1 text-xs uppercase text-qube-muted">k6 VUs</p>
            <input
              className="w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm"
              type="number"
              value={Number(draft.k6_vus || 10)}
              onChange={(event) => setDraft((prev) => ({ ...prev, k6_vus: Number(event.target.value) }))}
            />
          </label>

          <label className="flex items-center gap-2 rounded border border-qube-border px-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(draft.playwright_enabled)}
              onChange={(event) => setDraft((prev) => ({ ...prev, playwright_enabled: event.target.checked }))}
            />
            Enable Playwright
          </label>

          <label className="flex items-center gap-2 rounded border border-qube-border px-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(draft.k6_enabled)}
              onChange={(event) => setDraft((prev) => ({ ...prev, k6_enabled: event.target.checked }))}
            />
            Enable k6
          </label>
        </div>

        <button
          className="mt-4 rounded border border-qube-accent bg-qube-accent/15 px-3 py-2 text-sm"
          disabled={updateConfig.isPending}
          onClick={onSave}
        >
          {updateConfig.isPending ? "Saving..." : "Save Config"}
        </button>
      </div>
    </div>
  );
}
