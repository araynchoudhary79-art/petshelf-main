"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutGrid, Search, ShoppingBag, User } from "lucide-react";
import { useAuth } from "@/components/auth";
import { useCartQuery } from "@/lib/cart";
import { cn } from "@/lib/cn";

export interface MobileBottomNavProps {
  cartCount?: number;
}

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home, exact: true },
  { href: "/categories", label: "Categories", icon: LayoutGrid, exact: false },
  { href: "/search", label: "Search", icon: Search, exact: false },
  { href: "/cart", label: "Cart", icon: ShoppingBag, exact: false },
  { href: "/account", label: "Account", icon: User, exact: false },
] as const;

export function MobileBottomNav({ cartCount: cartCountProp }: MobileBottomNavProps) {
  const pathname = usePathname() ?? "/";
  const { isAuthenticated } = useAuth();
  const cartQuery = useCartQuery(isAuthenticated && cartCountProp === undefined);
  const cartCount = cartCountProp ?? (isAuthenticated ? (cartQuery.data?.itemCount ?? 0) : 0);

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-5">
        {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
          const isActive = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);
          const isCart = href === "/cart";

          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive ? "page" : undefined}
                aria-label={isCart && cartCount > 0 ? `${label}, ${cartCount} items` : label}
                className={cn(
                  "flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-700",
                  isActive ? "text-brand-800" : "text-slate-600 hover:text-slate-900",
                )}
              >
                <span className="relative inline-flex">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {isCart && cartCount > 0 ? (
                    <span className="absolute -right-2 -top-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-brand-700 px-1 text-[10px] font-semibold leading-4 text-white">
                      {cartCount > 99 ? "99+" : cartCount}
                    </span>
                  ) : null}
                </span>
                <span className="truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
