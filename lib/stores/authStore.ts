"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { GHUser } from "@/lib/types";

interface AuthStore {
  token: string | null;
  user: GHUser | null;
  setSession: (token: string, user: GHUser) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      setSession: (token, user) => set({ token, user }),
      clearSession: () => set({ token: null, user: null }),
    }),
    {
      name: "qube-auth",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
