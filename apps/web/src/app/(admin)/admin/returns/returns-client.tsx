"use client";

import { formatPaise } from "@petshelf/shared-types";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { decideAdminReturn, fetchAdminReturns, type AdminReturnItem } from "./returns-api";
import {
  RETURN_FILTER_TABS,
  getConsumablePolicyWarning,
  isSafeEvidenceUrl,
  validateReturnDecisionNotes,
  type AdminReturnDecisionStatus,
  type ReturnFilterTab,
} from "./returns-validation";

function statusBadgeClass(status: string): string {
  switch (status) {
    case "APPROVED":
      return "bg-blue-100 text-blue-800";
    case "REFUNDED":
      return "bg-emerald-100 text-emerald-800";
    case "REJECTED":
      return "bg-red-100 text-red-800";
    default:
      return "bg-amber-100 text-amber-800";
  }
}

export function ReturnsQueueClient() {
  const [statusTab, setStatusTab] = useState<ReturnFilterTab>("RETURN_REQUESTED");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [items, setItems] = useState<AdminReturnItem[]>([]);
  const [endpointUnavailable, setEndpointUnavailable] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modal, setModal] = useState<{
    item: AdminReturnItem;
    decision: AdminReturnDecisionStatus;
  } | null>(null);
  const [notes, setNotes] = useState("");
  const [restoreStock, setRestoreStock] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadReturns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminReturns({
        status: statusTab,
        q: search,
        page,
        limit: 20,
      });
      setItems(res.items);
      setEndpointUnavailable(res.endpointUnavailable);
      setTotalPages(Math.max(1, res.meta.totalPages));
      setTotalCount(res.meta.total);
      setSelectedId((prev) =>
        prev && res.items.some((row) => row.id === prev) ? prev : (res.items[0]?.id ?? null),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load return queue.");
      setItems([]);
      setSelectedId(null);
    } finally {
      setLoading(false);
    }
  }, [statusTab, search, page]);

  useEffect(() => {
    void loadReturns();
  }, [loadReturns]);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  const handleConfirmDecision = async (event: FormEvent) => {
    event.preventDefault();
    if (!modal) return;
    setModalError(null);

    const check = validateReturnDecisionNotes(modal.decision, notes);
    if (!check.valid) {
      setModalError(check.error ?? "Invalid resolution notes.");
      return;
    }

    setSubmitting(true);
    try {
      await decideAdminReturn(modal.item.id, {
        status: modal.decision,
        notes: check.trimmed,
        ...(modal.decision === "REFUNDED" ? { restoreStock } : {}),
      });
      setItems((prev) =>
        prev.map((row) =>
          row.id === modal.item.id
            ? { ...row, status: modal.decision, resolutionNotes: check.trimmed }
            : row,
        ),
      );
      setModal(null);
      setNotes("");
      setRestoreStock(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to update return request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            Return &amp; Dispute Review Queue
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Inspect customer evidence, enforce consumable policies, and resolve return disputes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadReturns()}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
        >
          Refresh
        </button>
      </div>

      {endpointUnavailable ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <strong>Backend Endpoint Pending:</strong> <code>GET /api/v1/admin/returns</code> is not
          yet mounted on the API server. Resolution actions (
          <code>PATCH /api/v1/admin/returns/:id</code>) are wired and ready.
        </div>
      ) : null}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white p-3">
        <div className="flex flex-wrap gap-1.5">
          {RETURN_FILTER_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setStatusTab(tab);
                setPage(1);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                statusTab === tab
                  ? "bg-neutral-900 text-white"
                  : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search Return ID, Order #, customer, seller..."
          aria-label="Search returns"
          className="w-full max-w-xs rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
        />
      </div>

      {loading ? (
        <div className="rounded-lg border border-neutral-200 bg-white p-6 text-sm text-neutral-500">
          Loading return requests...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadReturns()}
            className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium"
          >
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-neutral-300 bg-white p-8 text-center text-sm text-neutral-500">
          No return or dispute requests match the selected filter.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Queue List */}
          <div className="overflow-hidden rounded-lg border border-neutral-200 bg-white lg:col-span-5">
            <ul className="divide-y divide-neutral-100">
              {items.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(row.id)}
                    className={`w-full p-3 text-left text-xs transition ${
                      selectedId === row.id ? "bg-neutral-50" : "hover:bg-neutral-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-neutral-900">
                        {row.subOrderNumber}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${statusBadgeClass(row.status)}`}
                      >
                        {row.status}
                      </span>
                    </div>
                    <div className="mt-1 text-neutral-600">
                      {row.orderNumber} • {row.customerName}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-neutral-500">
                      <span>{row.sellerName}</span>
                      <span className="font-semibold text-neutral-900">
                        {formatPaise(BigInt(row.refundAmountPaise))}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between border-t border-neutral-200 px-3 py-2 text-xs text-neutral-600">
              <span>
                Page {page} of {totalPages} ({totalCount})
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-neutral-300 px-2 py-1 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-neutral-300 px-2 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {/* Inspection Panel */}
          <div className="rounded-lg border border-neutral-200 bg-white p-5 lg:col-span-7">
            {!selected ? (
              <p className="py-12 text-center text-xs text-neutral-500">
                Select a return request to inspect evidence and resolve.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-3">
                  <div>
                    <h2 className="font-mono text-base font-semibold text-neutral-900">
                      {selected.subOrderNumber} ({selected.orderNumber})
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Customer: {selected.customerName} • Seller: {selected.sellerName}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-neutral-500">Refund Amount</div>
                    <div className="text-base font-bold text-neutral-900">
                      {formatPaise(BigInt(selected.refundAmountPaise))}
                    </div>
                  </div>
                </div>

                {getConsumablePolicyWarning(selected.isConsumable) ? (
                  <div
                    role="alert"
                    className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                  >
                    <strong>Consumable Policy Check:</strong>{" "}
                    {getConsumablePolicyWarning(selected.isConsumable)}
                  </div>
                ) : null}

                <div>
                  <h3 className="text-xs font-semibold uppercase text-neutral-500">
                    Customer Reason
                  </h3>
                  <p className="mt-1 rounded bg-neutral-50 p-2.5 text-sm text-neutral-800">
                    {selected.reason}
                  </p>
                </div>

                {/* Line Items */}
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase text-neutral-500">
                    Disputed Line Items
                  </h3>
                  {selected.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded border border-neutral-100 px-3 py-2 text-xs"
                    >
                      <span>
                        {item.productTitle} — {item.variantName} (SKU {item.sku}) × {item.quantity}
                        {item.isConsumable ? (
                          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            Consumable
                          </span>
                        ) : null}
                      </span>
                      <span className="font-medium">
                        {formatPaise(BigInt(item.lineTotalPaise))}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Evidence Viewer */}
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase text-neutral-500">
                    Evidence Photos ({selected.photoUrls.length})
                  </h3>
                  {selected.photoUrls.length === 0 ? (
                    <p className="text-xs text-neutral-500">No evidence photos uploaded.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {selected.photoUrls.map((url, idx) =>
                        isSafeEvidenceUrl(url) ? (
                          <a
                            key={`${selected.id}-ev-${idx}`}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="overflow-hidden rounded border border-neutral-200"
                          >
                            <img
                              src={url}
                              alt={`Return evidence ${idx + 1}`}
                              className="h-24 w-full object-cover"
                            />
                          </a>
                        ) : (
                          <div
                            key={`${selected.id}-blocked-${idx}`}
                            className="flex h-24 items-center justify-center rounded border border-red-200 bg-red-50 p-2 text-center text-[10px] text-red-700"
                          >
                            Blocked unsafe evidence URL
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </div>

                {selected.resolutionNotes ? (
                  <div className="rounded border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
                    <strong>Resolution Notes:</strong> {selected.resolutionNotes}
                  </div>
                ) : null}

                {/* Decision Buttons */}
                <div className="flex flex-wrap justify-end gap-2 border-t border-neutral-100 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setNotes("");
                      setModalError(null);
                      setModal({ item: selected, decision: "REJECTED" });
                    }}
                    className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Reject Return
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNotes("");
                      setModalError(null);
                      setModal({ item: selected, decision: "APPROVED" });
                    }}
                    className="rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100"
                  >
                    Approve Return
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNotes("");
                      setRestoreStock(true);
                      setModalError(null);
                      setModal({ item: selected, decision: "REFUNDED" });
                    }}
                    className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    Approve &amp; Refund
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Resolution Modal */}
      {modal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Resolve return ${modal.item.subOrderNumber}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-neutral-900">
              {modal.decision === "REJECTED"
                ? "Reject Return Request"
                : modal.decision === "APPROVED"
                  ? "Approve Return Request"
                  : "Approve & Trigger Refund"}
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              {modal.item.subOrderNumber} • {formatPaise(BigInt(modal.item.refundAmountPaise))}
            </p>

            {modalError ? (
              <div
                role="alert"
                className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {modalError}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleConfirmDecision(e)} className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="return-resolution-notes"
                  className="mb-1 block text-xs font-medium text-neutral-700"
                >
                  Resolution Notes (min 3 chars)
                </label>
                <textarea
                  id="return-resolution-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Photo evidence verified within 48h window..."
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
                />
              </div>

              {modal.decision === "REFUNDED" ? (
                <label className="flex items-center gap-2 text-xs text-neutral-700">
                  <input
                    type="checkbox"
                    checked={restoreStock}
                    onChange={(e) => setRestoreStock(e.target.checked)}
                  />
                  Restore variant stock after refund
                </label>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setModal(null)}
                  className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-neutral-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {submitting ? "Submitting..." : `Confirm ${modal.decision}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
