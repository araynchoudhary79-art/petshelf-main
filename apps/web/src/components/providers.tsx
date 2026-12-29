"use client";

import * as React from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/components/auth";
import { ToastProvider } from "@/components/ui";
import { createQueryClient } from "@/lib/query-client";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(() => createQueryClient());

  React.useEffect(() => {
    if (typeof window === "undefined" || process.env.NEXT_PUBLIC_API_MOCKING !== "enabled") {
      return;
    }
    let active = true;
    void import("@/mocks/browser").then(({ worker }) => {
      if (active) {
        void worker.start({ onUnhandledFrame: "bypass" });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>{children}</ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
