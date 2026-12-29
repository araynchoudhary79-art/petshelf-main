"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import type { UserRole } from "@petshelf/shared-types";
import { Skeleton } from "@/components/ui";
import { useAuth } from "./auth-context";

export interface RequireAuthProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

export function RequireAuth({ children, allowedRoles }: RequireAuthProps) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname() ?? "/";

  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  if (isLoading) {
    return (
      <div className="space-y-4 py-8" aria-busy="true" aria-label="Checking session">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-md rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-900"
      >
        <p className="font-semibold">Access restricted</p>
        <p className="mt-1">Your account does not have permission to view this page.</p>
      </div>
    );
  }

  return <>{children}</>;
}
