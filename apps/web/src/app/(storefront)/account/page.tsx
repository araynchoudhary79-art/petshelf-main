"use client";

import Link from "next/link";
import { Heart, MapPin, Package, User } from "lucide-react";
import { RequireAuth, useAuth } from "@/components/auth";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";

const ACCOUNT_LINKS = [
  {
    href: "/account/addresses",
    title: "Saved Addresses",
    description: "Manage your Jaipur delivery addresses and default PIN code.",
    icon: MapPin,
  },
  {
    href: "/account/orders",
    title: "Orders",
    description: "Track active deliveries and review past purchases.",
    icon: Package,
  },
  {
    href: "/account/wishlist",
    title: "Wishlist",
    description: "View pet essentials saved for later.",
    icon: Heart,
  },
] as const;

export default function AccountPage() {
  const { user } = useAuth();

  return (
    <RequireAuth>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">My Account</h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage your profile, delivery addresses, orders, and wishlist.
          </p>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-700 text-white">
                <User className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <CardTitle>{user?.fullName ?? "PetShelf Customer"}</CardTitle>
                <CardDescription>{user?.email}</CardDescription>
              </div>
            </div>
            {user?.role ? <Badge variant="brand">{user.role}</Badge> : null}
          </CardHeader>
          {user?.phone ? (
            <CardContent className="pt-0 text-sm text-slate-700">
              <span className="font-medium text-slate-900">Phone:</span> {user.phone}
            </CardContent>
          ) : null}
        </Card>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {ACCOUNT_LINKS.map(({ href, title, description, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
            >
              <Card className="h-full transition-shadow group-hover:shadow-md">
                <CardHeader>
                  <div className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base group-hover:text-brand-800">{title}</CardTitle>
                  <CardDescription>{description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </RequireAuth>
  );
}
