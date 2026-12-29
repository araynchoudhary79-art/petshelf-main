"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useAuthSession } from "../../../lib/auth-session";
import { evaluateRoleAccess, type AuthSession } from "../../../lib/role-guard";

export interface NavItem {
  label: string;
  href: string;
}

const ADMIN_NAV_ITEMS: readonly NavItem[] = [
  { label: "Overview", href: "/admin" },
  { label: "KYC Queue", href: "/admin/sellers/kyc" },
  { label: "Sellers", href: "/admin/sellers" },
  { label: "Customers", href: "/admin/users" },
  { label: "Moderation", href: "/admin/moderation" },
  { label: "Categories", href: "/admin/categories" },
  { label: "Brands", href: "/admin/brands" },
  { label: "Cities / PINs", href: "/admin/cities" },
  { label: "Orders", href: "/admin/orders" },
  { label: "Returns", href: "/admin/returns" },
  { label: "Audit Logs", href: "/admin/audit-logs" },
  { label: "Fraud Alerts", href: "/admin/fraud" },
];

export function AdminShell({
  session: injectedSession,
  children,
}: {
  session?: AuthSession | null | undefined;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const auth = useAuthSession(injectedSession === undefined);

  const resolvedSession = injectedSession !== undefined ? injectedSession : auth.session;

  if (injectedSession === undefined && auth.status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-6 text-sm text-neutral-500">
        Verifying admin session...
      </div>
    );
  }

  if (injectedSession === undefined && auth.status === "error") {
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-neutral-50 p-6 text-center"
      >
        <p className="text-sm text-red-700">{auth.error ?? "Failed to verify admin session."}</p>
        <button
          type="button"
          onClick={() => void auth.reload()}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium"
        >
          Retry
        </button>
      </div>
    );
  }

  const access = evaluateRoleAccess("ADMIN", resolvedSession);
  if (!access.allowed) {
    return (
      <div
        role="alert"
        data-guard-status={access.status}
        className="flex min-h-screen flex-col items-center justify-center bg-neutral-50 p-6 text-center"
      >
        <h1 className="text-xl font-semibold text-neutral-900">
          {access.status === 401 ? "Sign in required" : "403 — Access denied"}
        </h1>
        <p className="mt-2 max-w-sm text-sm text-neutral-600">
          {access.status === 401
            ? "Please sign in with an admin account to access the Admin Console."
            : "Your account does not have ADMIN permissions for this area."}
        </p>
      </div>
    );
  }

  const isActive = (href: string): boolean => {
    if (href === "/admin" || href === "/admin/sellers") {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const navContent = (
    <nav aria-label="Admin navigation" className="flex flex-col gap-1 p-3">
      {ADMIN_NAV_ITEMS.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileOpen(false)}
            className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? "bg-neutral-900 text-white"
                : "text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div data-required-role="ADMIN" className="flex min-h-screen bg-neutral-50 text-neutral-950">
      <aside className="hidden w-64 shrink-0 border-r border-neutral-200 bg-white lg:flex lg:flex-col">
        <div className="flex h-16 items-center border-b border-neutral-200 px-5">
          <Link href="/admin" className="text-base font-semibold tracking-tight">
            PetShelf <span className="text-neutral-500">Admin</span>
          </Link>
        </div>
        {navContent}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-neutral-200 px-5">
              <span className="text-base font-semibold tracking-tight">
                PetShelf <span className="text-neutral-500">Admin</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-md px-2 py-1 text-sm text-neutral-600 hover:bg-neutral-100"
              >
                Close
              </button>
            </div>
            {navContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-neutral-200 bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100 lg:hidden"
            >
              Menu
            </button>
            <span className="text-sm font-medium text-neutral-600">Admin Console</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-700">
              All Cities
            </span>
            {injectedSession === undefined ? (
              <button
                type="button"
                onClick={() => void auth.signOut()}
                className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
              >
                Sign out
              </button>
            ) : null}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
