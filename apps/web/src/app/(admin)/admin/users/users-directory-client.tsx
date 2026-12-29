"use client";

import { formatPaise } from "@petshelf/shared-types";
import { useCallback, useEffect, useState } from "react";
import {
  fetchAdminCustomers,
  updateCustomerAccountStatus,
  validateSuspendReason,
  type AdminCustomerItem,
  type CustomerAccountStatus,
} from "../../_lib/admin-directory-api";

type StatusTab = "ALL" | CustomerAccountStatus;

const STATUS_TABS: readonly { label: string; value: StatusTab }[] = [
  { label: "All", value: "ALL" },
  { label: "Active", value: "ACTIVE" },
  { label: "Suspended", value: "SUSPENDED" },
];

export function UsersDirectoryClient() {
  const [statusTab, setStatusTab] = useState<StatusTab>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [customers, setCustomers] = useState<AdminCustomerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [modal, setModal] = useState<{
    customer: AdminCustomerItem;
    action: "SUSPEND" | "REACTIVATE";
  } | null>(null);
  const [reason, setReason] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchAdminCustomers({
        search,
        status: statusTab,
        page,
        limit: 20,
      });
      setCustomers(result.items);
      setTotalPages(result.meta.totalPages);
      setTotal(result.meta.total);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load customers.");
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  }, [search, statusTab, page]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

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
      const updated = await updateCustomerAccountStatus(modal.customer.id, modal.action, reason);
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === modal.customer.id
            ? { ...c, status: updated.status, suspensionReason: updated.reason }
            : c,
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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Customers Directory</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Search customer accounts, review lifetime spend, and manage account access.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
        <div className="flex gap-1" role="tablist" aria-label="Customer status filter">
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

        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search name, 10-digit phone, or email..."
          aria-label="Search customers"
          className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm focus:border-neutral-900 focus:outline-none sm:w-72"
        />
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadCustomers()}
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
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Orders</th>
              <th className="px-4 py-3 text-right font-medium">Lifetime Spend</th>
              <th className="px-4 py-3 font-medium">Joined</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-neutral-500">
                  Loading customers...
                </td>
              </tr>
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-neutral-500">
                  No customers match the current filters.
                </td>
              </tr>
            ) : (
              customers.map((customer) => (
                <tr key={customer.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-neutral-900">{customer.name}</div>
                    <div className="text-xs text-neutral-500">
                      {customer.phone}
                      {customer.email ? ` · ${customer.email}` : ""}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        customer.status === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {customer.status}
                    </span>
                    {customer.suspensionReason ? (
                      <p className="mt-1 text-xs text-red-700">{customer.suspensionReason}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right text-neutral-700">{customer.ordersCount}</td>
                  <td className="px-4 py-3 text-right font-medium text-neutral-900">
                    {formatPaise(customer.lifetimeSpendPaise)}
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-500">{customer.joinedAt}</td>
                  <td className="px-4 py-3 text-right">
                    {customer.status === "ACTIVE" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReason("");
                          setModalError(null);
                          setModal({ customer, action: "SUSPEND" });
                        }}
                        className="rounded-md border border-red-300 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        Suspend
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setReason("");
                          setModalError(null);
                          setModal({ customer, action: "REACTIVATE" });
                        }}
                        className="rounded-md bg-neutral-900 px-3 py-1 text-xs font-medium text-white hover:bg-neutral-800"
                      >
                        Reactivate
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
          Page {page} of {totalPages} ({total} customers)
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
              {modal.action === "SUSPEND"
                ? "Suspend Customer Account"
                : "Reactivate Customer Account"}
            </h2>
            <p className="mt-1 text-sm text-neutral-600">{modal.customer.name}</p>

            {modal.action === "SUSPEND" ? (
              <div className="mt-4">
                <label
                  htmlFor="customer-suspend-reason"
                  className="block text-xs font-medium text-neutral-700"
                >
                  Suspension reason (required, min 5 characters)
                </label>
                <textarea
                  id="customer-suspend-reason"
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
