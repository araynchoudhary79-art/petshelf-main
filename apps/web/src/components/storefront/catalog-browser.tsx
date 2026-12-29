"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Badge, Button, Skeleton } from "@/components/ui";
import {
  buildCatalogSearchParams,
  parseCatalogSearchParams,
  useCatalogProductsQuery,
  type CatalogFilters,
} from "@/lib/catalog";
import { CatalogFiltersPanel } from "./catalog-filters";
import { ProductCard } from "./product-card";
import { EmptyState, ErrorState } from "./state-feedback";

export interface CatalogBrowserProps {
  title: string;
  description?: string;
  locked?: { species?: string; category?: string };
}

export function CatalogBrowser({ title, description, locked }: CatalogBrowserProps) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);

  const filters = React.useMemo(
    () => parseCatalogSearchParams(new URLSearchParams(searchParams.toString()), locked),
    [searchParams, locked],
  );

  const query = useCatalogProductsQuery(filters);

  const applyFilters = React.useCallback(
    (patch: Partial<CatalogFilters>) => {
      const next: CatalogFilters = { ...filters, ...patch };
      const qs = buildCatalogSearchParams(next, locked).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [filters, locked, pathname, router],
  );

  const resetFilters = React.useCallback(() => {
    router.replace(pathname, { scroll: false });
  }, [pathname, router]);

  const activeChips: Array<{ key: string; label: string; remove: () => void }> = [];
  if (!locked?.species && filters.species) {
    activeChips.push({
      key: "species",
      label: `Species: ${filters.species}`,
      remove: () => applyFilters({ species: undefined, page: 1 }),
    });
  }
  if (!locked?.category && filters.category) {
    activeChips.push({
      key: "category",
      label: `Category: ${filters.category}`,
      remove: () => applyFilters({ category: undefined, page: 1 }),
    });
  }
  if (filters.brand) {
    activeChips.push({
      key: "brand",
      label: `Brand: ${filters.brand}`,
      remove: () => applyFilters({ brand: undefined, page: 1 }),
    });
  }
  if (filters.lifeStage) {
    activeChips.push({
      key: "lifeStage",
      label: `Life stage: ${filters.lifeStage}`,
      remove: () => applyFilters({ lifeStage: undefined, page: 1 }),
    });
  }
  if (filters.breedSize) {
    activeChips.push({
      key: "breedSize",
      label: `Breed: ${filters.breedSize}`,
      remove: () => applyFilters({ breedSize: undefined, page: 1 }),
    });
  }
  if (filters.minPricePaise) {
    activeChips.push({
      key: "minPrice",
      label: `Min ₹${Math.round(filters.minPricePaise / 100)}`,
      remove: () => applyFilters({ minPricePaise: undefined, page: 1 }),
    });
  }
  if (filters.maxPricePaise) {
    activeChips.push({
      key: "maxPrice",
      label: `Max ₹${Math.round(filters.maxPricePaise / 100)}`,
      remove: () => applyFilters({ maxPricePaise: undefined, page: 1 }),
    });
  }
  if (filters.inStock) {
    activeChips.push({
      key: "inStock",
      label: "In stock only",
      remove: () => applyFilters({ inStock: undefined, page: 1 }),
    });
  }

  const data = query.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
          {description ? <p className="mt-1 text-sm text-slate-600">{description}</p> : null}
        </div>
        {data ? (
          <p className="text-sm text-slate-600">
            {data.total} {data.total === 1 ? "product" : "products"}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr] lg:items-start">
        <CatalogFiltersPanel
          filters={filters}
          activeFilterCount={activeChips.length}
          {...(locked ? { locked } : {})}
          onChange={applyFilters}
          onReset={resetFilters}
          mobileOpen={mobileFiltersOpen}
          onMobileOpenChange={setMobileFiltersOpen}
        />

        <div className="min-w-0 space-y-5">
          {activeChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
              {activeChips.map((chip) => (
                <Badge key={chip.key} variant="brand" className="gap-1.5 pr-1.5">
                  <span>{chip.label}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${chip.label}`}
                    onClick={chip.remove}
                    className="rounded-full p-0.5 hover:bg-brand-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </Badge>
              ))}
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                Clear all
              </Button>
            </div>
          ) : null}

          {query.isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-72 w-full" />
              ))}
            </div>
          ) : query.isError ? (
            <ErrorState
              title="Could not load products"
              description="Something went wrong while fetching the catalog."
              actionLabel="Retry"
              onAction={() => void query.refetch()}
            />
          ) : !data || data.items.length === 0 ? (
            <EmptyState
              title="No matching products"
              description="Try adjusting or clearing your filters to see more Jaipur essentials."
              actionLabel="Reset filters"
              onAction={resetFilters}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {data.items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {data.totalPages > 1 ? (
                <nav
                  aria-label="Pagination"
                  className="flex items-center justify-between border-t border-slate-200 pt-4"
                >
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={data.page <= 1}
                    leftIcon={<ChevronLeft className="h-4 w-4" />}
                    onClick={() => applyFilters({ page: data.page - 1 })}
                  >
                    Previous
                  </Button>
                  <span className="text-sm text-slate-700">
                    Page {data.page} of {data.totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={data.page >= data.totalPages}
                    rightIcon={<ChevronRight className="h-4 w-4" />}
                    onClick={() => applyFilters({ page: data.page + 1 })}
                  >
                    Next
                  </Button>
                </nav>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
