"use client";

import { formatPaise, type PetSpecies } from "@petshelf/shared-types";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  fetchSellerProducts,
  toggleSellerProductAvailability,
  type SellerProductItem,
  type SellerProductStatus,
} from "./products-api";

const STATUS_TABS: readonly { label: string; value: "ALL" | SellerProductStatus }[] = [
  { label: "All", value: "ALL" },
  { label: "Draft", value: "DRAFT" },
  { label: "Pending Approval", value: "PENDING_APPROVAL" },
  { label: "Approved", value: "APPROVED" },
  { label: "Rejected", value: "REJECTED" },
  { label: "Archived", value: "ARCHIVED" },
];

const STATUS_BADGE: Record<SellerProductStatus, string> = {
  DRAFT: "bg-neutral-100 text-neutral-700",
  PENDING_APPROVAL: "bg-amber-100 text-amber-800",
  APPROVED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-red-100 text-red-700",
  ARCHIVED: "bg-neutral-200 text-neutral-600",
};

function formatPriceRange(product: SellerProductItem): string {
  if (product.variants.length === 0) return "—";
  const prices = product.variants.map((v) => v.sellingPricePaise);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? formatPaise(min) : `${formatPaise(min)} – ${formatPaise(max)}`;
}

export function ProductsClient() {
  const [statusTab, setStatusTab] = useState<"ALL" | SellerProductStatus>("ALL");
  const [speciesFilter, setSpeciesFilter] = useState<"ALL" | Exclude<PetSpecies, "ALL">>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [products, setProducts] = useState<SellerProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchSellerProducts({
        search,
        status: statusTab,
        species: speciesFilter,
        page,
        limit: 20,
      });
      setProducts(result.items);
      setTotalPages(result.meta.totalPages);
      setTotal(result.meta.total);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load product catalog.");
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [search, statusTab, speciesFilter, page]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  async function handleToggleAvailability(item: SellerProductItem) {
    try {
      await toggleSellerProductAvailability(item.id, !item.isAvailable);
      setProducts((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, isAvailable: !p.isAvailable } : p)),
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to update availability.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Product Catalog</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Manage multi-variant pet products, R2 media assets, and moderation status.
          </p>
        </div>
        <Link
          href="/seller/products/new"
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          Add Product
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Product status filter">
          {STATUS_TABS.map((tab) => {
            const selected = statusTab === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setStatusTab(tab.value);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  selected
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by species"
            value={speciesFilter}
            onChange={(e) => {
              setSpeciesFilter(e.target.value as "ALL" | Exclude<PetSpecies, "ALL">);
              setPage(1);
            }}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm"
          >
            <option value="ALL">All Species</option>
            <option value="DOG">Dog</option>
            <option value="CAT">Cat</option>
            <option value="BIRD">Bird</option>
            <option value="SMALL_PET">Small Pet</option>
            <option value="FISH">Fish</option>
          </select>

          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search title or SKU..."
            aria-label="Search products"
            className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm sm:w-64"
          />
        </div>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadProducts()}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Product</th>
              <th className="px-4 py-3 font-medium">Pet Attributes</th>
              <th className="px-4 py-3 text-right font-medium">Variants</th>
              <th className="px-4 py-3 text-right font-medium">Price Range</th>
              <th className="px-4 py-3 text-right font-medium">Stock</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-neutral-500">
                  Loading products...
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center">
                  <p className="text-sm text-neutral-500">No products found.</p>
                  <Link
                    href="/seller/products/new"
                    className="mt-3 inline-block rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Add First Product
                  </Link>
                </td>
              </tr>
            ) : (
              products.map((item) => {
                const thumb = item.images.find((i) => i.isPrimary) ?? item.images[0];
                const totalStock = item.variants.reduce((acc, v) => acc + v.stockCount, 0);

                return (
                  <tr key={item.id} className="align-top">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {thumb ? (
                          <img
                            src={thumb.publicUrl}
                            alt={item.title}
                            className="h-10 w-10 rounded border border-neutral-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded border border-dashed border-neutral-300 text-[10px] text-neutral-400">
                            No img
                          </div>
                        )}
                        <div>
                          <div className="font-medium text-neutral-900">{item.title}</div>
                          <div className="text-xs text-neutral-500">
                            {item.brand} · {item.category}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-neutral-700">
                      <div>
                        {item.species} · {item.lifeStage}
                      </div>
                      {item.isConsumable ? (
                        <span className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                          Consumable
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right text-neutral-700">
                      {item.variants.length}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-neutral-900">
                      {formatPriceRange(item)}
                    </td>
                    <td className="px-4 py-3 text-right text-neutral-700">{totalStock}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[item.status]}`}
                      >
                        {item.status}
                      </span>
                      {item.status === "REJECTED" && item.rejectionReason ? (
                        <p className="mt-1 text-xs text-red-700">{item.rejectionReason}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <Link
                          href={`/seller/products/${item.id}`}
                          className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          Edit
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleToggleAvailability(item)}
                          className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          {item.isAvailable ? "Pause" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-neutral-600">
        <span>
          Page {page} of {totalPages} ({total} products)
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-md border border-neutral-300 px-3 py-1 font-medium hover:bg-neutral-100 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-md border border-neutral-300 px-3 py-1 font-medium hover:bg-neutral-100 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
