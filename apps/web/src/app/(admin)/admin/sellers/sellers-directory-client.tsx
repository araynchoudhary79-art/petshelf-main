"use client";

import { type SellerKycStatus } from "@petshelf/shared-types";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  fetchAdminSellers,
  updateSellerStoreStatus,
  validateSuspendReason,
  type AdminSellerItem,
  type SellerOperationalStatus,
} from "../../_lib/admin-directory-api";

export function SellersDirectoryClient() {
  const [search, setSearch] = useState("");
  const [kycFilter, setKycFilter] = useState<"ALL" | SellerKycStatus>("ALL");
  const [opFilter, setOpFilter] = useState<"ALL" | SellerOperationalStatus>("ALL");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [sellers, setSellers] = useState<AdminSellerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [modal, setModal] = useState<{
    seller: AdminSellerItem;
    action: "SUSPEND" | "REACTIVATE";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadSellers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchAdminSellers({
        search,
        kycStatus: kycFilter,
        operationalStatus: opFilter,
        page,
        limit: 20,
      });
      setSellers(result.items);
      setTotalPages(result.meta.totalPages);
      setTotal(result.meta.total);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load sellers.");
      setSellers([]);
    } finally {
      setLoading(false);
    }
  }, [search, kycFilter, opFilter, page]);

  useEffect(() => {
    void loadSellers();
  }, [loadSellers]);

  async function handleConfirmAction() {
    if (!modal) return;
    setModalError(null);

    if (modal.action === "SUSPEND") {
      const check = validateSuspendReason(reason);
      if (!check.valid) {
        setModalError(check.error ?? "Suspension reason is required.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const updated = await updateSellerStoreStatus(modal.seller.id, modal.action, reason);
      setSellers((prev) =>
        prev.map((s) =>
          s.id === modal.seller.id
            ? {
                ...s,
                operationalStatus: updated.operationalStatus,
                suspensionReason: updated.reason,
              }
            : s,
        ),
      );
      setModal(null);
      setReason("");
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Sellers Directory</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Manage Jaipur seller stores, KYC verification status, and operational state.
          </p>
        </div>
        <Link
          href="/admin/sellers/kyc"
          className="rounded-md bg-neutral-900 px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800"
        >
          Open KYC Queue
        </Link>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 border-b border-neutral-200 pb-3">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search store, owner, or Jaipur PIN (302xxx)..."
          aria-label="Search sellers"
          className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm sm:w-72"
        />

        <select
          aria-label="Filter by KYC status"
          value={kycFilter}
          onChange={(e) => {
            setKycFilter(e.target.value as "ALL" | SellerKycStatus);
            setPage(1);
          }}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm"
        >
          <option value="ALL">All KYC Statuses</option>
          <option value="PENDING">KYC: Pending</option>
          <option value="APPROVED">KYC: Approved</option>
          <option value="REJECTED">KYC: Rejected</option>
        </select>

        <select
          aria-label="Filter by operational status"
          value={opFilter}
          onChange={(e) => {
            setOpFilter(e.target.value as "ALL" | SellerOperationalStatus);
            setPage(1);
          }}
          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm"
        >
          <option value="ALL">All Store States</option>
          <option value="ACTIVE">Store: Active</option>
          <option value="PAUSED">Store: Paused</option>
          <option value="SUSPENDED">Store: Suspended</option>
        </select>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadSellers()}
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
              <th className="px-4 py-3 font-medium">Store & Owner</th>
              <th className="px-4 py-3 font-medium">KYC Status</th>
              <th className="px-4 py-3 font-medium">Operational Status</th>
              <th className="px-4 py-3 text-right font-medium">Jaipur PINs</th>
              <th className="px-4 py-3 font-medium">Cutoff</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-neutral-500">
                  Loading sellers...
                </td>
              </tr>
            ) : sellers.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-neutral-500">
                  No sellers match the current filters.
                </td>
              </tr>
            ) : (
              sellers.map((seller) => (
                <tr key={seller.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-neutral-900">{seller.storeName}</div>
                    <div className="text-xs text-neutral-500">
                      {seller.ownerName} · PIN {seller.primaryPin}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        seller.kycStatus === "APPROVED"
                          ? "bg-emerald-100 text-emerald-800"
                          : seller.kycStatus === "REJECTED"
                            ? "bg-red-100 text-red-700"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {seller.kycStatus}
                    </span>
                    {seller.kycStatus === "PENDING" || seller.kycStatus === "UNDER_REVIEW" ? (
                      <Link
                        href="/admin/sellers/kyc"
                        className="ml-2 text-xs font-medium text-neutral-900 underline"
                      >
                        Review KYC
                      </Link>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        seller.operationalStatus === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800"
                          : seller.operationalStatus === "PAUSED"
                            ? "bg-neutral-100 text-neutral-700"
                            : "bg-red-100 text-red-700"
                      }`}
                    >
                      {seller.operationalStatus}
                    </span>
                    {seller.suspensionReason ? (
                      <p className="mt-1 text-xs text-red-700">{seller.suspensionReason}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right text-neutral-700">
                    {seller.serviceablePinsCount}
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-600">{seller.sameDayCutoff}</td>
                  <td className="px-4 py-3 text-right">
                    {seller.operationalStatus === "SUSPENDED" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReason("");
                          setModalError(null);
                          setModal({ seller, action: "REACTIVATE" });
                        }}
                        className="rounded-md bg-neutral-900 px-3 py-1 text-xs font-medium text-white hover:bg-neutral-800"
                      >
                        Reactivate
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setReason("");
                          setModalError(null);
                          setModal({ seller, action: "SUSPEND" });
                        }}
                        className="rounded-md border border-red-300 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        Suspend
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-neutral-600">
        <span>
          Page {page} of {totalPages} ({total} sellers)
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

      {modal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold">
              {modal.action === "SUSPEND" ? "Suspend Seller Store" : "Reactivate Seller Store"}
            </h2>
            <p className="mt-1 text-sm text-neutral-600">{modal.seller.storeName}</p>

            {modal.action === "SUSPEND" ? (
              <div className="mt-4">
                <label
                  htmlFor="seller-suspend-reason"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Suspension reason (required, min 5 characters)
                </label>
                <textarea
                  id="seller-suspend-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm"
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
                  modal.action === "SUSPEND"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-neutral-900 hover:bg-neutral-800"
                }`}
              >
                {modal.action === "SUSPEND" ? "Confirm Suspend" : "Confirm Reactivate"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
