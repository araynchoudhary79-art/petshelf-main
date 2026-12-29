import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CatalogBrowser } from "@/components/storefront";
import { Skeleton } from "@/components/ui";
import { CATEGORY_OPTIONS } from "@/lib/catalog";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const normalized = slug.toLowerCase();
  const label = CATEGORY_OPTIONS.find((c) => c.value === normalized)?.label ?? normalized;
  const title = `Pet ${label} in Jaipur | PetShelf`;
  const description = `Explore ${label.toLowerCase()} essentials available for fast hyperlocal Jaipur delivery on PetShelf.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
  };
}

export default async function CategoryBrowsePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const normalized = slug.toLowerCase();
  const label = CATEGORY_OPTIONS.find((c) => c.value === normalized)?.label ?? normalized;

  return (
    <div className="space-y-4">
      <nav aria-label="Breadcrumb" className="text-xs text-slate-600">
        <ol className="flex items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-brand-800 hover:underline">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href="/categories" className="hover:text-brand-800 hover:underline">
              Categories
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="font-medium text-slate-900">
            {label}
          </li>
        </ol>
      </nav>

      <React.Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <CatalogBrowser
          title={label}
          description={`Explore ${label.toLowerCase()} available for Jaipur delivery.`}
          locked={{ category: normalized }}
        />
      </React.Suspense>
    </div>
  );
}
