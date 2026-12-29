import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CatalogBrowser } from "@/components/storefront";
import { Skeleton } from "@/components/ui";
import { SPECIES_OPTIONS } from "@/lib/catalog";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ species: string }>;
}): Promise<Metadata> {
  const { species } = await params;
  const slug = species.toLowerCase();
  const label = SPECIES_OPTIONS.find((s) => s.value === slug)?.label ?? slug;
  const title = `${label} Food & Supplies in Jaipur | PetShelf`;
  const description = `Shop trusted ${label.toLowerCase()} food, treats, toys, and grooming essentials from verified Jaipur sellers on PetShelf.`;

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

export default async function SpeciesBrowsePage({
  params,
}: {
  params: Promise<{ species: string }>;
}) {
  const { species } = await params;
  const slug = species.toLowerCase();
  const label = SPECIES_OPTIONS.find((s) => s.value === slug)?.label ?? slug;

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
          <li aria-current="page" className="font-medium text-slate-900">
            {label}
          </li>
        </ol>
      </nav>

      <React.Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <CatalogBrowser
          title={`${label} Essentials`}
          description={`Browse verified Jaipur pet supplies for ${label.toLowerCase()}s.`}
          locked={{ species: slug }}
        />
      </React.Suspense>
    </div>
  );
}
