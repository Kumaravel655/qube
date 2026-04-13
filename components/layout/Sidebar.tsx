"use client";

import { ChevronRight, FolderGit2, LayoutDashboard, X } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useProjects } from "@/lib/api/projects";
import { cn } from "@/lib/utils";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const params = useParams<{ projectId?: string }>();
  const { data: projects } = useProjects();

  return (
    <>
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-30 bg-black/60 backdrop-blur-sm transition-opacity lg:hidden",
          isOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex h-screen w-[18.5rem] max-w-[88vw] flex-col border-r border-qube-border bg-qube-surface/95 shadow-2xl shadow-black/40 backdrop-blur-md transition-transform duration-300 ease-out lg:static lg:z-auto lg:w-72 lg:max-w-none lg:translate-x-0 lg:shadow-none",
          isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div className="border-b border-qube-border p-5">
          <div className="flex items-start justify-between gap-3">
            <Link href="/dashboard" onClick={onClose}>
              <p className="inline-flex rounded-full border border-qube-accent/50 bg-qube-accent/15 px-3 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-qube-accent">
                QUBE
              </p>
              <p className="mt-2 text-sm font-semibold text-qube-text">Quality Engineering Platform</p>
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-qube-border p-1.5 text-qube-muted hover:text-qube-text lg:hidden"
              aria-label="Hide sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-auto p-3">
          <Link
            href="/dashboard"
            onClick={onClose}
            className={cn(
              "mb-4 flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors",
              pathname === "/dashboard"
                ? "border-qube-accent/40 bg-qube-accent/10 text-qube-text"
                : "border-qube-border/80 bg-black/10 text-qube-muted hover:text-qube-text",
            )}
          >
            <LayoutDashboard className="h-4 w-4" />
            Dashboard Home
          </Link>

          <p className="mb-2 px-2 text-xs uppercase tracking-[0.18em] text-qube-muted">Projects</p>
          <div className="space-y-1.5">
            {(projects || []).length > 0 ? (
              (projects || []).map((project) => (
                <Link
                  key={project.id}
                  href={`/dashboard/${project.id}`}
                  onClick={onClose}
                  className={cn(
                    "group block rounded-xl border px-3 py-2.5 transition-colors",
                    params.projectId === project.id
                      ? "border-qube-accent/40 bg-qube-accent/10 text-qube-text"
                      : "border-qube-border/80 bg-black/10 text-qube-muted hover:border-qube-border hover:text-qube-text",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="block truncate font-medium">{project.name}</span>
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-qube-muted transition group-hover:text-qube-accent" />
                  </div>
                  <p className="mt-1 truncate text-xs text-qube-muted">
                    {project.source_type === "github"
                      ? `${project.github_org || "-"}/${project.github_repo || "-"}`
                      : (project.source_archive_name ? `ZIP: ${project.source_archive_name}` : "ZIP source")}
                  </p>
                </Link>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-qube-border p-3 text-xs text-qube-muted">
                <p className="font-medium text-qube-text">No projects yet</p>
                <p className="mt-1">Create one from the dashboard form to get started.</p>
              </div>
            )}
          </div>
        </nav>

        <div className="border-t border-qube-border p-3">
          <p className="rounded-xl border border-qube-border/70 bg-black/10 px-3 py-2 text-xs text-qube-muted">
            <FolderGit2 className="mr-1 inline h-3.5 w-3.5 align-text-top" />
            Connected repos appear here for quick navigation.
          </p>
        </div>
      </aside>
    </>
  );
}
