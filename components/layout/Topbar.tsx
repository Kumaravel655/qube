"use client";

import { Menu, ShieldCheck, X } from "lucide-react";
import { useAuthStore } from "@/lib/stores/authStore";

interface TopbarProps {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
}

function getInitials(value: string) {
  const segments = value
    .split(" ")
    .map((segment) => segment.trim())
    .filter(Boolean)
    .slice(0, 2)
    .map((segment) => segment[0]?.toUpperCase() || "");

  return segments.join("") || "Q";
}

export function Topbar({ isSidebarOpen, onToggleSidebar }: TopbarProps) {
  const user = useAuthStore((state) => state.user);
  const clearSession = useAuthStore((state) => state.clearSession);
  const displayName = user?.name || user?.login || "Public Mode";
  const initials = getInitials(displayName);

  return (
    <header className="sticky top-0 z-20 border-b border-qube-border/80 bg-qube-bg/85 backdrop-blur-lg">
      <div className="flex items-center justify-between gap-3 px-4 py-3 md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="inline-flex rounded-xl border border-qube-border bg-black/25 p-2 text-qube-muted transition hover:border-qube-accent/40 hover:text-qube-text lg:hidden"
            aria-label={isSidebarOpen ? "Close navigation" : "Open navigation"}
          >
            {isSidebarOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <div className="min-w-0">
            <p className="text-[0.68rem] uppercase tracking-[0.2em] text-qube-muted">Control Room</p>
            <h2 className="truncate text-base font-semibold md:text-lg">Engineering Dashboard</h2>
          </div>
        </div>

        <div className="flex items-center gap-2 md:gap-4">
          <div className="hidden items-center gap-1.5 rounded-full border border-qube-border/80 bg-black/20 px-3 py-1 text-xs text-qube-muted md:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-[color:var(--qube-accent-alt)]" />
            Stage 1 Active
          </div>

          <div className="hidden text-right sm:block">
            <p className="text-sm font-semibold">{displayName}</p>
            <p className="text-xs text-qube-muted">{user?.login || "No GitHub auth required"}</p>
          </div>

          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-qube-border bg-[color:var(--qube-surface-soft)] text-xs font-semibold shadow-md shadow-black/20">
            {initials}
          </div>

          {user ? (
            <button
              type="button"
              className="rounded-xl border border-qube-border bg-black/10 px-3 py-1.5 text-xs text-qube-muted transition hover:border-qube-accent/40 hover:text-qube-text"
              onClick={() => {
                clearSession();
              }}
            >
              Clear Session
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
