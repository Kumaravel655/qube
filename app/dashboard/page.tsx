"use client";

import { ArrowRight, Building2, FileArchive, FolderGit2, GitBranch, Layers3, PlusCircle, Rocket } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactNode, useMemo, useState } from "react";
import { useCreateProject, useProjects, useUploadProjectSource } from "@/lib/api/projects";

function MetricTile({
  icon,
  label,
  value,
  helper,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  helper: string;
}) {
  return (
    <div className="rounded-2xl border border-qube-border/80 bg-black/15 p-4 shadow-lg shadow-black/15">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-[0.16em] text-qube-muted">{label}</p>
        <span className="text-qube-accent">{icon}</span>
      </div>
      <p className="mt-2 text-2xl font-semibold leading-none">{value}</p>
      <p className="mt-2 text-xs text-qube-muted">{helper}</p>
    </div>
  );
}

export default function DashboardPage() {
  const { data: projects, isLoading } = useProjects();
  const createProject = useCreateProject();
  const uploadProjectSource = useUploadProjectSource();

  const [name, setName] = useState("");
  const [sourceType, setSourceType] = useState<"github" | "zip">("github");
  const [org, setOrg] = useState("");
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [archiveFile, setArchiveFile] = useState<File | null>(null);
  const [formMessage, setFormMessage] = useState<string | null>(null);

  const projectList = projects || [];
  const canCreate =
    sourceType === "github"
      ? Boolean(name.trim() && org.trim() && repo.trim() && branch.trim())
      : Boolean(name.trim() && branch.trim() && archiveFile);

  const metrics = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const orgCount = new Set(
      projectList
        .filter((project) => project.source_type === "github")
        .map((project) => project.github_org)
        .filter(Boolean),
    ).size;
    const recentlyUpdated = projectList.filter((project) => {
      const sourceDate = project.updated_at || project.created_at;
      if (!sourceDate) {
        return false;
      }

      const timestamp = new Date(sourceDate).getTime();
      return Number.isFinite(timestamp) && timestamp >= weekAgo;
    }).length;

    return {
      totalProjects: projectList.length,
      orgCount,
      zipProjects: projectList.filter((project) => project.source_type === "zip").length,
      recentlyUpdated,
    };
  }, [projectList]);

  async function onCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreate) {
      return;
    }

    setFormMessage(null);

    try {
      const created = await createProject.mutateAsync({
        name: name.trim(),
        source_type: sourceType,
        github_org: sourceType === "github" ? org.trim() : undefined,
        github_repo: sourceType === "github" ? repo.trim() : undefined,
        default_branch: branch.trim(),
      });

      if (sourceType === "zip" && archiveFile) {
        const upload = await uploadProjectSource.mutateAsync({
          projectId: created.id,
          file: archiveFile,
        });
        if (upload.detected_k6_script && upload.k6_script_updated) {
          setFormMessage(
            `ZIP uploaded (${upload.extracted_files} files). Detected k6 script: ${upload.detected_k6_script}`,
          );
        } else {
          setFormMessage(`ZIP uploaded (${upload.extracted_files} files extracted).`);
        }
      }

      setName("");
      setOrg("");
      setRepo("");
      setBranch(sourceType === "github" ? "main" : "uploaded");
      setArchiveFile(null);
    } catch {
      setFormMessage("Unable to create project. Verify fields and ZIP file, then retry.");
      return;
    }
  }

  return (
    <div className="space-y-6">
      <section className="qube-card relative overflow-hidden p-6 md:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(255,138,61,0.35),rgba(255,138,61,0))]" />
        <div className="pointer-events-none absolute -bottom-24 left-12 h-52 w-52 rounded-full bg-[radial-gradient(circle,rgba(45,212,191,0.28),rgba(45,212,191,0))]" />

        <div className="relative">
          <p className="text-xs uppercase tracking-[0.22em] text-qube-muted">QUBE Command Center</p>
          <h1 className="mt-2 max-w-3xl text-3xl font-semibold leading-tight md:text-4xl">
            Build release confidence, not dashboard fatigue.
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-qube-muted md:text-base">
            Create projects, track quality posture, and launch deep-dive runs from one unified control plane.
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <MetricTile
              icon={<FolderGit2 className="h-4 w-4" />}
              label="Projects"
              value={String(metrics.totalProjects)}
              helper="Tracked repositories"
            />
            <MetricTile
              icon={<Building2 className="h-4 w-4" />}
              label="GitHub Orgs"
              value={String(metrics.orgCount)}
              helper="Unique GitHub orgs"
            />
            <MetricTile
              icon={<FileArchive className="h-4 w-4" />}
              label="ZIP Projects"
              value={String(metrics.zipProjects)}
              helper={`Updated this week: ${metrics.recentlyUpdated}`}
            />
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1.35fr)]">
        <section className="qube-card p-5 md:p-6">
          <div className="mb-4 flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-qube-accent" />
            <h2 className="text-lg font-semibold">Create New Project</h2>
          </div>

          <form className="space-y-3" onSubmit={onCreateProject}>
            <div>
              <span className="mb-1 block text-xs uppercase tracking-[0.16em] text-qube-muted">Source Type</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSourceType("github");
                    if (!branch.trim()) {
                      setBranch("main");
                    }
                  }}
                  className={sourceType === "github" ? "qube-btn-accent" : "qube-btn border-qube-border bg-black/10 text-qube-muted"}
                >
                  GitHub Repo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceType("zip");
                    if (!branch.trim() || branch === "main") {
                      setBranch("uploaded");
                    }
                  }}
                  className={sourceType === "zip" ? "qube-btn-accent" : "qube-btn border-qube-border bg-black/10 text-qube-muted"}
                >
                  ZIP Upload
                </button>
              </div>
            </div>

            <label className="block text-sm">
              <span className="mb-1 block text-xs uppercase tracking-[0.16em] text-qube-muted">Project Name</span>
              <input
                className="qube-input"
                placeholder="Fraud Service API"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>

            {sourceType === "github" ? (
              <>
                <label className="block text-sm">
                  <span className="mb-1 block text-xs uppercase tracking-[0.16em] text-qube-muted">GitHub Organization</span>
                  <input
                    className="qube-input"
                    placeholder="acme-engineering"
                    value={org}
                    onChange={(event) => setOrg(event.target.value)}
                  />
                </label>

                <label className="block text-sm">
                  <span className="mb-1 block text-xs uppercase tracking-[0.16em] text-qube-muted">Repository</span>
                  <input
                    className="qube-input"
                    placeholder="risk-scoring"
                    value={repo}
                    onChange={(event) => setRepo(event.target.value)}
                  />
                </label>
              </>
            ) : (
              <label className="block text-sm">
                <span className="mb-1 block text-xs uppercase tracking-[0.16em] text-qube-muted">ZIP Source Archive</span>
                <input
                  className="qube-input"
                  type="file"
                  accept=".zip,application/zip"
                  onChange={(event) => setArchiveFile(event.target.files?.[0] || null)}
                />
              </label>
            )}

            <label className="block text-sm">
              <span className="mb-1 block text-xs uppercase tracking-[0.16em] text-qube-muted">Default Branch</span>
              <input
                className="qube-input"
                placeholder={sourceType === "github" ? "main" : "uploaded"}
                value={branch}
                onChange={(event) => setBranch(event.target.value)}
              />
            </label>

            <button
              type="submit"
              className="qube-btn-accent w-full"
              disabled={!canCreate || createProject.isPending || uploadProjectSource.isPending}
            >
              <Rocket className="h-4 w-4" />
              {createProject.isPending || uploadProjectSource.isPending ? "Creating project..." : "Create Project"}
            </button>

            {createProject.isError ? (
              <p className="text-sm text-qube-block">Unable to create project. Verify the details and try again.</p>
            ) : null}

            {uploadProjectSource.isError ? (
              <p className="text-sm text-qube-block">ZIP upload failed. Ensure the file is valid and try again.</p>
            ) : null}

            {formMessage ? <p className="text-sm text-qube-accent-alt">{formMessage}</p> : null}
          </form>
        </section>

        <section className="qube-card p-5 md:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Projects</h2>
            <span className="qube-pill px-3">
              {projectList.length} total
            </span>
          </div>

          {isLoading ? (
            <p className="text-sm text-qube-muted">Loading projects...</p>
          ) : projectList.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {projectList.map((project) => {
                const updatedAt = project.updated_at || project.created_at;

                return (
                  <Link
                    key={project.id}
                    href={`/dashboard/${project.id}`}
                    className="group rounded-2xl border border-qube-border/80 bg-black/15 p-4 shadow-lg shadow-black/15 transition duration-200 hover:-translate-y-0.5 hover:border-qube-accent/45"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold">{project.name}</p>
                        <p className="mt-1 truncate text-sm text-qube-muted">
                          {project.source_type === "github"
                            ? `${project.github_org || "-"}/${project.github_repo || "-"}`
                            : (project.source_archive_name
                                ? `ZIP: ${project.source_archive_name}`
                                : "ZIP source (upload required)")}
                        </p>
                      </div>
                      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-qube-muted transition group-hover:translate-x-0.5 group-hover:text-qube-accent" />
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 text-xs text-qube-muted">
                      <span className="qube-pill">
                        <GitBranch className="h-3.5 w-3.5" />
                        {project.default_branch || "main"}
                      </span>

                      <div className="flex items-center gap-2">
                        <span className="qube-pill uppercase">{project.source_type}</span>
                        <span>
                          {updatedAt ? `Updated ${new Date(updatedAt).toLocaleDateString()}` : "Recently added"}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-qube-border p-6 text-center">
              <p className="text-sm font-medium">No projects yet</p>
              <p className="mt-2 text-sm text-qube-muted">Use the create form to add your first repository.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
