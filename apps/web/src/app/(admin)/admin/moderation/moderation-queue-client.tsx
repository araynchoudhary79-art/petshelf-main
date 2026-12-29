"use client";

import { formatPaise, type PetSpecies } from "@petshelf/shared-types";
import { useCallback, useEffect, useState } from "react";
import {
  applyModerationTransition,
  approveModerationProduct,
  DELIST_REASON_PRESETS,
  delistModerationProduct,
  fetchModerationProducts,
  relistModerationProduct,
  validateDelistReason,
  type ModerationProductItem,
  type ModerationStatus,
} from "./moderation-api";

const STATUS_TABS: readonly { label: string; value: "ALL" | ModerationStatus }[] = [
  { label: "Pending Approval", value: "PENDING_APPROVAL" },
  { label: "Approved", value: "APPROVED" },
  { label: "Rejected", value: "REJECTED" },
  { label: "Archived", value: "ARCHIVED" },
  { label: "All", value: "ALL" },
];

export function ModerationQueueClient() {
  const [statusTab, setStatusTab] = useState<"ALL" | ModerationStatus>("PENDING_APPROVAL");
  const [speciesFilter, setSpeciesFilter] = useState<"ALL" | Exclude<PetSpecies, "ALL">>("ALL");
  const [consumableOnly, setConsumableOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [items, setItems] = useState<ModerationProductItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [modal, setModal] = useState<{
    product: ModerationProductItem;
    action: "APPROVE" | "DELIST" | "RELIST";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchModerationProducts({
        status: statusTab,
        species: speciesFilter,
        consumableOnly,
        search,
        page,
        limit: 20,
      });
      setItems(result.items);
      setTotalPages(result.meta.totalPages);
      setTotal(result.meta.total);
      setSelectedId((prev) =>
        prev && result.items.some((i) => i.id === prev) ? prev : (result.items[0]?.id ?? null),
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load moderation queue.");
      setItems([]);
      setSelectedId(null);
    } finally {
      setLoading(false);
    }
  }, [statusTab, speciesFilter, consumableOnly, search, page]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  async function handleConfirmAction() {
    if (!modal) return;
    setModalError(null);

    if (modal.action === "DELIST") {
      const check = validateDelistReason(reason);
      if (!check.valid) {
        setModalError(check.error ?? "Delist reason is required.");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (modal.action === "APPROVE") {
        await approveModerationProduct(modal.product.id);
        setItems((prev) => applyModerationTransition(prev, modal.product.id, "APPROVED"));
      } else if (modal.action === "RELIST") {
        await relistModerationProduct(modal.product.id);
        setItems((prev) => applyModerationTransition(prev, modal.product.id, "APPROVED"));
      } else {
        const res = await delistModerationProduct(modal.product.id, reason);
        setItems((prev) =>
          applyModerationTransition(prev, modal.product.id, "REJECTED", res.reason),
        );
      }
      setModal(null);
      setReason("");
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Moderation action failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Product Moderation Queue</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Inspect seller listings, verify consumable safety & MRP compliance, and approve or delist.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Moderation status filter">
          {STATUS_TABS.map((tab) => {
            const selectedTab = statusTab === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={selectedTab}
                onClick={() => {
                  setStatusTab(tab.value);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  selectedTab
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
          <label className="flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700">
            <input
              type="checkbox"
              checked={consumableOnly}
              onChange={(e) => {
                setConsumableOnly(e.target.checked);
                setPage(1);
              }}
            />
            Consumables only
          </label>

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
            placeholder="Search title, SKU, seller, city..."
            aria-label="Search moderation queue"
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
            onClick={() => void loadQueue()}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Queue Table */}
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white lg:col-span-6">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {loading ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-sm text-neutral-500">
                    Loading moderation queue...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-sm text-neutral-500">
                    No products match the current filters.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    className={
                      selected?.id === item.id ? "bg-neutral-50" : "hover:bg-neutral-50/60"
                    }
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-neutral-900">{item.title}</div>
                      <div className="text-xs text-neutral-500">
                        {item.sellerName} · {item.city} · {item.species}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          item.status === "APPROVED"
                            ? "bg-emerald-100 text-emerald-800"
                            : item.status === "REJECTED" || item.status === "ARCHIVED"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Inspection Drawer / Detail Panel */}
        <aside className="rounded-lg border border-neutral-200 bg-white p-5 lg:col-span-6">
          {selected ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-neutral-900">{selected.title}</h2>
                <p className="mt-0.5 text-xs text-neutral-500">
                  {selected.sellerName} ({selected.city}) · {selected.brand} · {selected.category} ·{" "}
                  {selected.species} · {selected.lifeStage}
                </p>
              </div>

              {/* Image gallery */}
              {selected.images.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {selected.images.map((img) => (
                    <img
                      key={img.objectKey}
                      src={img.publicUrl}
                      alt={selected.title}
                      className={`h-20 w-20 rounded border object-cover ${
                        img.isPrimary
                          ? "border-neutral-900 ring-1 ring-neutral-900"
                          : "border-neutral-200"
                      }`}
                    />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-neutral-500">No product images uploaded.</p>
              )}

              {/* Consumable compliance */}
              {selected.isConsumable ? (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <div className="font-semibold">Consumable Compliance Check</div>
                  <p className="mt-1">
                    {selected.consumableNotes || "No shelf-life / expiry notes provided."}
                  </p>
                </div>
              ) : null}

              {selected.status === "REJECTED" && selected.rejectionReason ? (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  <strong>Rejection reason:</strong> {selected.rejectionReason}
                </div>
              ) : null}

              {/* Variants Table */}
              <div className="overflow-x-auto rounded-md border border-neutral-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-50 uppercase text-neutral-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Variant / SKU</th>
                      <th className="px-3 py-2 text-right font-medium">MRP</th>
                      <th className="px-3 py-2 text-right font-medium">Selling</th>
                      <th className="px-3 py-2 text-right font-medium">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {selected.variants.map((v) => {
                      const invalidMrp = v.sellingPricePaise > v.mrpPaise;
                      return (
                        <tr key={v.id}>
                          <td className="px-3 py-2">
                            <div className="font-medium text-neutral-900">{v.label}</div>
                            <div className="font-mono text-neutral-500">{v.sku}</div>
                          </td>
                          <td className="px-3 py-2 text-right text-neutral-600">
                            {formatPaise(v.mrpPaise)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-medium ${
                              invalidMrp ? "text-red-700" : "text-neutral-900"
                            }`}
                          >
                            {formatPaise(v.sellingPricePaise)}
                          </td>
                          <td className="px-3 py-2 text-right text-neutral-700">{v.stockCount}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap gap-2 pt-2">
                {selected.status === "PENDING_APPROVAL" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setReason("");
                      setModalError(null);
                      setModal({ product: selected, action: "APPROVE" });
                    }}
                    className="flex-1 rounded-md bg-neutral-900 px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800"
                  >
                    Approve Listing
                  </button>
                ) : null}
                {selected.status !== "REJECTED" && selected.status !== "ARCHIVED" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setReason("");
                      setModalError(null);
                      setModal({ product: selected, action: "DELIST" });
                    }}
                    className="flex-1 rounded-md border border-red-300 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Delist
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setReason("");
                      setModalError(null);
                      setModal({ product: selected, action: "RELIST" });
                    }}
                    className="flex-1 rounded-md bg-neutral-900 px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800"
                  >
                    Relist Product
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-neutral-500">Select a product from the queue to inspect.</p>
          )}
        </aside>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-neutral-600">
        <span>
          Page {page} of {totalPages} ({total} listings)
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

      {/* Decision Modal */}
      {modal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold">
              {modal.action === "APPROVE"
                ? "Approve Product Listing"
                : modal.action === "RELIST"
                  ? "Relist Product"
                  : "Delist Product"}
            </h2>
            <p className="mt-1 text-sm text-neutral-600">{modal.product.title}</p>

            {modal.action === "DELIST" ? (
              <div className="mt-4 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {DELIST_REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setReason(preset)}
                      className="rounded-full border border-neutral-300 px-2.5 py-0.5 text-[11px] text-neutral-700 hover:bg-neutral-100"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <label
                  htmlFor="delist-reason"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Delist reason (required, min 5 characters)
                </label>
                <textarea
                  id="delist-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>
            ) : null}

            {modalError ? (
              <p role="alert" className="mt-2 text-xs text-red-700">
                {modalError}
              </p>
            ) : null}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmAction()}
                className={`rounded-md px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 ${
                  modal.action === "DELIST"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-neutral-900 hover:bg-neutral-800"
                }`}
              >
                {modal.action === "APPROVE"
                  ? "Confirm Approval"
                  : modal.action === "RELIST"
                    ? "Confirm Relist"
                    : "Confirm Delist"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
