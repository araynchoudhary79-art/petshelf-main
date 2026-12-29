"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, MapPin, Package, User } from "lucide-react";
import { RequireAuth } from "@/components/auth";
import { cn } from "@/lib/cn";

const ACCOUNT_NAV = [
  { href: "/account", label: "Profile", icon: User, exact: true },
  { href: "/account/addresses", label: "Addresses", icon: MapPin, exact: false },
  { href: "/account/orders", label: "Orders", icon: Package, exact: false },
  { href: "/account/wishlist", label: "Wishlist", icon: Heart, exact: false },
] as const;

export default function AccountLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/account";

  return (
    <RequireAuth>
      <div className="space-y-6 md:grid md:grid-cols-[220px_1fr] md:gap-8 md:space-y-0">
        <nav aria-label="Account navigation" className="min-w-0">
          <ul className="flex gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
            {ACCOUNT_NAV.map(({ href, label, icon: Icon, exact }) => {
              const isActive = exact
                ? pathname === href
                : pathname === href || pathname.startsWith(`${href}/`);

              return (
                <li key={href} className="shrink-0">
                  <Link
                    href={href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-10 w-full items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors md:rounded-lg md:border-transparent",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700",
                      isActive
                        ? "border-brand-200 bg-brand-50 text-brand-900 md:bg-brand-50"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 md:bg-transparent",
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0">{children}</div>
      </div>
    </RequireAuth>
  );
}
