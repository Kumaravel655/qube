"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api/client";
import { useAuthStore } from "@/lib/stores/authStore";

export default function LoginPage() {
  const router = useRouter();
  const setSession = useAuthStore((state) => state.setSession);

  const [token, setToken] = useState("");
  const [askToken, setAskToken] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit() {
    if (!askToken) {
      setAskToken(true);
      setError(null);
      return;
    }

    if (!token.trim()) {
      setError("Please enter your GitHub Personal Access Token.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data } = await api.post("/auth/login", { token });
      setSession(data.access_token, data.user);
      router.push("/dashboard");
    } catch {
      setError("Invalid GitHub token or insufficient scopes.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-qube-bg p-6 text-qube-text">
      <div className="w-full max-w-md rounded border border-qube-border bg-qube-surface p-6">
        <h1 className="mb-1 text-xl font-bold">QUBE</h1>
        <p className="mb-4 text-sm text-qube-muted">
          {askToken ? "Enter your GitHub Personal Access Token to connect." : "Click connect to start."}
        </p>

        {askToken ? (
          <input
            className="mb-3 w-full rounded border border-qube-border bg-black/20 px-3 py-2 text-sm"
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="GitHub Personal Access Token"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                onSubmit();
              }
            }}
          />
        ) : null}

        {error ? <p className="mb-3 text-sm text-red-400">{error}</p> : null}

        <button
          className="w-full rounded border border-qube-accent bg-qube-accent/20 px-3 py-2 text-sm"
          disabled={loading || (askToken && !token.trim())}
          onClick={onSubmit}
        >
          {loading ? "Connecting..." : askToken ? "Connect with GitHub" : "Connect"}
        </button>
      </div>
    </div>
  );
}
