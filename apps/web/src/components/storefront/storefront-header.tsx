"use client";

import * as React from "react";
import Link from "next/link";
import {
  ChevronDown,
  LogOut,
  MapPin,
  PawPrint,
  ShieldCheck,
  ShoppingBag,
  Store,
  User,
} from "lucide-react";
import { useAuth } from "@/components/auth";
import { Badge, Button } from "@/components/ui";
import { useCartQuery } from "@/lib/cart";
import { useLocation } from "./location-context";
import { StorefrontSearchBar } from "./storefront-search-bar";

export interface StorefrontHeaderProps {
  searchSlot?: React.ReactNode;
  accountSlot?: React.ReactNode;
  cartSlot?: React.ReactNode;
  cartCount?: number;
}

export function StorefrontHeader({
  searchSlot,
  accountSlot,
  cartSlot,
  cartCount: cartCountProp,
}: StorefrontHeaderProps) {
  const { city, pinCode, isModalOpen, openPinModal } = useLocation();
  const { user, isAuthenticated, logout } = useAuth();
  const cartQuery = useCartQuery(isAuthenticated && cartCountProp === undefined);
  const cartCount = cartCountProp ?? (isAuthenticated ? (cartQuery.data?.itemCount ?? 0) : 0);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const locationLabel = pinCode ? `${city} — ${pinCode}` : `Deliver to ${city}`;
  const userInitial = user?.fullName?.trim().charAt(0).toUpperCase() || "U";

  const defaultSearch = <StorefrontSearchBar />;

  const defaultAccount =
    isAuthenticated && user ? (
      <div className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-700 text-xs font-semibold text-white">
            {userInitial}
          </span>
          <span className="hidden max-w-[110px] truncate lg:inline">{user.fullName}</span>
          <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
        </button>
        {menuOpen ? (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-modal"
          >
            <Link
              href="/account"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-800 hover:bg-slate-100"
            >
              <User className="h-4 w-4" aria-hidden="true" />
              Account
            </Link>
            <Link
              href="/account/orders"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-800 hover:bg-slate-100"
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              Orders
            </Link>
            <Link
              href="/account/wishlist"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-800 hover:bg-slate-100"
            >
              <PawPrint className="h-4 w-4" aria-hidden="true" />
              Wishlist
            </Link>
            {user.role === "SELLER" ? (
              <Link
                href="/seller"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-brand-800 hover:bg-brand-50"
              >
                <Store className="h-4 w-4" aria-hidden="true" />
                Seller Portal
              </Link>
            ) : null}
            {user.role === "ADMIN" ? (
              <Link
                href="/admin"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-brand-800 hover:bg-brand-50"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Admin Console
              </Link>
            ) : null}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                void logout();
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-slate-100 px-3 py-2 text-left text-sm font-medium text-red-700 hover:bg-red-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        ) : null}
      </div>
    ) : (
      <Link
        href="/login"
        className="inline-flex h-10 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
      >
        <User className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Sign In</span>
      </Link>
    );

  const defaultCart = (
    <Link
      href="/cart"
      aria-label={cartCount > 0 ? `Shopping cart, ${cartCount} items` : "Shopping cart"}
      className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
    >
      <ShoppingBag className="h-4 w-4" aria-hidden="true" />
      {cartCount > 0 ? (
        <Badge
          variant="brand"
          size="sm"
          className="absolute -right-1.5 -top-1.5 min-w-5 justify-center px-1 py-0 text-[11px]"
        >
          {cartCount > 99 ? "99+" : cartCount}
        </Badge>
      ) : null}
    </Link>
  );

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-2 rounded-lg text-lg font-bold tracking-tight text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white">
                <PawPrint className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>PetShelf</span>
            </Link>

            <Button
              variant="ghost"
              size="sm"
              onClick={openPinModal}
              aria-haspopup="dialog"
              aria-expanded={isModalOpen}
              aria-label={`Change delivery location. Currently ${locationLabel}`}
              leftIcon={<MapPin className="h-4 w-4 text-brand-700" />}
              className="max-w-[175px] border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-100 sm:max-w-none"
            >
              <span className="truncate">{locationLabel}</span>
            </Button>
          </div>

          <div className="hidden flex-1 md:block md:max-w-md lg:max-w-lg">
            {searchSlot ?? defaultSearch}
          </div>

          <nav aria-label="Primary actions" className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {accountSlot ?? defaultAccount}
            {cartSlot ?? defaultCart}
          </nav>
        </div>

        <div className="pb-3 md:hidden">{searchSlot ?? defaultSearch}</div>
      </div>
    </header>
  );
}
