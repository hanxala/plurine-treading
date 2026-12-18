import React, { Suspense } from "react";
import { AppShell } from "@/components/AppShell";

export default function ProtectedAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] text-sm text-slate-500">
          Loading Plurine Trading workspace...
        </div>
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
