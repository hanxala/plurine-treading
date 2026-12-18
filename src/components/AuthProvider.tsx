"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { DATA_CHANGED_EVENT } from "@/lib/events";
import type { SessionUser, Settings } from "@/lib/types";

interface ToastItem {
  id: number;
  type: "success" | "error" | "info";
  message: string;
}

interface AuthContextValue {
  user: SessionUser | null;
  settings: Settings | null;
  loading: boolean;
  dataVersion: number;
  refreshAuth: () => Promise<void>;
  refreshData: () => void;
  logout: () => Promise<void>;
  toast: (message: string, type?: "success" | "error" | "info") => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [dataVersion, setDataVersion] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, type: "success" | "error" | "info" = "success") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { user: SessionUser; settings: Settings };
        setUser(data.user);
        setSettings(data.settings);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshData = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.replace("/login");
  }, [router]);

  useEffect(() => {
    const t = setTimeout(() => {
      void refreshAuth();
    }, 0);
    return () => clearTimeout(t);
  }, [refreshAuth]);

  useEffect(() => {
    const onChanged = () => setDataVersion((v) => v + 1);
    window.addEventListener(DATA_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, onChanged);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, settings, loading, dataVersion, refreshAuth, refreshData, logout, toast }}
    >
      {children}
      {/* Toast Notifications */}
      <div className="no-print fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lg transition-all ${
              t.type === "success"
                ? "border-emerald-200 bg-white text-emerald-900"
                : t.type === "error"
                  ? "border-rose-200 bg-white text-rose-900"
                  : "border-sky-200 bg-white text-sky-900"
            }`}
          >
            {t.type === "success" && <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0 mt-0.5" />}
            {t.type === "error" && <AlertCircle className="h-4.5 w-4.5 text-rose-600 shrink-0 mt-0.5" />}
            {t.type === "info" && <Info className="h-4.5 w-4.5 text-sky-600 shrink-0 mt-0.5" />}
            <span className="flex-1 text-xs font-medium leading-relaxed">{t.message}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
