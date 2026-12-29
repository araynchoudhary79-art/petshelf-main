import * as React from "react";
import type { Metadata } from "next";
import { CatalogBrowser } from "@/components/storefront";
import { Skeleton } from "@/components/ui";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}): Promise<Metadata> {
  const { q } = await searchParams;
  const title = q ? `Search: ${q} | PetShelf Jaipur` : "Search Pet Products in Jaipur | PetShelf";
  const description = q
    ? `Find ${q} from verified local pet sellers in Jaipur on PetShelf.`
    : "Search pet food, treats, toys, and grooming essentials across Jaipur.";

  return { title, description };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const title = q ? `Search results for "${q}"` : "Search PetShelf";

  return (
    <React.Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <CatalogBrowser
        title={title}
        description="Browse matching pet essentials from verified Jaipur sellers."
      />
    </React.Suspense>
  );
}
