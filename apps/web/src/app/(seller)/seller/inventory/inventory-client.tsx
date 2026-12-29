"use client";

import { formatPaise } from "@petshelf/shared-types";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  applyOptimisticStockUpdate,
  classifyStockStatus,
  DEFAULT_LOW_STOCK_THRESHOLD,
  fetchSellerInventory,
  summarizeStockAlerts,
  updateVariantInventory,
  validateStockQuantity,
  type InventoryVariantItem,
  type StockFilter,
} from "./inventory-api";

const FILTER_TABS: readonly { label: string; value: StockFilter }[] = [
  { label: "All", value: "ALL" },
  { label: "Out of Stock", value: "OUT_OF_STOCK" },
  { label: "Low Stock", value: "LOW_STOCK" },
  { label: "In Stock", value: "IN_STOCK" },
];

export function InventoryClient() {
  const [items, setItems] = useState<InventoryVariantItem[]>([]);
  const [draftStocks, setDraftStocks] = useState<Record<string, string>>({});
  const [threshold, setThreshold] = useState(DEFAULT_LOW_STOCK_THRESHOLD);
  const [filter, setFilter] = useState<StockFilter>("ALL");
  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const rows = await fetchSellerInventory();
      setItems(rows);
      const nextDrafts: Record<string, string> = {};
      for (const row of rows) {
        nextDrafts[row.id] = String(row.stockQuantity);
      }
      setDraftStocks(nextDrafts);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load inventory.");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  const alerts = useMemo(() => summarizeStockAlerts(items, threshold), [items, threshold]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const status = classifyStockStatus(item.stockQuantity, threshold);
      if (filter !== "ALL" && status !== filter) return false;
      if (!q) return true;
      return item.productTitle.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q);
    });
  }, [items, filter, search, threshold]);

  async function handleSaveStock(variant: InventoryVariantItem) {
    setActionError(null);
    const raw = draftStocks[variant.id] ?? String(variant.stockQuantity);
    const check = validateStockQuantity(raw);
    if (!check.valid || check.value === undefined) {
      setActionError(check.error ?? "Invalid stock quantity.");
      return;
    }

    const previousItems = items;
    const targetStock = check.value;

    // Optimistic update
    setItems((prev) => applyOptimisticStockUpdate(prev, variant.id, targetStock));
    setSavingId(variant.id);

    try {
      const updated = await updateVariantInventory(variant.id, targetStock);
      setItems((prev) => applyOptimisticStockUpdate(prev, variant.id, updated.stockQuantity));
      setDraftStocks((prev) => ({ ...prev, [variant.id]: String(updated.stockQuantity) }));
    } catch (err) {
      // Automatic rollback on failure
      setItems(previousItems);
      setDraftStocks((prev) => ({ ...prev, [variant.id]: String(variant.stockQuantity) }));
      setActionError(
        err instanceof Error
          ? `${err.message} Rolled back "${variant.sku}" to ${variant.stockQuantity}.`
          : "Inventory update failed; rolled back.",
      );
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Inventory Manager</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Monitor low-stock alerts and update SKU stock quantities inline.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-neutral-700">
          Low-stock threshold:
          <input
            type="number"
            min={1}
            max={100}
            value={threshold}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (Number.isInteger(val) && val >= 1) setThreshold(val);
            }}
            className="w-16 rounded-md border border-neutral-300 px-2 py-1 text-xs"
          />
        </label>
      </div>

      {/* Low-Stock Alert Banner */}
      {alerts.outOfStockCount > 0 || alerts.lowStockCount > 0 ? (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <strong>Stock Alert:</strong> {alerts.outOfStockCount} variant(s) out of stock and{" "}
          {alerts.lowStockCount} variant(s) at or below {threshold} units.
        </div>
      ) : null}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Stock filter">
          {FILTER_TABS.map((tab) => {
            const selected = filter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setFilter(tab.value)}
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

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product or SKU..."
          aria-label="Search inventory"
          className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm sm:w-64"
        />
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadInventory()}
            className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium"
          >
            Retry
          </button>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700"
        >
          {actionError}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Product / Variant</th>
              <th className="px-4 py-3 font-medium">SKU</th>
              <th className="px-4 py-3 text-right font-medium">Price</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Inline Stock</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-neutral-500">
                  Loading inventory...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-neutral-500">
                  No variants match the selected filter.
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const status = classifyStockStatus(item.stockQuantity, threshold);
                const draft = draftStocks[item.id] ?? String(item.stockQuantity);
                const isDirty = draft !== String(item.stockQuantity);

                return (
                  <tr key={item.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-neutral-900">{item.productTitle}</div>
                      <div className="text-xs text-neutral-500">{item.label}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-neutral-700">{item.sku}</td>
                    <td className="px-4 py-3 text-right font-medium text-neutral-900">
                      {formatPaise(item.pricePaise)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          status === "OUT_OF_STOCK"
                            ? "bg-red-100 text-red-700"
                            : status === "LOW_STOCK"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {status === "OUT_OF_STOCK"
                          ? "Out of Stock"
                          : status === "LOW_STOCK"
                            ? "Low Stock"
                            : "In Stock"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Decrease stock for ${item.sku}`}
                          onClick={() => {
                            const curr = Math.max(0, Number(draft) - 1);
                            setDraftStocks((p) => ({ ...p, [item.id]: String(curr) }));
                          }}
                          className="rounded border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-100"
                        >
                          -
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Stock quantity for ${item.sku}`}
                          value={draft}
                          onChange={(e) =>
                            setDraftStocks((p) => ({ ...p, [item.id]: e.target.value }))
                          }
                          className="w-16 rounded border border-neutral-300 px-2 py-1 text-center text-xs"
                        />
                        <button
                          type="button"
                          aria-label={`Increase stock for ${item.sku}`}
                          onClick={() => {
                            const curr = Math.max(0, Number(draft) + 1);
                            setDraftStocks((p) => ({ ...p, [item.id]: String(curr) }));
                          }}
                          className="rounded border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-100"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          disabled={!isDirty || savingId === item.id}
                          onClick={() => void handleSaveStock(item)}
                          className="rounded bg-neutral-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-40"
                        >
                          {savingId === item.id ? "Saving..." : "Save"}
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
    </div>
  );
}
